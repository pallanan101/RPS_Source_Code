const cron = require('node-cron');
const pool = require('../config/db');
const { sendPushNotification } = require('../services/pushService');

// Runs at 1:00 AM on the 1st day of every month ('0 1 1 * *')
cron.schedule('0 1 1 * *', async () => {
    console.log('⏳ [CRON] Waking up: Generating monthly invoices for all active clients...');
    
    const dbClient = await pool.connect();
    try {
        await dbClient.query('BEGIN');

        // Grab all active clients along with their start_date
        const activeSubs = await dbClient.query(`
            SELECT s.id AS sub_id, s.client_id, p.price, s.due_day, s.start_date,
                   EXTRACT(YEAR FROM s.start_date) AS start_year,
                   EXTRACT(MONTH FROM s.start_date) AS start_month
            FROM subscriptions s
            JOIN plans p ON s.plan_id = p.id
            WHERE s.status = 'active'
        `);

        let generatedCount = 0;

        // Get current year and month (e.g., if it runs May 1st, year is 2026, month is 4 [May in JS])
        const now = new Date();
        const currentYear = now.getFullYear();
        const currentMonth = now.getMonth(); 

        for (const sub of activeSubs.rows) {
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
                // Legacy data without a start_date: default to the current month
                loopYear = currentYear;
                loopMonth = currentMonth;
            }

            // 🚀 THE CATCH-UP ENGINE:
            // If they started 3 months ago, this loop will walk forward month by month 
            // and automatically generate all the missing bills!
            while (loopYear < currentYear || (loopYear === currentYear && loopMonth <= currentMonth)) {
                
                // 1. SMART DATE CLAMPING: Handle months without a 31st/30th
                const lastDayOfMonth = new Date(loopYear, loopMonth + 1, 0).getDate();
                
                let safeDueDay = sub.due_day;
                if (safeDueDay > lastDayOfMonth) {
                    safeDueDay = lastDayOfMonth;
                }

                // Format it perfectly for PostgreSQL (YYYY-MM-DD)
                const dueDateString = `${loopYear}-${String(loopMonth + 1).padStart(2, '0')}-${String(safeDueDay).padStart(2, '0')}`;

                // 2. SAFETY CHECK: Did we already bill them for this exact month?
                const check = await dbClient.query(`
                    SELECT id FROM invoices 
                    WHERE subscription_id = $1 
                    AND EXTRACT(MONTH FROM due_date) = $2
                    AND EXTRACT(YEAR FROM due_date) = $3
                `, [sub.sub_id, loopMonth + 1, loopYear]);

                // 3. GENERATE THE INVOICE
                if (check.rows.length === 0) {
                    await dbClient.query(`
                        INSERT INTO invoices (client_id, subscription_id, amount_due, due_date, status)
                        VALUES ($1, $2, $3, $4, 'unpaid')
                    `, [sub.client_id, sub.sub_id, sub.price, dueDateString]);
                    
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
        console.log(`✅ [CRON] Monthly Billing complete. Generated ${generatedCount} missing/upcoming invoices.`);

    } catch (err) {
        await dbClient.query('ROLLBACK');
        console.error('❌ [CRON] Billing Engine Error:', err);
    } finally {
        dbClient.release();
    }
});

// Runs at 8:00 AM every day ('0 8 * * *') to send Due Date Push Notifications
cron.schedule('0 8 * * *', async () => {
    console.log('⏳ [CRON] Waking up: Checking for clients with bills due today...');
    const dbClient = await pool.connect();
    try {
        const now = new Date();
        const todayString = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        
        const dueTodayRes = await dbClient.query(`
            SELECT i.amount_due, c.user_id, c.first_name
            FROM invoices i
            JOIN client_profiles c ON i.client_id = c.id
            JOIN subscriptions s ON i.subscription_id = s.id
            WHERE i.status = 'unpaid' 
            AND i.due_date = $1
            AND s.status = 'active'
        `, [todayString]);

        let notifiedCount = 0;
        for (const row of dueTodayRes.rows) {
            await sendPushNotification(
                null, 
                '📅 Bill Due Today', 
                `Hi ${row.first_name}, your internet bill of ₱${parseFloat(row.amount_due).toLocaleString()} is due today. Please pay to avoid disconnection.`, 
                row.user_id
            );
            notifiedCount++;
        }

        console.log(`✅ [CRON] Due date notifications sent to ${notifiedCount} clients.`);
    } catch (err) {
        console.error('❌ [CRON] Due Date Notification Error:', err);
    } finally {
        dbClient.release();
    }
});

console.log('⚙️ Monthly Billing & Daily Notification Engines initialized.');