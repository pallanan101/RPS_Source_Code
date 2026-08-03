const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const verifyTechOrAdmin = require('../middleware/authGuard');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

// Middleware for ANY staff member
const verifyTeam = (req, res, next) => {
    const token = req.header('Authorization')?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'Access denied' });
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = decoded.user || decoded;
        if (req.user.role === 'client') return res.status(403).json({ error: 'Clients not allowed.' });
        next();
    } catch (err) { res.status(400).json({ error: 'Invalid token' }); }
};

// ROUTE: Get logged-in Staff Member's own profile and commissions
router.get('/me/dashboard', verifyTeam, async (req, res) => {
    try {
        const profileRes = await pool.query(`
            SELECT f.*, u.username, u.status 
            FROM field_staff f
            JOIN users u ON f.user_id = u.id
            WHERE f.user_id = $1
        `, [req.user.id]);
        
        if (profileRes.rows.length === 0) return res.status(404).json({ error: 'Staff profile not found' });
        
        const staff = profileRes.rows[0];
        
        const commRes = await pool.query(`
            SELECT ic.*, i.install_date, i.total_fee, c.first_name, c.last_name, c.address 
            FROM installation_commissions ic
            JOIN installations i ON ic.installation_id = i.id
            JOIN client_profiles c ON i.client_id = c.id
            WHERE ic.staff_id = $1
            ORDER BY i.install_date DESC
        `, [staff.id]);

        const unpaid = commRes.rows.filter(c => !c.is_paid).reduce((sum, c) => sum + parseFloat(c.commission_amount), 0);
        staff.unpaid_commissions = unpaid;

        res.json({ profile: staff, commissions: commRes.rows });
    } catch (err) {
        res.status(500).json({ error: 'Failed to load staff dashboard.' });
    }
});

// ROUTE: Update Staff Member's Own Profile
router.put('/me/profile', verifyTeam, async (req, res) => {
    try {
        const {
            first_name, last_name, phone, email, address, date_of_birth, portal_password, username
        } = req.body;

        // Staff can only update their own profile (based on req.user.id from JWT)
        const userId = req.user.id;

        // Update Field Staff Table (Notice: 'staff_type' is intentionally omitted here for security)
        const updateStaffQuery = `
            UPDATE field_staff
            SET first_name = $1, last_name = $2, phone = $3, email = $4, address = $5, date_of_birth = $6
            WHERE user_id = $7
            RETURNING *
        `;
        const staffValues = [
            first_name, last_name, phone, email || null, address || null, date_of_birth || null, userId
        ];
        const result = await pool.query(updateStaffQuery, staffValues);
        if (result.rows.length === 0) return res.status(404).json({ error: "Staff profile not found." });
        
        // If a new password or username was provided, update the users table
        if (portal_password && portal_password.trim() !== '') {
            const salt = await bcrypt.genSalt(10);
            const hashedPassword = await bcrypt.hash(portal_password, salt);
            await pool.query('UPDATE users SET username = $1, password_hash = $2 WHERE id = $3', [username, hashedPassword, userId]);
        } else if (username) { // Allow username update without password change
            await pool.query('UPDATE users SET username = $1 WHERE id = $2', [username, userId]);
        }
        res.json({ message: "Profile updated successfully.", profile: result.rows[0] });
    } catch (err) {
        console.error('Update Staff Profile Error:', err);
        if (err.code === '23505') return res.status(400).json({ error: 'That username is already taken.' });
        res.status(500).json({ error: "Failed to update staff profile." });
    }
});
// 1. GET ALL STAFF
router.get('/', verifyTechOrAdmin, async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT f.id, f.user_id, f.first_name, f.last_name, f.phone, f.staff_type, u.status, u.username,
            COALESCE(SUM(ic.commission_amount) FILTER (WHERE ic.is_paid = false), 0) AS unpaid_commissions
            FROM field_staff f
            JOIN users u ON f.user_id = u.id
            LEFT JOIN installation_commissions ic ON f.id = ic.staff_id
            GROUP BY f.id, u.status, u.username
            ORDER BY f.first_name ASC
        `);
        res.status(200).json(result.rows);
    } catch (err) {
        console.error('Fetch Staff Error:', err);
        res.status(500).json({ error: 'Failed to fetch staff list.' });
    }
});

// 2. ONBOARD NEW STAFF
router.post('/onboard', verifyTechOrAdmin, async (req, res) => {
    const dbClient = await pool.connect();
    try {
        await dbClient.query('BEGIN');
        const { username, password, first_name, last_name, phone, staff_type, date_of_birth } = req.body;

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        const userRes = await dbClient.query(
            `INSERT INTO users (username, password_hash, role, status) 
             VALUES ($1, $2, $3, 'active') RETURNING id`,
            [username, hashedPassword, staff_type.toLowerCase()] 
        );
        const newUserId = userRes.rows[0].id;

        await dbClient.query(
            `INSERT INTO field_staff (user_id, first_name, last_name, phone, staff_type, date_of_birth) 
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [newUserId, first_name, last_name, phone, staff_type, date_of_birth || null]
        );

        await dbClient.query('COMMIT');
        res.status(201).json({ message: 'Staff member onboarded successfully!' });
    } catch (err) {
        await dbClient.query('ROLLBACK');
        console.error('Onboard Staff Error:', err);
        res.status(500).json({ error: 'Failed to onboard staff.' });
    } finally {
        dbClient.release();
    }
});

// 3. EDIT STAFF INFO & CREDENTIALS
router.put('/:id', verifyTechOrAdmin, async (req, res) => {
    const dbClient = await pool.connect();
    try {
        await dbClient.query('BEGIN');
        const { id } = req.params;
        const { user_id, first_name, last_name, phone, staff_type, username, password, date_of_birth } = req.body;

        // Update Field Staff Table
        await dbClient.query(
            `UPDATE field_staff SET first_name = $1, last_name = $2, phone = $3, staff_type = $4, date_of_birth = $5 WHERE id = $6`,
            [first_name, last_name, phone, staff_type, date_of_birth || null, id]
        );

        // Update Users Table (Credentials)
       if (password && password.trim() !== '') {
            const salt = await bcrypt.genSalt(10);
            const hashedPassword = await bcrypt.hash(password, salt);
            await dbClient.query(
                `UPDATE users SET username = $1, password_hash = $2 WHERE id = $3`,
                [username, hashedPassword, user_id]
            );
        } else {
            await dbClient.query(`UPDATE users SET username = $1 WHERE id = $2`, [username, user_id]);
        }

        await dbClient.query('COMMIT');
        res.status(200).json({ message: 'Staff profile updated successfully' });
    } catch (err) {
        await dbClient.query('ROLLBACK');
        console.error('Edit Staff Error:', err);
        if (err.code === '23505') return res.status(400).json({ error: 'That username is already taken.' });
        res.status(500).json({ error: 'Failed to update staff member.' });
    } finally {
        dbClient.release();
    }
});

// 4. KICK / SUSPEND STAFF
router.put('/:userId/status', verifyTechOrAdmin, async (req, res) => {
    try {
        const { userId } = req.params;
        const { status } = req.body;

        await pool.query(`UPDATE users SET status = $1 WHERE id = $2`, [status, userId]);
        res.status(200).json({ message: `Staff account is now ${status}` });
    } catch (err) {
        console.error('Status Update Error:', err);
        res.status(500).json({ error: 'Failed to change staff status.' });
    }
});

// 5. PROCESS PAYOUT (Mark all unpaid commissions as paid)
// PUT -> https://www.rps-mgmtools.online:16908/api/staff/:id/payout
router.put('/:id/payout', verifyTechOrAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        
        // Update all unpaid commissions for this specific staff member to 'paid'
        const result = await pool.query(
            `UPDATE installation_commissions 
             SET is_paid = true 
             WHERE staff_id = $1 AND is_paid = false 
             RETURNING id`,
            [id]
        );

        res.status(200).json({ 
            message: `Payout successful. Settled ${result.rowCount} installations.` 
        });
    } catch (err) {
        console.error('Payout Error:', err);
        res.status(500).json({ error: 'Failed to process payout.' });
    }
});

module.exports = router;