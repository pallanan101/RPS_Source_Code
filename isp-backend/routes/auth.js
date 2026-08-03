const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken'); // 👈 ADD THIS: The JWT tool
const pool = require('../config/db');
const router = express.Router();

// Simple middleware to verify any logged-in user
const verifyToken = (req, res, next) => {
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

// ==========================================
// ROUTE 1: REGISTER A NEW USER (You already have this)
// ==========================================
router.post('/register', async (req, res) => {
    try {
        const { username, password, role } = req.body;
        const userExists = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
        if (userExists.rows.length > 0) {
            return res.status(400).json({ error: 'Username already taken' });
        }
        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(password, salt);
        const newUser = await pool.query(
            'INSERT INTO users (username, password_hash, role) VALUES ($1, $2, $3) RETURNING id, username, role',
            [username, password_hash, role]
        );
        res.status(201).json({ message: 'User created successfully!', user: newUser.rows[0] });
    } catch (err) {
        console.error('Registration Error:', err.message);
        res.status(500).json({ error: 'Server error while creating user' });
    }
});

// ==========================================
// ROUTE 2: LOGIN & GET JWT VIP PASS (New Code!)
// POST to -> http://localhost:5000/api/auth/login
// ==========================================
router.post('/login', async (req, res) => {
    try {
        const { username, password, stayLoggedIn } = req.body;

        // 1. Check if the user exists in the database
        const userResult = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
        if (userResult.rows.length === 0) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        const user = userResult.rows[0];

        // 2. Compare the typed password with the hashed password in the database
        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        // 3. Fetch Personal Details based on Role
        let displayName = user.username; // Default fallback

        if (user.role === 'client') {
            const profile = await pool.query('SELECT first_name FROM client_profiles WHERE user_id = $1', [user.id]);
            if (profile.rows.length > 0) displayName = profile.rows[0].first_name;
        } else if (user.role === 'lineman'||user.role === 'repairman'||user.role === 'installer' || user.role === 'staff') {
            // Technicians are in the field_staff table
            const profile = await pool.query('SELECT first_name FROM field_staff WHERE user_id = $1', [user.id]);
            if (profile.rows.length > 0) displayName = profile.rows[0].first_name;
        } else if (user.role === 'admin'||user.role === 'tech') {
            // Admins are in the new admin_profiles table
            const profile = await pool.query('SELECT first_name FROM admin_profiles WHERE user_id = $1', [user.id]);
            if (profile.rows.length > 0) displayName = profile.rows[0].first_name;
        }

        // 4. Build the payload (The data hidden inside the JWT)
        const payload = {
            user: {
                id: user.id,
                username: user.username,
                name: displayName, // Frontend will prioritize this over username
                role: user.role
            }
        };

        // Determine expiration based on user choice
        const tokenOptions = stayLoggedIn ? {} : { expiresIn: '10h' };

        // 5. Sign and generate the actual token using your secret key from .env
        jwt.sign(
            payload,
            process.env.JWT_SECRET,
            tokenOptions, // This token expires after 10 hours of working unless stayed logged in
            (err, token) => {
                if (err) throw err;
                // Send the token back to the user!
                res.json({ token, role: user.role }); 
            }
        );

    } catch (err) {
        console.error('Login Error:', err.message);
        res.status(500).json({ error: 'Server error during login' });
    }
});

// ==========================================
// ROUTE 3: SAVE EXPO PUSH TOKEN
// POST to -> https://www.rps-mgmtools.online:16908/api/auth/save-push-token
// ==========================================
router.post('/save-push-token', verifyToken, async (req, res) => {
    try {
        const { push_token } = req.body;
        await pool.query('UPDATE users SET expo_push_token = $1 WHERE id = $2', [push_token, req.user.id]);
        res.status(200).json({ message: 'Push token saved successfully!' });
    } catch (err) {
        console.error('Save Push Token Error:', err.message);
        res.status(500).json({ error: 'Failed to save push token' });
    }
});

module.exports = router;