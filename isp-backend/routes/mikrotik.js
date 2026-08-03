const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const getMikrotik = require('../config/mikrotik');
const verifyTechOnly = require('../middleware/techGuard');
const verifyTechOrAdmin = require('../middleware/authGuard');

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

// 1. FETCH LIVE INTERFACES FROM ROUTER
// GET -> https://www.rps-mgmtools.online:16908/api/mikrotik/interfaces
router.get('/interfaces', verifyTechOnly, async (req, res) => {
    try {
        const conn = await getMikrotik();
        // Ask the router for all physical and virtual interfaces
        const interfaces = await safeMikrotikPrint(conn, '/interface/print');
        
        // Filter it down to just the names and types (e.g., ether, vlan)
        const cleanList = interfaces.map(iface => ({
            name: iface.name,
            type: iface.type,
            running: iface.running === 'true'
        }));
        
        res.status(200).json(cleanList);
    } catch (err) {
        console.error('Failed to fetch interfaces:', err);
        res.status(500).json({ error: 'Could not reach MikroTik to read interfaces.' });
    }
});



// Import the getter from the watchdog
const { getLiveTraffic } = require('../services/trafficWatchdog');

// ROUTE: Get Live Speeds (Pulls from Node.js RAM, NOT the router!)
// GET -> https://www.rps-mgmtools.online:16908/api/mikrotik/live-traffic
router.get('/live-traffic', verifyTechOrAdmin, (req, res) => {
    // Boom. Instant response. Zero CPU cost.
    const liveData = getLiveTraffic();
    res.status(200).json(liveData);
});

 

// ROUTE: Get Live System Logs from Router
// GET -> https://www.rps-mgmtools.online:16908/api/mikrotik/system-logs
router.get('/system-logs', verifyTechOrAdmin, async (req, res) => {
    try {
        const conn = await getMikrotik();
        const logs = await safeMikrotikPrint(conn, '/log/print');
        
        // Reverse to get newest first, limit to 200 to prevent massive payloads freezing the app
        const recentLogs = logs.reverse().slice(0, 200);
        res.status(200).json(recentLogs);
    } catch (err) {
        console.error('Failed to fetch system logs:', err);
        res.status(500).json({ error: 'Could not fetch logs from router.' });
    }
});

// ROUTE: Get Webhook Connection History for a specific user
// GET -> https://www.rps-mgmtools.online:16908/api/mikrotik/connection-logs/:username
router.get('/connection-logs/:username', verifyTechOrAdmin, async (req, res) => {
    try {
        const { username } = req.params;
        const logs = await pool.query(
            `SELECT * FROM connection_logs 
             WHERE pppoe_username = $1 
             ORDER BY created_at DESC LIMIT 50`,
            [username]
        );
        res.status(200).json(logs.rows);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch connection logs.' });
    }
});


// ROUTE: Get ISP Traffic History (For Graphs)
// GET -> https://www.rps-mgmtools.online:16908/api/mikrotik/isp-history?range=day
router.get('/isp-history', verifyTechOrAdmin, async (req, res) => {
    try {
        const { range, start, end } = req.query;
        
        // Default to last 24 hours
        let timeFilter = `log_time >= NOW() - INTERVAL '24 HOURS'`; 

        if (range === 'week') timeFilter = `log_time >= NOW() - INTERVAL '7 DAYS'`;
        else if (range === 'month') timeFilter = `log_time >= NOW() - INTERVAL '30 DAYS'`;
        else if (start && end) {
            // Ensure end date includes the full day up to 23:59:59
            timeFilter = `log_time >= $1::timestamp AND log_time <= $2::timestamp + INTERVAL '1 DAY' - INTERVAL '1 SECOND'`;
        }

        const query = `
            SELECT 
                t.log_time, t.avg_rx_bps, t.avg_tx_bps, t.max_rx_bps, t.max_tx_bps,
                c.provider_name, c.interface_name
            FROM isp_traffic_logs t
            JOIN isp_connections c ON t.isp_connection_id = c.id
            WHERE ${start && end ? timeFilter : timeFilter}
            ORDER BY t.log_time ASC
        `;
        
        const queryParams = (start && end) ? [start, end] : [];
        const result = await pool.query(query, queryParams);
        
        // Group the data by ISP so the frontend can easily draw separate charts
        const groupedData = {};
        result.rows.forEach(row => {
            if (!groupedData[row.provider_name]) groupedData[row.provider_name] = [];
            groupedData[row.provider_name].push({
                time: new Date(row.log_time).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
                // Convert Bits to Megabits (Mbps) for the graph
                Download: parseFloat((row.avg_rx_bps / 1000000).toFixed(2)),
                Upload: parseFloat((row.avg_tx_bps / 1000000).toFixed(2)),
                Peak_DL: parseFloat((row.max_rx_bps / 1000000).toFixed(2)),
                Peak_UL: parseFloat((row.max_tx_bps / 1000000).toFixed(2)),
            });
        });

        res.status(200).json(groupedData);
    } catch (err) {
        console.error('ISP History Error:', err);
        res.status(500).json({ error: 'Failed to fetch traffic history.' });
    }
});

// 2. THROW (SAVE) TO DATABASE
// POST -> https://www.rps-mgmtools.online:16908/api/mikrotik/isp-connections
router.post('/isp-connections', verifyTechOnly, async (req, res) => {
    try {
        const { mikrotik_id, interface_name, provider_name, connection_type } = req.body;
        
        await pool.query(
            `INSERT INTO isp_connections (mikrotik_id, interface_name, provider_name, connection_type) 
             VALUES ($1, $2, $3, $4)`,
            [mikrotik_id, interface_name, provider_name, connection_type]
        );
        
        res.status(201).json({ message: 'ISP Uplink secured and recorded.' });
    } catch (err) {
        console.error('Record ISP Error:', err);
        // Catch unique constraint errors if you accidentally try to map the same ether port twice
        res.status(500).json({ error: 'Failed to record ISP connection.' });
    }
});




// ROUTE: Get lightweight list of clients for the dropdown search
// GET -> https://www.rps-mgmtools.online:16908/api/mikrotik/client-list
router.get('/client-list', verifyTechOrAdmin, async (req, res) => {
    try {
        const query = `
            SELECT s.id AS sub_id, s.pppoe_username, c.first_name, c.last_name 
            FROM subscriptions s
            JOIN client_profiles c ON s.client_id = c.id
            WHERE s.status = 'active'
            ORDER BY c.first_name ASC
        `;
        const result = await pool.query(query);
        res.status(200).json(result.rows);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch client list.' });
    }
});

// ROUTE: Get Traffic History for ONE specific client
// GET -> https://www.rps-mgmtools.online:16908/api/mikrotik/client-history/:subId?range=day
router.get('/client-history/:subId', verifyTechOrAdmin, async (req, res) => {
    try {
        const { subId } = req.params;
        const { range } = req.query;
        
        let timeFilter = `log_time >= NOW() - INTERVAL '24 HOURS'`; 
        if (range === 'week') timeFilter = `log_time >= NOW() - INTERVAL '7 DAYS'`;
        else if (range === 'month') timeFilter = `log_time >= NOW() - INTERVAL '30 DAYS'`;

        const query = `
            SELECT log_time, avg_rx_bps, avg_tx_bps, max_rx_bps, max_tx_bps
            FROM client_traffic_logs
            WHERE subscription_id = $1 AND ${timeFilter}
            ORDER BY log_time ASC
        `;
        
        const result = await pool.query(query, [subId]);
        
        const formattedData = result.rows.map(row => ({
            time: new Date(row.log_time).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
            Download: parseFloat((row.avg_rx_bps / 1000000).toFixed(2)),
            Upload: parseFloat((row.avg_tx_bps / 1000000).toFixed(2)),
            Peak_DL: parseFloat((row.max_rx_bps / 1000000).toFixed(2)),
            Peak_UL: parseFloat((row.max_tx_bps / 1000000).toFixed(2)),
        }));

        res.status(200).json(formattedData);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch client history.' });
    }
});



module.exports = router;