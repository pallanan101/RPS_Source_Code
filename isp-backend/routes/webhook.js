const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { broadcastClientDisconnected, broadcastClientConnected, broadcastRouterEvent } = require('../socket');
const { sendPushNotification } = require('../services/pushService');

// Endpoint: POST /api/webhook/ppp-event
// MikroTik will send JSON data here when a user connects/disconnects
router.post('/ppp-event', async (req, res) => {
    const { event, user, address, caller_id, interface_name } = req.body;
    
    console.log(`📡 MikroTik Event: User ${user} has ${event} [${address || 'N/A'}]`);

    try {
        // 1. Log the event to our new database table
        await pool.query(
            `INSERT INTO connection_logs (pppoe_username, event_type, ip_address, mac_address, interface_name)
             VALUES ($1, $2, $3, $4, $5)`,
            [user, event, address, caller_id, interface_name]
        );

        // 2. Broadcast specific events for connection/disconnection
        if (event === 'disconnected') {
            broadcastClientDisconnected({
                name: user,
                pppoe_username: user,
                ip: address || 'N/A'
            });
            // Send Push Notification to Admins and Techs
            sendPushNotification(['admin', 'tech'], '⚠️ Router Offline', `${user} just lost connection.`);
        } else if (event === 'connected') {
            broadcastClientConnected({
                name: user,
                pppoe_username: user,
                ip: address || 'N/A'
            });
            // Send Push Notification
            sendPushNotification(['admin', 'tech'], '🟢 Router Restored', `${user} is back online.`);
        }

        // 3. Broadcast universal event for the new real-time UI
        if (typeof broadcastRouterEvent === 'function') {
            broadcastRouterEvent({ event, user, address, caller_id });
        }

    } catch (err) {
        console.error('Webhook DB Logging Error:', err);
    }

    // Always reply 200 OK so MikroTik doesn't complain
    res.status(200).send({ status: 'ok' });
});

module.exports = router;
