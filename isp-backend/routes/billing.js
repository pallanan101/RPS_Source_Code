const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const getMikrotik = require('../config/mikrotik');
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

// ROUTE 1: Get All Invoices (Joined with Client and Plan info)
router.get('/invoices', verifyTechOrAdmin, async (req, res) => {
    try {
        const query = `
            SELECT 
                i.id AS invoice_id, i.amount_due, i.due_date, i.status AS invoice_status,
                c.first_name, c.last_name, c.phone,
                s.id AS sub_id, s.pppoe_username, s.status AS sub_status,
                p.name AS plan_name,
                (SELECT date_paid FROM payments pay WHERE pay.invoice_id = i.id ORDER BY date_paid DESC LIMIT 1) AS date_paid
            FROM invoices i
            JOIN client_profiles c ON i.client_id = c.id
            JOIN subscriptions s ON i.subscription_id = s.id
            JOIN plans p ON s.plan_id = p.id
            ORDER BY i.due_date DESC, i.id DESC
        `;
        const invoices = await pool.query(query);
        res.status(200).json(invoices.rows);
    } catch (err) {
        console.error('Fetch Invoices Error:', err);
        res.status(500).json({ error: 'Failed to fetch invoices.' });
    }
});

// ROUTE 2: Auto-Generate Monthly Invoices (Manual Sync)
// This safely loops through all active subs and creates missing bills for the current month
// REPLACE your current router.post('/generate' with this:
router.post('/generate', verifyTechOrAdmin, async (req, res) => {
    try {
        const subsQuery = await pool.query(`
            SELECT s.id, s.client_id, s.due_day, p.price, s.start_date,
                   EXTRACT(YEAR FROM s.start_date) AS start_year,
                   EXTRACT(MONTH FROM s.start_date) AS start_month
            FROM subscriptions s
            JOIN plans p ON s.plan_id = p.id
            WHERE s.status = 'active'
        `);
        
        const now = new Date();
        const currentYear = now.getFullYear();
        const currentMonth = now.getMonth(); 
        let generatedCount = 0;

        const dbClient = await pool.connect();
        try {
            await dbClient.query('BEGIN');
            
            for (const sub of subsQuery.rows) {
                // 🛡️ User Request: Skip accounts with price <= 1 peso (testing or special accounts)
                if (parseFloat(sub.price) <= 1) continue;

                let loopYear, loopMonth;

                if (sub.start_date) {
                    // Let Postgres handle the exact dates to completely eliminate JavaScript timezone shifts
                    loopYear = parseInt(sub.start_year);
                    // JS months are 0-11, Postgres is 1-12. By setting loopMonth directly to start_month, 
                    // we perfectly skip the installation month while converting to JS 0-indexing!
                    loopMonth = parseInt(sub.start_month); 
                    if (loopMonth > 11) {
                        loopMonth = 0;
                        loopYear++;
                    }
                } else {
                    // Legacy fallback
                    loopYear = currentYear;
                    loopMonth = currentMonth;
                }

                // 🚀 THE CATCH-UP ENGINE:
                // If they started 3 months ago, this loop will walk forward month by month 
                // and automatically generate all the missing bills!
                while (loopYear < currentYear || (loopYear === currentYear && loopMonth <= currentMonth)) {
                    const lastDayOfMonth = new Date(loopYear, loopMonth + 1, 0).getDate();
                    let safeDueDay = sub.due_day > lastDayOfMonth ? lastDayOfMonth : sub.due_day;
                    const dueDateString = `${loopYear}-${String(loopMonth + 1).padStart(2, '0')}-${String(safeDueDay).padStart(2, '0')}`;

                    // Check if already billed for this exact month/year to prevent duplicates
                    const check = await dbClient.query(`
                        SELECT id FROM invoices 
                        WHERE subscription_id = $1 
                        AND EXTRACT(MONTH FROM due_date) = $2
                        AND EXTRACT(YEAR FROM due_date) = $3
                    `, [sub.id, loopMonth + 1, loopYear]);

                    if (check.rows.length === 0) {
                        await dbClient.query(
                            `INSERT INTO invoices (client_id, subscription_id, amount_due, due_date, status)
                             VALUES ($1, $2, $3, $4, 'unpaid')`,
                            [sub.client_id, sub.id, sub.price, dueDateString]
                        );
                        generatedCount++;
                    }

                    // Step forward one month
                    loopMonth++;
                    if (loopMonth > 11) {
                        loopMonth = 0;
                        loopYear++;
                    }
                }
            }
            await dbClient.query('COMMIT');
        } catch (err) {
            await dbClient.query('ROLLBACK');
            throw err;
        } finally {
            dbClient.release();
        }
        res.status(201).json({ message: `Successfully synced! Generated ${generatedCount} missing invoices for this month.` });
    } catch (err) {
        console.error('Generate Invoices Error:', err);
        res.status(500).json({ error: 'Failed to generate invoices.' });
    }
});

// ROUTE 3: Process Payment & Auto-Restore Connection
router.post('/pay/:invoiceId', verifyTechOrAdmin, async (req, res) => {
    const dbClient = await pool.connect();
    try {
        await dbClient.query('BEGIN');
        const { invoiceId } = req.params;
        const { payment_method, reference_number, amount_paid, should_restore } = req.body;

        // 1. Mark Invoice as Paid
        const invRes = await dbClient.query(
            `UPDATE invoices SET status = 'paid' WHERE id = $1 RETURNING subscription_id`,
            [invoiceId]
        );
        if (invRes.rows.length === 0) throw new Error('Invoice not found.');
        const subId = invRes.rows[0].subscription_id;

        // 2. Record the Payment in the payments table
        await dbClient.query(
            `INSERT INTO payments (invoice_id, amount_paid, payment_method, reference_number) 
             VALUES ($1, $2, $3, $4)`,
            [invoiceId, amount_paid, payment_method, reference_number || null]
        );

        // 3. Check if we need to auto-restore their internet
        const subRes = await dbClient.query(
            `SELECT s.status, s.pppoe_username, p.mikrotik_profile 
             FROM subscriptions s
             JOIN plans p ON s.plan_id = p.id
             WHERE s.id = $1`, [subId]
        );
        const sub = subRes.rows[0];

        // Auto-restore only if requested (default to true if undefined for backward compatibility)
        if (sub.status === 'Terminated' && should_restore !== false) {
            // Restore DB status
            await dbClient.query(`UPDATE subscriptions SET status = 'active' WHERE id = $1`, [subId]);

            // Restore MikroTik profile
            const conn = await getMikrotik();

            // 🛡️ FIX: Fetch all secrets safely to prevent RouterOS v7 !empty crashes
            const allSecrets = await safeMikrotikPrint(conn, '/ppp/secret/print');
            const targetSecret = allSecrets.find(s => s.name === sub.pppoe_username);
            if (targetSecret) {
                const secretId = targetSecret['.id'];
                await conn.write('/ppp/secret/set', [
                    `=numbers=${secretId}`,
                    `=profile=${sub.mikrotik_profile}` // Back to normal speed!
                ]);
            }
            
            // Kick them so they reconnect immediately with internet access
            // 🛡️ FIX: Fetch all active sessions safely, then filter in JavaScript to prevent API crashes.
            const allActiveSessions = await safeMikrotikPrint(conn, '/ppp/active/print');
            const sessionToKick = allActiveSessions.find(s => s.name === sub.pppoe_username);
            if (sessionToKick) {
                await conn.write('/ppp/active/remove', [`=numbers=${sessionToKick['.id']}`]);
            }
        }

        await dbClient.query('COMMIT');
        res.status(200).json({ message: 'Payment processed successfully!' });
    } catch (err) {
        await dbClient.query('ROLLBACK');
        console.error('Payment Error:', err);
        res.status(500).json({ error: 'Failed to process payment.' });
    } finally {
        dbClient.release();
    }
});

// ROUTE 4: Bulk Process Payments (Atomic Transaction)
router.post('/pay-bulk', verifyTechOrAdmin, async (req, res) => {
    const dbClient = await pool.connect();
    try {
        await dbClient.query('BEGIN');
        const { invoice_ids, payment_method, reference_number, should_restore } = req.body;

        if (!invoice_ids || !Array.isArray(invoice_ids) || invoice_ids.length === 0) {
            throw new Error('No invoices selected.');
        }

        // We use a Set to track distinct subscriptions involved in this bulk payment
        // to avoid redundant checks on the router.
        const distinctSubIds = new Set();

        for (const invoiceId of invoice_ids) {
            // 1. Mark as Paid
            const invRes = await dbClient.query(
                `UPDATE invoices SET status = 'paid' WHERE id = $1 AND status = 'unpaid' RETURNING subscription_id, amount_due`,
                [invoiceId]
            );
            
            if (invRes.rows.length === 0) continue; // Skip if already paid or invalid
            
            const { subscription_id, amount_due } = invRes.rows[0];
            distinctSubIds.add(subscription_id);

            // 2. Record Payment
            await dbClient.query(
                `INSERT INTO payments (invoice_id, amount_paid, payment_method, reference_number) 
                 VALUES ($1, $2, $3, $4)`,
                [invoiceId, amount_due, payment_method, reference_number || null]
            );
        }

        // 3. Auto-Restore Logic
        if (should_restore !== false) {
            const conn = await getMikrotik();
            
            for (const subId of distinctSubIds) {
                const subRes = await dbClient.query(
                    `SELECT s.status, s.pppoe_username, p.mikrotik_profile 
                     FROM subscriptions s
                     JOIN plans p ON s.plan_id = p.id
                     WHERE s.id = $1`, [subId]
                );
                if (subRes.rows.length === 0) continue;
                const sub = subRes.rows[0];

                if (sub.status === 'Terminated') {
                    await dbClient.query(`UPDATE subscriptions SET status = 'active' WHERE id = $1`, [subId]);

                    // Restore Profile & Kick
                    const allSecrets = await safeMikrotikPrint(conn, '/ppp/secret/print');
                    const targetSecret = allSecrets.find(s => s.name === sub.pppoe_username);
                    if (targetSecret) {
                        await conn.write('/ppp/secret/set', [`=numbers=${targetSecret['.id']}`, `=profile=${sub.mikrotik_profile}`]);
                        
                        const allActive = await safeMikrotikPrint(conn, '/ppp/active/print');
                        const activeSession = allActive.find(s => s.name === sub.pppoe_username);
                        if (activeSession) await conn.write('/ppp/active/remove', [`=numbers=${activeSession['.id']}`]);
                    }
                }
            }
        }

        await dbClient.query('COMMIT');
        res.status(200).json({ message: `Successfully processed ${invoice_ids.length} payments.` });
    } catch (err) {
        await dbClient.query('ROLLBACK');
        console.error('Bulk Payment Error:', err);
        res.status(500).json({ error: 'Failed to process payments.' });
    } finally {
        dbClient.release();
    }
});

// ROUTE 5: Void a Paid Invoice
router.put('/void/:invoiceId', verifyTechOrAdmin, async (req, res) => {
    const dbClient = await pool.connect();
    try {
        await dbClient.query('BEGIN');
        const { invoiceId } = req.params;

        // 1. Delete the payment record
        await dbClient.query(`DELETE FROM payments WHERE invoice_id = $1`, [invoiceId]);

        // 2. Set invoice back to unpaid
        const invRes = await dbClient.query(
            `UPDATE invoices SET status = 'unpaid' WHERE id = $1 RETURNING id`,
            [invoiceId]
        );

        if (invRes.rows.length === 0) throw new Error('Invoice not found.');

        await dbClient.query('COMMIT');
        res.status(200).json({ message: 'Invoice payment voided successfully.' });
    } catch (err) {
        await dbClient.query('ROLLBACK');
        console.error('Void Payment Error:', err);
        res.status(500).json({ error: 'Failed to void payment.' });
    } finally {
        dbClient.release();
    }
});

// ROUTE 6: Get Monthly Billing Report
router.get('/monthly-report', verifyTechOrAdmin, async (req, res) => {
    try {
        const { year, month } = req.query;
        if (!year || !month) return res.status(400).json({ error: 'Year and month are required.' });

        const query = `
            SELECT 
                i.id AS invoice_id, 
                COALESCE(i.amount_due, p.price) AS amount_due, 
                i.due_date, 
                s.due_day,
                COALESCE(i.status, 'unbilled') AS invoice_status,
                c.first_name, c.last_name, c.address,
                s.pppoe_username, s.start_date,
                p.name AS plan_name,
                pay.amount_paid, pay.payment_method, pay.reference_number, pay.date_paid,
                staff.first_name AS collector_first, staff.last_name AS collector_last
            FROM subscriptions s
            JOIN client_profiles c ON s.client_id = c.id
            JOIN plans p ON s.plan_id = p.id
            LEFT JOIN invoices i ON i.subscription_id = s.id 
                AND EXTRACT(YEAR FROM i.due_date) = $1 
                AND EXTRACT(MONTH FROM i.due_date) = $2
            LEFT JOIN payments pay ON pay.invoice_id = i.id
            LEFT JOIN field_staff staff ON pay.collected_by_staff_id = staff.id
            ORDER BY s.due_day ASC, c.last_name ASC
        `;
        const report = await pool.query(query, [year, month]);
        res.status(200).json(report.rows);
    } catch (err) {
        console.error('Monthly Report Error:', err);
        res.status(500).json({ error: 'Failed to fetch monthly report.' });
    }
});

module.exports = router;