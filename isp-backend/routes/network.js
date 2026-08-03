const express = require('express');
const crypto = require('crypto');
const { RouterOSAPI } = require('node-routeros');
const pool = require('../config/db');
const verifyTechOrAdmin = require('../middleware/authGuard'); 
const router = express.Router();
const getMikrotik = require('../config/mikrotik'); // 👈 Import the Singleton

// HELPER: Safely execute MikroTik print commands that might return !empty in newer RouterOS v7+ versions
async function safeMikrotikPrint(conn, path, args = []) {
    try {
        return await conn.write(path, args);
    } catch (err) {
        if (err.errno === 'UNKNOWNREPLY' || (err.message && err.message.includes('!empty'))) {
            return [];
        }
        throw err;
    }
}

// ==========================================
// NAP BOX MANAGEMENT APIs
// ==========================================

// ROUTE 1: Add a new NAP Box
// POST -> https://www.rps-mgmtools.online:16908/api/network/add-nap
router.post('/add-nap', verifyTechOrAdmin, async (req, res) => {
    try {
        const { name, latitude, longitude, total_ports, notes, node_type, parent_id, parent_port } = req.body;

        // Validation for expanded port options to support various hardware
        const allowedPorts = [1, 2, 4, 8, 16, 32, 64];
        if (!allowedPorts.includes(Number(total_ports))) {
            return res.status(400).json({ error: `Invalid port count. Supported: ${allowedPorts.join(', ')}` });
        }

        const newNap = await pool.query(
            `INSERT INTO nap_boxes (name, latitude, longitude, total_ports, notes, node_type, parent_id, parent_port) 
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
            [
                name, 
                latitude || null, 
                longitude || null, 
                total_ports || 8, 
                notes, 
                node_type || 'NAP', 
                parent_id || null, 
                (parent_port === 0 || parent_port) ? parent_port : null
            ]
        );
        res.status(201).json(newNap.rows[0]);
    } catch (err) {
        console.error('Add NAP Error:', err);
        if (err.code === '23505') return res.status(400).json({ error: 'A NAP Box with this name already exists.' });
        res.status(500).json({ error: 'Failed to add NAP Box.' });
    }
});

// ROUTE 2: Get all NAP Boxes for the Map & Table
// GET -> https://www.rps-mgmtools.online:16908/api/network/naps
router.get('/naps', verifyTechOrAdmin, async (req, res) => {
    try {
        const naps = await pool.query(`
            SELECT n.*, p.name as parent_name 
            FROM nap_boxes n
            LEFT JOIN nap_boxes p ON n.parent_id = p.id
            ORDER BY n.id DESC
        `);
        res.status(200).json(naps.rows);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch NAP boxes.' });
    }
});

// ROUTE 3: Get Port Connections for a specific NAP
// GET -> https://www.rps-mgmtools.online:16908/api/network/naps/:id/ports
router.get('/naps/:id/ports', verifyTechOrAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        // Join subscriptions and client_profiles to see who is plugged into this box
        const ports = await pool.query(`
            SELECT s.port_number, c.first_name, c.last_name, s.status, c.id AS client_id
            FROM subscriptions s
            JOIN client_profiles c ON s.client_id = c.id
            WHERE s.nap_id = $1
        `, [id]);
        
        res.status(200).json(ports.rows);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch port data.' });
    }
});



// ROUTE: Update a NAP Box (Relocation & Modification)
// PUT -> https://www.rps-mgmtools.online:16908/api/network/naps/:id
router.put('/naps/:id', verifyTechOrAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { name, latitude, longitude, total_ports, notes, node_type, parent_id, parent_port } = req.body;

        // Port validation (Consistent with add-nap)
        const allowedPorts = [1, 2, 4, 8, 16, 32, 64];
        if (total_ports && !allowedPorts.includes(Number(total_ports))) {
            return res.status(400).json({ error: `Invalid port count. Supported: ${allowedPorts.join(', ')}` });
        }

        const updatedNap = await pool.query(
            `UPDATE nap_boxes 
             SET name = $1, latitude = $2, longitude = $3, total_ports = $4, notes = $5, node_type = $6, parent_id = $7, parent_port = $8
             WHERE id = $9 RETURNING *`,
            [
                name, 
                latitude || null, 
                longitude || null, 
                total_ports || 8, 
                notes, 
                node_type || 'NAP', 
                parent_id || null, 
                (parent_port === 0 || parent_port) ? parent_port : null,
                id
            ]
        );

        if (updatedNap.rows.length === 0) return res.status(404).json({ error: "NAP Box not found." });

        res.status(200).json(updatedNap.rows[0]);
    } catch (err) {
        console.error('Update NAP Error:', err);
        if (err.code === '23505') return res.status(400).json({ error: 'A NAP Box with this name already exists.' });
        res.status(500).json({ error: 'Failed to update NAP Box.' });
    }
});


// ROUTE: Delete a NAP Box
// DELETE -> https://www.rps-mgmtools.online:16908/api/network/naps/:id
router.delete('/naps/:id', verifyTechOrAdmin, async (req, res) => {
    try {
        const { id } = req.params;

        // 1. Safety Check: Is anyone still plugged into this box?
        const checkClients = await pool.query(
            'SELECT id FROM subscriptions WHERE nap_id = $1 LIMIT 1', 
            [id]
        );

        if (checkClients.rows.length > 0) {
            return res.status(400).json({ 
                error: 'Cannot delete. There are still active clients connected to this NAP box.' 
            });
        }

        // 2. If clear, delete it
        await pool.query('DELETE FROM nap_boxes WHERE id = $1', [id]);
        
        res.status(200).json({ message: 'NAP Box removed from infrastructure.' });
    } catch (err) {
        console.error('Delete NAP Error:', err);
        res.status(500).json({ error: 'Failed to delete NAP box.' });
    }
});


// ROUTE: Audit and Sync Subscriptions with MikroTik
// GET -> https://www.rps-mgmtools.online:16908/api/network/client-sync
router.get('/client-sync', verifyTechOrAdmin, async (req, res) => {
    try {
        // 1. Fetch all active subscriptions from PostgreSQL
        const dbSubsQuery = await pool.query(`
            SELECT s.*, c.first_name, c.last_name 
            FROM subscriptions s 
            JOIN client_profiles c ON s.client_id = c.id 
            WHERE s.status != 'archived'
        `);
        const dbSubs = dbSubsQuery.rows;

        // 2. Connect using the persistent tunnel & fetch BOTH lists
        const conn = await getMikrotik();
        const mkSecrets = await safeMikrotikPrint(conn, '/ppp/secret/print');
        const mkActive = await safeMikrotikPrint(conn, '/ppp/active/print'); 

       // 3. Set up our buckets and quick-lookups
        const synced = [];
        const missing = [];
        const rogue = [];

        const mkSecretMap = new Map();
        mkSecrets.forEach(sec => mkSecretMap.set(sec.name, sec));

         const dbSubMap = new Map();
        dbSubs.forEach(sub => dbSubMap.set(sub.pppoe_username, sub));

        const activeSessionMap = new Map();
        mkActive.forEach(s => s.name && activeSessionMap.set(s.name, s));

       // 4. Cross-Check: Database -> MikroTik (Find Synced and Missing)
        dbSubs.forEach(sub => {
            const mkSecret = mkSecretMap.get(sub.pppoe_username);

            if (mkSecret) {
              const session = activeSessionMap.get(sub.pppoe_username);
                 synced.push({
                   ...sub,
                    mikrotik_profile: mkSecret.profile || 'default',
                    is_online: !!session,
                    address: session ? session.address : null
                });
            } else {
                missing.push(sub);
            }
        });

          // 5. Cross-Check: MikroTik -> Database (Find Rogues)
        mkSecrets.forEach(sec => {
           if (!dbSubMap.has(sec.name)) {
                const session = activeSessionMap.get(sec.name);
                rogue.push({
                    pppoe_username: sec.name,
                    password: sec.password || '',
                    profile: sec.profile || 'default',
                    is_online: !!session,
                    address: session ? session.address : null
                });
            }
        });

         // 6. Send the audit report back to React
        res.status(200).json({
            total_db: dbSubs.length,
            total_mikrotik: mkSecrets.length,
            synced,
            missing,
            rogue
        });

   } catch (err) {
        console.error('Audit Error:', err);
        res.status(500).json({ error: 'Failed to audit clients with MikroTik.' });
    }
});
// ROUTE: Delete a Rogue Secret
// DELETE -> https://www.rps-mgmtools.online:16908/api/network/rogue/:username
router.delete('/rogue/:username', verifyTechOrAdmin, async (req, res) => {
    try {
        const conn = await getMikrotik();
        // In MikroTik API, you can target a secret directly by its name
        await conn.write('/ppp/secret/remove', [`=numbers=${req.params.username}`]);
        res.status(200).json({ message: 'Rogue secret instantly nuked from MikroTik.' });
    } catch (err) {
        console.error('Delete Rogue Error:', err);
        res.status(500).json({ error: 'Failed to delete secret from MikroTik.' });
    }
});


module.exports = router;