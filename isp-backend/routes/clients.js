const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const getMikrotik = require('../config/mikrotik');
const verifyTechOrAdmin = require('../middleware/authGuard');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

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

// Middleware for Client Portal
const verifyClient = (req, res, next) => {
    const token = req.header('Authorization')?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'Access denied' });
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = decoded.user || decoded;
        if (req.user.role !== 'client') return res.status(403).json({ error: 'Clients only.' });
        next();
    } catch (err) {
        res.status(400).json({ error: 'Invalid token' });
    }
};

// ROUTE: Get Client's Own Dashboard Data
router.get('/me/dashboard', verifyClient, async (req, res) => {
    try {
        // 1. Get profile, subscription, plan
        const profileRes = await pool.query(`
            SELECT 
                cp.*, 
                s.id as sub_id, s.pppoe_username, s.status as sub_status, s.due_day,
                p.name as plan_name, p.price as plan_price
            FROM client_profiles cp
            LEFT JOIN subscriptions s ON cp.id = s.client_id
            LEFT JOIN plans p ON s.plan_id = p.id
            WHERE cp.user_id = $1
        `, [req.user.id]);

        if (profileRes.rows.length === 0) return res.status(404).json({ error: 'Profile not found' });
        const profile = profileRes.rows[0];

        // 2. Get Live Router Status
        let isOnline = false;
        let ipAddress = null;
        if (profile.pppoe_username && profile.sub_status !== 'Terminated') {
            try {
                const conn = await getMikrotik();
                const mkActive = await safeMikrotikPrint(conn, '/ppp/active/print');
                const session = mkActive.find(s => s.name === profile.pppoe_username);
                if (session) {
                    isOnline = true;
                    ipAddress = session.address;
                }
            } catch (e) {
                console.warn('Mikrotik status check failed for portal user.');
            }
        }
        profile.is_online = isOnline;
        profile.ip_address = ipAddress;

        // 3. Get Invoices
        const invoiceRes = await pool.query(`SELECT * FROM invoices WHERE client_id = $1 ORDER BY due_date DESC`, [profile.id]);
        const totalDue = invoiceRes.rows.filter(inv => inv.status === 'unpaid').reduce((sum, inv) => sum + parseFloat(inv.amount_due), 0);

        res.json({ profile, invoices: invoiceRes.rows, totalDue });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to load dashboard' });
    }
});

// ROUTE: Update Client's Own Profile
router.put('/me/profile', verifyClient, async (req, res) => {
    try {
        const {
            first_name, last_name, address, phone,
            email, fb_handle, messenger_handle, date_of_birth, gender,
            portal_password
        } = req.body;

        const dob = date_of_birth ? date_of_birth : null;

        const updateQuery = `
            UPDATE client_profiles
            SET first_name = $1, last_name = $2, address = $3, phone = $4,
                email = $5, fb_handle = $6, messenger_handle = $7, 
                date_of_birth = $8, gender = $9
            WHERE user_id = $10
            RETURNING *
        `;

        const values = [
            first_name, last_name, address, phone,
            email, fb_handle, messenger_handle, dob, gender,
            req.user.id
        ];

        const result = await pool.query(updateQuery, values);
        if (result.rows.length === 0) return res.status(404).json({ error: "Profile not found." });
        
        if (portal_password && portal_password.trim() !== '') {
            const salt = await bcrypt.genSalt(10);
            const hashedPassword = await bcrypt.hash(portal_password, salt);
            await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hashedPassword, req.user.id]);
        }

        res.json({ message: "Profile updated successfully.", profile: result.rows[0] });
    } catch (err) {
        console.error('Update Profile Error:', err);
        res.status(500).json({ error: "Failed to update profile." });
    }
});

// ROUTE: Quick Assign NAP & Port
router.put('/:id/assign-port', verifyTechOrAdmin, async (req, res) => {
    try {
        const { nap_id, port_number } = req.body;
        const clientId = req.params.id;
        
        await pool.query(
            `UPDATE subscriptions SET nap_id = $1, port_number = $2 WHERE client_id = $3`,
            [nap_id ? parseInt(nap_id) : null, port_number ? parseInt(port_number) : null, clientId]
        );
        
        res.json({ message: "NAP and Port assigned successfully." });
    } catch (err) {
        console.error('Assign Port Error:', err);
        res.status(500).json({ error: "Failed to assign port." });
    }
});

// HELPER: Get all speed plans for the dropdown
router.get('/plans', verifyTechOrAdmin, async (req, res) => {
    try {
        const plans = await pool.query("SELECT id, name, price, mikrotik_profile FROM plans");
        res.json(plans.rows);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch plans' });
    }
});

// ROUTE: Create a new Subscription Plan
router.post('/plans', verifyTechOrAdmin, async (req, res) => {
    try {
        const { name, price, mikrotik_profile } = req.body;
        const newPlan = await pool.query(
            `INSERT INTO plans (name, price, mikrotik_profile) VALUES ($1, $2, $3) RETURNING *`,
            [name, price, mikrotik_profile]
        );
        res.status(201).json(newPlan.rows[0]);
    } catch (err) {
        res.status(500).json({ error: 'Failed to create plan.' });
    }
});

// ROUTE: Update a Subscription Plan
router.put('/plans/:id', verifyTechOrAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { name, price, mikrotik_profile } = req.body;

        if (!name || !price || !mikrotik_profile) {
            return res.status(400).json({ error: 'All fields are required.' });
        }

        const updatedPlan = await pool.query(
            `UPDATE plans SET name = $1, price = $2, mikrotik_profile = $3 WHERE id = $4 RETURNING *`,
            [name, price, mikrotik_profile, id]
        );

        if (updatedPlan.rows.length === 0) return res.status(404).json({ error: 'Plan not found.' });
        res.json(updatedPlan.rows[0]);
    } catch (err) {
        console.error('Update Plan Error:', err);
        res.status(500).json({ error: 'Failed to update plan.' });
    }
});

// ROUTE: Delete a Subscription Plan
router.delete('/plans/:id', verifyTechOrAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const check = await pool.query('SELECT id FROM subscriptions WHERE plan_id = $1 LIMIT 1', [id]);
        if (check.rows.length > 0) {
            return res.status(400).json({ error: 'Cannot delete. You have active clients on this plan.' });
        }
        await pool.query('DELETE FROM plans WHERE id = $1', [id]);
        res.status(200).json({ message: 'Plan deleted.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete plan.' });
    }
});

// ROUTE: Get MikroTik profiles that are not yet in the DB
router.get('/unrecorded-profiles', verifyTechOrAdmin, async (req, res) => {
    try {
        // 1. Get all profiles from MikroTik
        const conn = await getMikrotik();
        const mkProfiles = await safeMikrotikPrint(conn, '/ppp/profile/print');
        const mkProfileNames = mkProfiles.map(p => p.name);

        // 2. Get all profiles already in our database
        const dbRes = await pool.query('SELECT mikrotik_profile FROM plans');
        const dbProfileNames = dbRes.rows.map(r => r.mikrotik_profile);

        // 3. Filter out the ones we already have, excluding default profiles
        const unrecordedProfiles = mkProfileNames.filter(name => 
            !dbProfileNames.includes(name) && name !== 'default' && name !== 'default-encryption'
        );

        res.status(200).json(unrecordedProfiles);
    } catch (err) {
        res.status(500).json({ error: 'Failed to sync profiles with router.' });
    }
});

// ROUTE: Get Master Client Dashboard Data
router.get('/dashboard', verifyTechOrAdmin, async (req, res) => {
    try {
        const clientsQuery = await pool.query(`
            SELECT 
                c.id AS client_id, c.user_id, c.first_name, c.last_name, c.address, c.phone,
                s.id AS sub_id, s.pppoe_username, s.pppoe_password, s.status AS sub_status, s.due_day, s.port_number, s.start_date, s.router_model, s.router_web_user AS web_username, s.router_web_pass AS web_password, s.modem_mac_address, s.modem_serial, s.router_lan_ip,
                p.name AS plan_name, p.price AS plan_price,
                n.name AS nap_name,
                (SELECT COUNT(*) FROM invoices i WHERE i.subscription_id = s.id AND i.status = 'unpaid') AS unpaid_bills,
                (SELECT MIN(due_date) FROM invoices i WHERE i.subscription_id = s.id AND i.status = 'unpaid') AS oldest_unpaid_date,
                (SELECT p.date_paid FROM payments p JOIN invoices inv ON p.invoice_id = inv.id WHERE inv.subscription_id = s.id ORDER BY p.date_paid DESC LIMIT 1) AS last_payment_date
            FROM client_profiles c
            JOIN subscriptions s ON c.id = s.client_id
            LEFT JOIN plans p ON s.plan_id = p.id
            LEFT JOIN nap_boxes n ON s.nap_id = n.id
            WHERE s.status != 'archived'
            ORDER BY c.id DESC
        `);
        
        let activeIpMap = {};
        let routerIsOnline = true;
        let mikrotikSecretsMap = new Map(); // To store PPPoE username -> profile

        try {
            const conn = await getMikrotik();
            const mkActive = await safeMikrotikPrint(conn, '/ppp/active/print');
            mkActive.forEach(session => {
                if (session.name) activeIpMap[session.name] = session.address;
            });

            // Fetch all PPP secrets to get their assigned profiles
            const mkSecrets = await safeMikrotikPrint(conn, '/ppp/secret/print');
            mkSecrets.forEach(secret => {
                if (secret.name) {
                    mikrotikSecretsMap.set(secret.name, secret.profile || 'default');
                }
            });
        } catch (mkErr) {
            console.error("MikroTik fetch failed:", mkErr.message);
            routerIsOnline = false; // Flag it as offline
        }

        const dashboardData = clientsQuery.rows.map(client => ({
            ...client,
            is_online: !!activeIpMap[client.pppoe_username],
            ip_address: activeIpMap[client.pppoe_username] || null,
            has_late_payment: parseInt(client.unpaid_bills) > 0,
            mikrotik_profile_actual: mikrotikSecretsMap.get(client.pppoe_username) || null,
            mikrotik_secret_exists: mikrotikSecretsMap.has(client.pppoe_username)
        }));

        res.status(200).json({
            router_online: routerIsOnline,
            clients: dashboardData
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to load master dashboard.' });
    }
});


// ROUTE: GET A FULL CLIENT PROFILE (Include Subscriptions, NAP, and Invoices)
router.get('/:id/full-profile', verifyTechOrAdmin, async (req, res) => {
    try {
        const clientId = req.params.id;

        // 1. Get Profile, Subscription, Plan, Modem, and NAP Info
        const profileQuery = `
            SELECT 
                cp.*, 
                s.id as sub_id, s.pppoe_username, s.pppoe_password, s.status as sub_status, s.start_date, s.due_day, s.router_model, s.router_web_user, s.router_web_pass, s.modem_mac_address, s.modem_serial, s.nap_id, s.router_lan_ip,
                p.name as plan_name, p.price as plan_price,
                n.name as nap_name, s.port_number, n.latitude, n.longitude
            FROM client_profiles cp
            LEFT JOIN subscriptions s ON cp.id = s.client_id
            LEFT JOIN plans p ON s.plan_id = p.id
            LEFT JOIN nap_boxes n ON s.nap_id = n.id
            WHERE cp.id = $1
        `;
        const profileResult = await pool.query(profileQuery, [clientId]);

        if (profileResult.rows.length === 0) {
            return res.status(404).json({ error: "Client not found" });
        }

        // 2. Get Invoice History
        const invoiceQuery = `
            SELECT * FROM invoices 
            WHERE client_id = $1 
            ORDER BY due_date DESC
        `;
        const invoiceResult = await pool.query(invoiceQuery, [clientId]);

        res.json({
            profile: profileResult.rows[0],
            invoices: invoiceResult.rows
        });
    } catch (err) {
        console.error('Error fetching full client profile:', err);
        res.status(500).json({ error: "Server error fetching profile" });
    }
});

// ROUTE: UPDATE CLIENT PROFILE DETAILS
router.put('/:id/profile', verifyTechOrAdmin, async (req, res) => {
    const dbClient = await pool.connect();
    try {
        await dbClient.query('BEGIN');
        const clientId = req.params.id;
        const {
            first_name, last_name, address, phone,
            email, fb_handle, messenger_handle, date_of_birth, gender, notes,
            portal_password,
            // Subscription / Network fields
            pppoe_username, pppoe_password, due_day,
            router_model, router_web_user, router_web_pass, router_lan_ip, modem_mac_address, modem_serial,
            nap_id, port_number
        } = req.body;

        const dob = date_of_birth ? date_of_birth : null;

        // 1. Update Client Profile
        const profileQuery = `
            UPDATE client_profiles
            SET first_name = $1, last_name = $2, address = $3, phone = $4,
                email = $5, fb_handle = $6, messenger_handle = $7, 
                date_of_birth = $8, gender = $9, notes = $10
            WHERE id = $11
            RETURNING user_id
        `;
        const profileRes = await dbClient.query(profileQuery, [first_name, last_name, address, phone, email, fb_handle, messenger_handle, dob, gender, notes, clientId]);
        if (profileRes.rows.length === 0) throw new Error("Client profile not found.");
        const userId = profileRes.rows[0].user_id;

        // 2. Update Subscription Details
        const subQuery = `
            UPDATE subscriptions
            SET pppoe_username = $1, pppoe_password = $2, due_day = $3,
                router_model = $4, router_web_user = $5, router_web_pass = $6,
                modem_mac_address = $7, modem_serial = $8, router_lan_ip = $9,
                nap_id = $10, port_number = $11
            WHERE client_id = $12
            RETURNING plan_id
        `;
        const subParams = [
            pppoe_username, pppoe_password, parseInt(due_day),
            router_model || null, router_web_user || null, router_web_pass || null,
            modem_mac_address || null, modem_serial || null, router_lan_ip || null,
            nap_id ? parseInt(nap_id) : null, port_number ? parseInt(port_number) : null,
            clientId
        ];
        const subRes = await dbClient.query(subQuery, subParams);

        // 3. Update Portal Password if provided
        if (portal_password && portal_password.trim() !== '') {
            const salt = await bcrypt.genSalt(10);
            const hashedPassword = await bcrypt.hash(portal_password, salt);
            await dbClient.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hashedPassword, userId]);
        }

        // 4. MikroTik Sync
        if (subRes.rows.length > 0) {
            try {
                const conn = await getMikrotik();
                const planRes = await dbClient.query(`SELECT mikrotik_profile FROM plans WHERE id = $1`, [subRes.rows[0].plan_id]);
                const mkProfile = planRes.rows[0].mikrotik_profile;

                const allSecrets = await safeMikrotikPrint(conn, '/ppp/secret/print');
                const targetSecret = allSecrets.find(s => s.name === pppoe_username);

                if (targetSecret) {
                    await conn.write('/ppp/secret/set', [
                        `=numbers=${targetSecret['.id']}`,
                        `=password=${pppoe_password}`,
                        `=profile=${mkProfile}`
                    ]);
                } else {
                    await conn.write('/ppp/secret/add', [
                        `=name=${pppoe_username}`,
                        `=password=${pppoe_password}`,
                        `=profile=${mkProfile}`,
                        `=service=pppoe`
                    ]);
                }
            } catch (mkErr) {
                console.warn("Mikrotik sync skipped during profile update:", mkErr.message);
            }
        }

        await dbClient.query('COMMIT');
        res.json({ message: "Master profile updated successfully." });
    } catch (err) {
        await dbClient.query('ROLLBACK');
        res.status(500).json({ error: err.message || "Failed to update profile." });
    } finally {
        dbClient.release();
    }
});


router.put('/terminate/:subId', verifyTechOrAdmin, async (req, res) => {
    const dbClient = await pool.connect();
    try {
        await dbClient.query('BEGIN');
        const { subId } = req.params;

        const subRes = await dbClient.query(
            `UPDATE subscriptions SET status = 'Terminated' WHERE id = $1 RETURNING pppoe_username`, 
            [subId]
        );
        if (subRes.rows.length === 0) throw new Error('Subscription not found');
        const pppoe = subRes.rows[0].pppoe_username;

        const conn = await getMikrotik();

        // 0. Ensure NON-PAYMENT profile exists to prevent crash
        const profiles = await safeMikrotikPrint(conn, '/ppp/profile/print', ['?name=NON-PAYMENT']);
        if (profiles.length === 0) {
            await conn.write('/ppp/profile/add', ['=name=NON-PAYMENT', '=comment=Auto-created by RPS']);
        }

        // 🛡️ FIX: Fetch all secrets safely to prevent RouterOS v7 !empty crashes on targeted queries
        const allSecrets = await safeMikrotikPrint(conn, '/ppp/secret/print');
        const targetSecret = allSecrets.find(s => s.name === pppoe);
        if (!targetSecret) {
            // This will trigger the ROLLBACK below, which is correct.
            throw new Error(`Secret "${pppoe}" does not exist on the router. Cannot set profile.`);
        }
        const secretId = targetSecret['.id'];

        await conn.write('/ppp/secret/set', [`=numbers=${secretId}`, `=profile=NON-PAYMENT`]);

        // 🛡️ FIX: Fetch all active sessions safely, then filter in JavaScript to prevent API crashes.
        const allActiveSessions = await safeMikrotikPrint(conn, '/ppp/active/print');
        const sessionToKick = allActiveSessions.find(s => s.name === pppoe);

        if (sessionToKick) {
            await conn.write('/ppp/active/remove', [`=numbers=${sessionToKick['.id']}`]);
        }

        await dbClient.query('COMMIT');
        res.status(200).json({ message: 'Client terminated and kicked to NON-PAYMENT profile.' });
    } catch (err) {
        await dbClient.query('ROLLBACK'); // 🛡️ Reverts the DB if MikroTik is offline!
        console.error('TERMINATION ERROR:', err); // <-- Added for debugging
        res.status(500).json({ error: 'Failed to terminate client. Router may be offline.' });
    } finally {
        dbClient.release();
    }
});


// ROUTE: Force Restore a Terminated Client
router.put('/restore/:subId', verifyTechOrAdmin, async (req, res) => {
    const dbClient = await pool.connect();
    try {
        await dbClient.query('BEGIN');
        const { subId } = req.params;

        // 1. Get subscription data to find the correct plan profile
        const subRes = await dbClient.query(
            `SELECT s.pppoe_username, p.mikrotik_profile
             FROM subscriptions s
             JOIN plans p ON s.plan_id = p.id
             WHERE s.id = $1 AND s.status = 'Terminated'`,
            [subId]
        );

        if (subRes.rows.length === 0) throw new Error('Terminated subscription not found or plan is missing.');
        const { pppoe_username, mikrotik_profile } = subRes.rows[0];

        // 2. Update DB status back to 'active'
        await dbClient.query(`UPDATE subscriptions SET status = 'active' WHERE id = $1`, [subId]);

        // 3. Update MikroTik secret profile
        const conn = await getMikrotik();
        const allSecrets = await safeMikrotikPrint(conn, '/ppp/secret/print');
        const targetSecret = allSecrets.find(s => s.name === pppoe_username);
        if (!targetSecret) throw new Error(`Secret "${pppoe_username}" does not exist on the router.`);
        
        const secretId = targetSecret['.id'];
        await conn.write('/ppp/secret/set', [`=numbers=${secretId}`, `=profile=${mikrotik_profile}`]);

        await dbClient.query('COMMIT');
        res.status(200).json({ message: 'Client connection restored successfully.' });

    } catch (err) {
        await dbClient.query('ROLLBACK');
        console.error('FORCE RESTORE ERROR:', err);
        res.status(500).json({ error: err.message || 'Failed to restore connection.' });
    } finally {
        dbClient.release();
    }
});


// ROUTE: Archive Client (Free up port and modem)
router.put('/archive/:subId', verifyTechOrAdmin, async (req, res) => {
    const dbClient = await pool.connect();
    try {
        await dbClient.query('BEGIN');
        const { subId } = req.params;

        // 1. Fetch Subscription details
        const subRes = await dbClient.query(
            `SELECT pppoe_username FROM subscriptions WHERE id = $1`,
            [subId]
        );

        if (subRes.rows.length === 0) throw new Error('Subscription not found.');
        const { pppoe_username } = subRes.rows[0];

        // 2. Archive Subscription 
        // We append a timestamp to the username to keep history but free the original username for reuse
        const archivedUsername = `${pppoe_username}_ARCHIVED_${Date.now()}`;
        
        await dbClient.query(
            `UPDATE subscriptions 
             SET status = 'archived', 
                 nap_id = NULL, 
                 port_number = NULL, 
                 pppoe_username = $1
             WHERE id = $2`,
            [archivedUsername, subId]
        );

        // 3. Mark unpaid invoices as 'archived' so they don't show in billing
        await dbClient.query(
            `UPDATE invoices SET status = 'archived' WHERE subscription_id = $1 AND status = 'unpaid'`,
            [subId]
        );

        // 4. Remove MikroTik Secret & Kick user
        const conn = await getMikrotik();
        const allSecrets = await safeMikrotikPrint(conn, '/ppp/secret/print');
        const targetSecret = allSecrets.find(s => s.name === pppoe_username);
        if (targetSecret) {
            await conn.write('/ppp/secret/remove', [`=numbers=${targetSecret['.id']}`]);
        }
        const allActiveSessions = await safeMikrotikPrint(conn, '/ppp/active/print');
        const sessionToKick = allActiveSessions.find(s => s.name === pppoe_username);
        if (sessionToKick) {
            await conn.write('/ppp/active/remove', [`=numbers=${sessionToKick['.id']}`]);
        }

        await dbClient.query('COMMIT');
        res.json({ message: 'Client archived. Port freed and router access revoked.' });

    } catch (err) {
        await dbClient.query('ROLLBACK');
        console.error('ARCHIVE ERROR:', err);
        res.status(500).json({ error: err.message || 'Failed to archive client.' });
    } finally {
        dbClient.release();
    }
});

// ROUTE: Update Router / PPPoE Credentials
router.put('/update-pppoe/:subId', verifyTechOrAdmin, async (req, res) => {
    const dbClient = await pool.connect();
    try {
        await dbClient.query('BEGIN');
        const { subId } = req.params;
         const { pppoe_username, pppoe_password, router_model, router_web_user, router_web_pass, router_lan_ip, modem_mac_address, modem_serial } = req.body;
        
        // Check if username is already used by ANOTHER subscription in the database
        const checkRes = await dbClient.query(`SELECT id FROM subscriptions WHERE pppoe_username = $1 AND id != $2`, [pppoe_username, subId]);
        if (checkRes.rows.length > 0) throw new Error('This PPPoE username is already used by another client in the database.');
        
        const subRes = await dbClient.query(`
            SELECT s.id, s.pppoe_username AS old_pppoe, p.mikrotik_profile 
            FROM subscriptions s 
            JOIN plans p ON s.plan_id = p.id
            WHERE s.id = $1`, [subId]
        );
        if (subRes.rows.length === 0) throw new Error('Subscription not found.');
        const sub = subRes.rows[0];

        await dbClient.query(
            `UPDATE subscriptions 
                 SET pppoe_username = $1, pppoe_password = $2, router_model = $3, router_web_user = $4, router_web_pass = $5, modem_mac_address = $6, modem_serial = $7, router_lan_ip = $8
                 WHERE id = $9`,
                [pppoe_username, pppoe_password, router_model || null, router_web_user || null, router_web_pass || null, modem_mac_address || null, modem_serial || null, router_lan_ip || null, subId]
        );

        const conn = await getMikrotik();
        
        // 🛡️ GHOST USER TRACKING:
        // We intentionally DO NOT delete the old secret here. Because the DB now 
        // points to the NEW pppoe_username, the old hardware will automatically 
        // be caught by your "Active Ghost Scanner" if it stays plugged in!

        // Kick old active session
        const allActiveSessions = await safeMikrotikPrint(conn, '/ppp/active/print');
        const sessionToKick = allActiveSessions.find(s => s.name === sub.old_pppoe);
        
        if (sessionToKick) {
            await conn.write('/ppp/active/remove', [`=numbers=${sessionToKick['.id']}`]);
        }

        // Add or update new secret
        const allSecrets = await safeMikrotikPrint(conn, '/ppp/secret/print');
        const targetSecret = allSecrets.find(s => s.name === pppoe_username);
        if (targetSecret) {
            // Do nothing: If it's already in MikroTik, we just map it in the DB and leave the router intact.
        } else {
            await conn.write('/ppp/secret/add', [
                `=name=${pppoe_username}`, 
                `=password=${pppoe_password}`, 
                `=profile=${sub.mikrotik_profile}`, 
                `=service=pppoe`
            ]);
        }
        await dbClient.query('COMMIT');
        
        res.status(200).json({ message: 'PPPoE credentials updated successfully.' });

    } catch (err) {
        await dbClient.query('ROLLBACK');
        console.error('Modem Swap Error:', err);
        res.status(500).json({ error: err.message || 'Failed to update PPPoE credentials.' });
    } finally {
        dbClient.release();
    }
});

// ROUTE: Update Web UI Credentials (Quick Edit)
router.put('/update-web-credentials/:subId', verifyTechOrAdmin, async (req, res) => {
    try {
        const { subId } = req.params;
        const { router_web_user, router_web_pass } = req.body;
        
        await pool.query(
            `UPDATE subscriptions SET router_web_user = $1, router_web_pass = $2 WHERE id = $3`,
            [router_web_user || null, router_web_pass || null, subId]
        );
        
        res.status(200).json({ message: 'Web UI credentials updated successfully.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to update Web UI credentials.' });
    }
});

// ROUTE: Confirm / Overwrite LAN IP on Provisioning Success
router.put('/update-lan-ip/:subId', verifyTechOrAdmin, async (req, res) => {
    try {
        const { subId } = req.params;
        const { router_lan_ip } = req.body;
        
        await pool.query(
            `UPDATE subscriptions SET router_lan_ip = $1 WHERE id = $2`,
            [router_lan_ip || null, subId]
        );
        
        res.status(200).json({ message: 'LAN IP updated successfully.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to update LAN IP.' });
    }
});

// ROUTE: Find ACTIVE Ghost Users
router.get('/active-ghosts', verifyTechOrAdmin, async (req, res) => {
    try {
        const dbRes = await pool.query("SELECT pppoe_username FROM subscriptions");
        const dbUsers = dbRes.rows.map(row => row.pppoe_username);

        const conn = await getMikrotik();
        const activeConnections = await safeMikrotikPrint(conn, '/ppp/active/print');

        const ghostUsers = activeConnections.filter(session => {
            if (!session.name) return false;
            return !dbUsers.includes(session.name);
        }).map(ghost => ({
            mikrotik_id: ghost['.id'], 
            name: ghost.name,
            address: ghost.address || 'Unknown IP',
            caller_id: ghost['caller-id'] || 'Unknown MAC',
            uptime: ghost.uptime || '0s'
        }));

        res.status(200).json(ghostUsers);
    } catch (err) {
        console.error('Active Ghost Hunter Error:', err);
        res.status(500).json({ error: 'Failed to scan for active ghost users.' });
    }
});

// ROUTE: Terminate Active Ghost Session
router.post('/kill-ghost', verifyTechOrAdmin, async (req, res) => {
    try {
        const { mikrotik_id } = req.body;
        const conn = await getMikrotik();
        await conn.write('/ppp/active/remove', [`=numbers=${mikrotik_id}`]);
        res.status(200).json({ message: 'Ghost session terminated.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to disconnect ghost user.' });
    }
});

// ROUTE: Re-sync a missing secret back to MikroTik
router.post('/resync-secret', verifyTechOrAdmin, async (req, res) => {
    const { pppoe_username } = req.body;
    if (!pppoe_username) {
        return res.status(400).json({ error: 'PPPoE username is required.' });
    }

    try {
        const conn = await getMikrotik();
        // 1. Try to find active subscription first
        const query = `
            SELECT 
                p.mikrotik_profile,
                s.pppoe_password
            FROM subscriptions s
            JOIN plans p ON s.plan_id = p.id
            WHERE s.pppoe_username = $1
        `;
        const subResult = await pool.query(query, [pppoe_username]);

        if (subResult.rows.length > 0) {
            const { mikrotik_profile, pppoe_password } = subResult.rows[0];
            
            await conn.write('/ppp/secret/add', [
                `=name=${pppoe_username}`, 
                `=password=${pppoe_password}`, 
                `=profile=${mikrotik_profile}`, 
                `=service=pppoe`
            ]);
            return res.status(200).json({ message: `Client secret ${pppoe_username} synced.` });
        }

        throw new Error('No record found in DB for this username.');
    } catch (err) {

        res.status(500).json({ error: err.message || 'Failed to re-sync secret.' });
    }
});
// ROUTE: Master Client Registration

// --- REGISTRATION HELPER FUNCTIONS ---

async function createWebUser(dbClient, { username, password }) {
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);
    const userRes = await dbClient.query(
        `INSERT INTO users (username, password_hash, role, status) VALUES ($1, $2, 'client', 'active') RETURNING id`,
        [username, hashedPassword]
    );
    return userRes.rows[0].id;
}

async function createClientProfile(dbClient, { userId, first_name, last_name, email, address, phone, fb_handle, messenger_handle, date_of_birth, gender, notes }) {
    const profileRes = await dbClient.query(
        `INSERT INTO client_profiles (
            user_id, first_name, last_name, email, address, phone, 
            fb_handle, messenger_handle, date_of_birth, gender, notes
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
        [userId, first_name, last_name, email || null, address, phone, fb_handle || null, messenger_handle || null, date_of_birth || null, gender || null, notes || null]
    );
    return profileRes.rows[0].id;
}

async function recordInstallation(dbClient, { clientId, fee, staffList }) {
    if (!fee || fee <= 0 || !staffList || staffList.length === 0) return;

    const installRes = await dbClient.query(
        `INSERT INTO installations (client_id, install_date, total_fee) VALUES ($1, CURRENT_DATE, $2) RETURNING id`,
        [clientId, fee]
    );
    const installId = installRes.rows[0].id;
    const splitAmount = (fee / staffList.length).toFixed(2);

    for (const staff of staffList) {
        await dbClient.query(
            `INSERT INTO installation_commissions (installation_id, staff_id, commission_amount, is_paid) 
             VALUES ($1, $2, $3, $4)`,
            [installId, staff.id, splitAmount, staff.is_paid]
        );
    }
}

async function createSubscription(dbClient, { clientId, planId, mikrotikId, napId, portNumber, pppoeUsername, pppoePassword, dueDay, routerModel, routerWebUser, routerWebPass, modemMacAddress, modemSerial, startDate, routerLanIp }) {
    await dbClient.query(
        `INSERT INTO subscriptions (client_id, plan_id, mikrotik_id, nap_id, port_number, pppoe_username, pppoe_password, due_day, status, start_date, router_model, router_web_user, router_web_pass, modem_mac_address, modem_serial, router_lan_ip) 
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', COALESCE($14, CURRENT_DATE), $9, $10, $11, $12, $13, $15)`,
        [clientId, planId, mikrotikId || 1, napId, portNumber, pppoeUsername, pppoePassword, dueDay, routerModel || null, routerWebUser || null, routerWebPass || null, modemMacAddress || null, modemSerial || null, startDate || null, routerLanIp || null]
    );
}

async function updateMikrotikForNewClient(dbClient, { pppoeUsername, pppoePassword, planId }) {
    const planRes = await dbClient.query(`SELECT mikrotik_profile FROM plans WHERE id = $1`, [planId]);
    if (planRes.rows.length === 0) throw new Error('Plan not found.');
    const mkProfile = planRes.rows[0].mikrotik_profile;

    const conn = await getMikrotik();
    
    const allSecrets = await safeMikrotikPrint(conn, '/ppp/secret/print');
    const targetSecret = allSecrets.find(s => s.name === pppoeUsername);

    if (targetSecret) {
        const secretId = targetSecret['.id'];
        await conn.write('/ppp/secret/set', [
            `=numbers=${secretId}`, `=password=${pppoePassword}`, `=profile=${mkProfile}` 
        ]);
    } else {
        await conn.write('/ppp/secret/add', [
            `=name=${pppoeUsername}`, `=password=${pppoePassword}`, `=profile=${mkProfile}`, `=service=pppoe` 
        ]);
    }
}

// ROUTE: 1-Click Sync for Rogue/Ghost Clients (Import existing router users into DB)
router.post('/sync-rogue', verifyTechOrAdmin, async (req, res) => {
    const dbClient = await pool.connect();
    try {
        await dbClient.query('BEGIN');
        const { pppoe_username, pppoe_password, mikrotik_profile, first_name, last_name, phone, address, plan_id, due_day, router_lan_ip, router_web_user, router_web_pass } = req.body;

        if (!pppoe_username) throw new Error('PPPoE username is required.');

        // 1. Check if PPPoE is already in DB to prevent duplicates
        const check = await dbClient.query(`SELECT id FROM subscriptions WHERE pppoe_username = $1`, [pppoe_username]);
        if (check.rows.length > 0) throw new Error('This PPPoE username is already registered in the database.');

        // 2. Find a matching plan based on profile, or fallback to the first available plan
        let finalPlanId = plan_id;
        if (!finalPlanId) {
            const planRes = await dbClient.query(`SELECT id FROM plans WHERE mikrotik_profile = $1 LIMIT 1`, [mikrotik_profile]);
            if (planRes.rows.length > 0) {
                finalPlanId = planRes.rows[0].id;
            } else {
                const fallbackPlan = await dbClient.query(`SELECT id FROM plans LIMIT 1`);
                if (fallbackPlan.rows.length === 0) throw new Error('No subscription plans exist in the DB. Create one first.');
                finalPlanId = fallbackPlan.rows[0].id;
            }
        }

        // 3. Create a Portal User (Matching standard registration logic)
        const safeFirstName = (first_name || 'user').toLowerCase().replace(/\s+/g, '');
        const safeLastName = (last_name || pppoe_username).toLowerCase().replace(/\s+/g, '');
        const cleanPhone = phone ? phone.replace(/\D/g, '') : '';
        const phoneSuffix = cleanPhone.length >= 2 ? cleanPhone.slice(-2) : '00';
        
        const portalUser = `${safeFirstName}${phoneSuffix}`;
        const portalPass = `${safeLastName}${phoneSuffix}`;
        const newUserId = await createWebUser(dbClient, { username: portalUser, password: portalPass });

        // 4. Create a placeholder Client Profile
        const newClientId = await createClientProfile(dbClient, {
            userId: newUserId,
            first_name: first_name || 'Imported',
            last_name: last_name || pppoe_username,
            email: null,
            address: address || 'Pending Address Update',
            phone: phone || '00000000000',
            fb_handle: null,
            messenger_handle: null,
            date_of_birth: null,
            gender: null,
            notes: 'Imported directly from router via Quick Sync'
        });
        
        // 4.5 Calculate backdated start_date based on due_day
        const finalDueDay = parseInt(due_day) || new Date().getDate();
        const now = new Date();
        const startDateObj = new Date(now.getFullYear(), now.getMonth() - 1, finalDueDay);
        const startDateString = `${startDateObj.getFullYear()}-${String(startDateObj.getMonth() + 1).padStart(2, '0')}-${String(startDateObj.getDate()).padStart(2, '0')}`;

        // 5. Create Subscription (No NAP or Port assigned yet)
        await createSubscription(dbClient, {
            clientId: newClientId,
            planId: finalPlanId,
            mikrotikId: 1, 
            napId: null,
            portNumber: null,
            pppoeUsername: pppoe_username,
            pppoePassword: pppoe_password || 'hidden',
            dueDay: finalDueDay,
            startDate: startDateString,
            routerModel: null,
            routerWebUser: router_web_user || 'admin',
            routerWebPass: router_web_pass || null,
            routerLanIp: router_lan_ip || null
        });

        // Note: We DO NOT push to MikroTik here, because they already exist on the router!
        
        await dbClient.query('COMMIT');
        res.status(201).json({ message: 'Ghost client imported successfully! Update their details later.' });
    } catch (err) {
        await dbClient.query('ROLLBACK');
        console.error('Sync Rogue Error:', err);
        res.status(500).json({ error: err.message || 'Failed to sync ghost client.' });
    } finally {
        dbClient.release();
    }
});

const Joi = require('joi');

const registerSchema = Joi.object({
    first_name: Joi.string().required(),
    last_name: Joi.string().required(),
    email: Joi.string().email().allow(null, '').optional(),
    address: Joi.string().required(),
    phone: Joi.string().required(),
    fb_handle: Joi.string().allow(null, '').optional(),
    messenger_handle: Joi.string().allow(null, '').optional(),
    date_of_birth: Joi.date().allow(null).optional(),
    gender: Joi.string().allow(null, '').optional(),
    notes: Joi.string().allow(null, '').optional(),
    nap_id: Joi.number().integer().allow(null, '').optional(),
    port_number: Joi.number().integer().allow(null, '').optional(),
    pppoe_username: Joi.string().required(),
    pppoe_password: Joi.string().required(),
    plan_id: Joi.number().integer().required(),
    due_day: Joi.number().integer().min(1).max(31).required(),
    router_model: Joi.string().allow(null, '').optional(),
    router_web_user: Joi.string().allow(null, '').optional(),
    router_web_pass: Joi.string().allow(null, '').optional(),
    router_lan_ip: Joi.string().allow(null, '').optional(),
    modem_mac_address: Joi.string().allow(null, '').optional(),
    modem_serial: Joi.string().allow(null, '').optional(),
    portal_username: Joi.string().required(),
    portal_password: Joi.string().required(),
    installation_fee: Joi.number().positive().optional(),
    assigned_staff: Joi.array().items(
        Joi.object({
            id: Joi.number().integer().required(),
            is_paid: Joi.boolean().required()
        })
    ).optional()
});

router.post('/register', verifyTechOrAdmin, async (req, res) => {
    const dbClient = await pool.connect(); 
    try {
        // 🛡️ FIX: Added stripUnknown so Joi automatically cleans up React frontend artifacts 
        const { error, value } = registerSchema.validate(req.body, { stripUnknown: true });
        if (error) {
            return res.status(400).json({ error: error.details[0].message });
        }

        await dbClient.query('BEGIN');
        const { portal_username, portal_password } = value;

        if (!portal_username || !portal_password) throw new Error('Portal credentials are required.');

        const newUserId = await createWebUser(dbClient, { username: portal_username, password: portal_password });
        
        // We pass the Joi 'value' object directly, which matches snake_case column names now
        const newClientId = await createClientProfile(dbClient, { 
            userId: newUserId, 
            ...value 
        });

        await recordInstallation(dbClient, { clientId: newClientId, fee: value.installation_fee, staffList: value.assigned_staff });
        
        const mkQuery = await dbClient.query(`SELECT id FROM mikrotik_configs LIMIT 1`);
        const mikrotik_id = mkQuery.rows.length > 0 ? mkQuery.rows[0].id : 1;

        await createSubscription(dbClient, {
            clientId: newClientId,
            planId: value.plan_id,
            mikrotikId: mikrotik_id,
            napId: value.nap_id || null,
            portNumber: value.port_number || null,
            pppoeUsername: value.pppoe_username,
            pppoePassword: value.pppoe_password,
            dueDay: value.due_day,
            routerModel: value.router_model,
            routerWebUser: value.router_web_user,
            routerWebPass: value.router_web_pass,
            routerLanIp: value.router_lan_ip,
            modemMacAddress: value.modem_mac_address,
            modemSerial: value.modem_serial
        });

        await updateMikrotikForNewClient(dbClient, { 
            pppoeUsername: value.pppoe_username,
            pppoePassword: value.pppoe_password,
            planId: value.plan_id
        });

        await dbClient.query('COMMIT'); 
        res.status(201).json({ 
            message: 'Client successfully onboarded!',
            portal_access: { username: portal_username, password: portal_password }
        });

    } catch (err) {
        await dbClient.query('ROLLBACK'); 
        if (err.code === '23505') return res.status(400).json({ error: 'Username or PPPoE connection already exists.' });
        res.status(500).json({ error: err.message || 'Failed to onboard client.' });
    } finally {
        dbClient.release();
    }
});

// ROUTE: FULLY DELETE A CLIENT RECORD
router.delete('/:id', verifyTechOrAdmin, async (req, res) => {
    try {
        const clientId = req.params.id;

        // 1. Get the user_id associated with this client
        const profileRes = await pool.query('SELECT user_id FROM client_profiles WHERE id = $1', [clientId]);
        if (profileRes.rows.length === 0) {
            return res.status(404).json({ error: "Client not found." });
        }
        
        const userId = profileRes.rows[0].user_id;

        // 2. Delete the user. ON DELETE CASCADE will handle client_profiles, subscriptions, invoices, payments, etc.
        await pool.query('DELETE FROM users WHERE id = $1', [userId]);

        res.json({ message: "Client and all associated records deleted permanently." });
    } catch (err) {
        console.error('Delete Client Error:', err);
        res.status(500).json({ error: "Failed to delete client record." });
    }
});
module.exports = router;