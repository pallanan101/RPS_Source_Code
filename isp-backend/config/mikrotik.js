const { RouterOSAPI } = require('node-routeros');
const pool = require('./db');

let activeConnection = null;

async function getMikrotik() {
    // If we already have a live connection, reuse it! No new login logs.
    if (activeConnection && activeConnection.connected) {
        return activeConnection;
    }

    try {
        const mkQuery = await pool.query('SELECT * FROM mikrotik_configs WHERE id = 1');
        const config = mkQuery.rows[0];

        activeConnection = new RouterOSAPI({
            host: config.ip_address,
            user: config.api_user,
            password: config.api_password,
            keepalive: true // Keeps the tunnel alive permanently
        });

        await activeConnection.connect();
        console.log('🔗 Persistent MikroTik connection established.');

        // If the router reboots, clear the tunnel so it auto-reconnects next time
        activeConnection.on('error', (err) => {
            console.error('MikroTik Connection Dropped:', err.message);
            if (activeConnection) activeConnection.close();
            activeConnection = null;
        });

        return activeConnection;
    } catch (err) {
        console.error('Failed to connect to MikroTik:', err.message);
        throw err;
    }
}

module.exports = getMikrotik;