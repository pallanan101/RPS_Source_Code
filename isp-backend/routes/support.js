const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const jwt = require('jsonwebtoken');
const { getIO } = require('../socket');
const { sendPushNotification } = require('../services/pushService');

// Middleware to allow ANY logged-in user (Client, Admin, Tech, Staff)
const verifyAnyUser = (req, res, next) => {
    const token = req.header('Authorization')?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'Access denied' });
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = decoded.user || decoded;
        next();
    } catch (err) {
        res.status(400).json({ error: 'Invalid token' });
    }
};

// ROUTE 1: Get all messages for a specific client's support room
router.get('/:clientId/messages', verifyAnyUser, async (req, res) => {
    try {
        const { clientId } = req.params;
        
        // Security check: Clients can ONLY fetch their own room
        if (req.user.role === 'client' && parseInt(req.user.id) !== parseInt(clientId)) {
            return res.status(403).json({ error: 'Unauthorized to view this room.' });
        }

        const result = await pool.query(
            `SELECT m.*, u.username as sender_name, u.role as sender_role 
             FROM client_support_messages m
             JOIN users u ON m.sender_id = u.id
             WHERE m.client_id = $1 
             ORDER BY m.created_at ASC`,
            [clientId]
        );
        res.status(200).json(result.rows);
    } catch (err) {
        console.error('Fetch Support Messages Error:', err);
        res.status(500).json({ error: 'Failed to fetch messages.' });
    }
});

// ROUTE 2: Send a message to a client's support room
router.post('/:clientId/send', verifyAnyUser, async (req, res) => {
    try {
        const { clientId } = req.params;
        const { message } = req.body;
        const senderId = req.user.id;

        // Security check
        if (req.user.role === 'client' && parseInt(req.user.id) !== parseInt(clientId)) {
            return res.status(403).json({ error: 'Unauthorized to send messages to this room.' });
        }

        const result = await pool.query(
            `INSERT INTO client_support_messages (client_id, sender_id, message) 
             VALUES ($1, $2, $3) RETURNING *`,
            [clientId, senderId, message]
        );

        const newMessage = result.rows[0];
        newMessage.sender_name = req.user.name || req.user.username;
        newMessage.sender_role = req.user.role;

        // Broadcast to the specific room using Socket.io (e.g., 'support-message-5')
        const io = getIO();
        io.emit(`support-message-${clientId}`, newMessage);
        io.emit('admin-support-message', newMessage); // Broadcast to update active chat list

        // PUSH NOTIFICATION LOGIC
        if (req.user.role === 'client') {
            // Client is sending: Notify Admins & Techs
            sendPushNotification(['admin', 'tech'], `🎧 Support Ticket from ${newMessage.sender_name}`, message, null, senderId);
        } else {
            // Admin/Tech is replying: Notify the specific Client
            const roleDisplay = (req.user.role || 'STAFF').toUpperCase();
            sendPushNotification(null, '🎧 RPS Support', `[${roleDisplay}] ${newMessage.sender_name}: ${message}`, clientId, senderId);
        }

        res.status(201).json(newMessage);
    } catch (err) {
        console.error('Send Support Message Error:', err);
        res.status(500).json({ error: 'Failed to send message.' });
    }
});

// ROUTE 3: Mark a client's room as read
router.put('/:clientId/mark-read', verifyAnyUser, async (req, res) => {
    try {
        const { clientId } = req.params;
        await pool.query(
            `UPDATE client_support_messages 
             SET is_read = true 
             WHERE client_id = $1 AND sender_id != $2 AND is_read = false`,
            [clientId, req.user.id]
        );
        res.status(200).json({ success: true });
    } catch (err) {
        console.error('Mark Read Error:', err);
        res.status(500).json({ error: 'Failed to mark messages as read.' });
    }
});

// ROUTE 4: Get all active support chats (latest message per client)
router.get('/active-chats', verifyAnyUser, async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT t.*, c.first_name, c.last_name, s.pppoe_username FROM (
                SELECT DISTINCT ON (client_id) 
                    client_id, 
                    message as latest_message, 
                    created_at as latest_time,
                    sender_id,
                    is_read
                FROM client_support_messages
                ORDER BY client_id, created_at DESC
            ) t 
            JOIN client_profiles c ON t.client_id = c.user_id
            LEFT JOIN subscriptions s ON c.id = s.client_id
            ORDER BY t.latest_time DESC
        `);
        res.status(200).json(result.rows);
    } catch (err) {
        console.error('Fetch Active Chats Error:', err);
        res.status(500).json({ error: 'Failed to fetch active chats.' });
    }
});

module.exports = router;