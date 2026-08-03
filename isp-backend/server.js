const fs = require('fs');
const https = require('https');
const express = require('express');
const cors = require('cors');
require('dotenv').config();

const app = express();

// 1. Middleware (Allows React to talk to this API safely)
app.use(cors());
app.use(express.json());
const { init: initSocket } = require('./socket');
const { startWatchdog } = require('./services/trafficWatchdog');
// 2. Import Your Routes
const authRoutes = require('./routes/auth');
app.use('/api/auth', authRoutes);


const chatRoutes = require('./routes/chat');
app.use('/api/chat', chatRoutes);
const networkRoutes = require('./routes/network');
app.use('/api/network', networkRoutes);
const billingRoutes = require('./routes/billing');
app.use('/api/billing', billingRoutes);
const mikrotikRoutes = require('./routes/mikrotik');
app.use('/api/mikrotik', mikrotikRoutes);

const staffRoutes = require('./routes/staff')
app.use('/api/staff', staffRoutes);

const clientRoutes = require('./routes/clients');
app.use('/api/clients', clientRoutes);
const webhookRoutes = require('./routes/webhook');
app.use('/api/webhook', webhookRoutes);
const supportRoutes = require('./routes/support');
app.use('/api/support', supportRoutes);

// =========================================================
// 🛑 TEMPORARY BACKDOOR FOR ADMIN/TECH CREATION
// Use Thunder Client to send a POST request to:
// https://www.rps-mgmtools.online:16908/api/setup-staff
// Body (JSON): { "username": "admin1", "password": "password123", "role": "admin", "first_name": "Super", "last_name": "Admin", "phone": "09123456789" }
// IMPORTANT: Comment this entire block out after you use it!
// =========================================================
const bcrypt = require('bcrypt');
const pool = require('./config/db');
app.post('/api/setup-staff', async (req, res) => {
    try {
        const { username, password, role, first_name, last_name, phone } = req.body;
        if (!['admin', 'tech'].includes(role)) return res.status(400).json({ error: "Role must be 'admin' or 'tech'" });
        
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);
        
        const userRes = await pool.query(
            `INSERT INTO users (username, password_hash, role, status) VALUES ($1, $2, $3, 'active') RETURNING id`,
            [username, hashedPassword, role]
        );
        
        const positionTitle = role === 'admin' ? 'Administrator' : 'System Technician';
        await pool.query(
            `INSERT INTO admin_profiles (user_id, first_name, last_name, phone, position) VALUES ($1, $2, $3, $4, $5)`,
            [userRes.rows[0].id, first_name, last_name, phone || null, positionTitle]
        );
        
        res.status(201).json({ message: `${role} account created successfully!`, username });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: err.message });
    }
});
// =========================================================

// 4. A simple test page just to see if it's alive in your browser
app.get('/', (req, res) => {
    res.json({ message: '🚀 ISP Management API is running!' });
});

// 5. Start the engine
// Start the background background service
startWatchdog();

// --- SECURE HTTPS SERVER (Exclusively Port 16908 for all Apps) ---
try {
    const httpsOptions = {
        key: fs.readFileSync('C:/ssl-certs/private.pem'),
        cert: fs.readFileSync('C:/ssl-certs/certificate.pem')
    };
    const httpsServer = https.createServer(httpsOptions, app);
    const PORT = process.env.PORT || 16908;
    httpsServer.listen(PORT, () => {
        console.log(`🚀 Secure HTTPS Server is running on port ${PORT}`);
    });

    // Initialize Socket.io directly on the secure HTTPS server
    initSocket(httpsServer);
} catch (err) {
    console.error(`❌ FATAL ERROR: SSL certificates not found in C:/ssl-certs/`);
    process.exit(1); // Force crash if certificates are missing, as we rely 100% on HTTPS now.
}