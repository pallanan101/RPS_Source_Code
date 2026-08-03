const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { getIO } = require('../socket'); // Import socket manager
const { sendPushNotification } = require('../services/pushService');

// Middleware for ANY staff member (Admin, Tech, Lineman, Repairman, etc)
const verifyTeam = (req, res, next) => {
    const token = req.header('Authorization')?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'Access denied' });
    try {
        const decoded = require('jsonwebtoken').verify(token, process.env.JWT_SECRET);
        req.user = decoded.user || decoded;
        if (req.user.role === 'client') return res.status(403).json({ error: 'Clients not allowed in Team Chat.' });
        next();
    } catch (err) { res.status(400).json({ error: 'Invalid token' }); }
};

// ROUTE: Get recent chat messages
router.get('/messages', verifyTeam, async (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 30;
        const offset = parseInt(req.query.offset) || 0;

        const result = await pool.query(
            `SELECT id, sender_id, sender_name, sender_role, message, created_at 
             FROM chat_messages 
             ORDER BY created_at DESC 
             LIMIT $1 OFFSET $2`,
            [limit, offset]
        );
        // Reverse the order so they appear correctly in the chat window (oldest first)
        res.json(result.rows.reverse());
    } catch (err) {
        console.error('Fetch Chat Error:', err);
        res.status(500).json({ error: 'Failed to fetch chat messages.' });
    }
});

// ROUTE: Send a new message
router.post('/send', verifyTeam, async (req, res) => {
    try {
        const { message } = req.body;
        // The verifyTechOrAdmin middleware populates req.user from the JWT
        // JWT payload contains: { id, username, name, role }
        const { id, name, role } = req.user; 

        const result = await pool.query(
            `INSERT INTO chat_messages (sender_id, sender_name, sender_role, message) 
             VALUES ($1, $2, $3, $4) 
             RETURNING id, sender_id, sender_name, sender_role, message, created_at`,
            [id, name || 'User', role, message] 
        );

        // Emit to all connected clients via WebSocket
        try {
            const io = getIO();
            io.emit('new-message', result.rows[0]);
        } catch (socketErr) {
            console.error('Socket emit failed:', socketErr.message);
        }

        // PUSH NOTIFICATION LOGIC: Notify all team members
        const roleDisplay = (role || 'STAFF').toUpperCase();
        sendPushNotification(
            ['admin', 'tech', 'lineman', 'repairman', 'installer', 'staff'], 
            '👷‍♂️ Team Chat', 
            `[${roleDisplay}] ${name || 'User'}: ${message}`,
            null,
            id // Exclude the sender
        );

        res.status(201).json(result.rows[0]);
    } catch (err) {
        console.error('Send Chat Error:', err);
        res.status(500).json({ error: 'Failed to send message.' });
    }
});

module.exports = router;
