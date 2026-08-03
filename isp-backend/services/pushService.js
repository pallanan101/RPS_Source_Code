const { Expo } = require('expo-server-sdk');
const pool = require('../config/db');
const webpush = require('web-push');

// Create a new Expo SDK client
const expo = new Expo();

// Configure Native Web Push with your keys
webpush.setVapidDetails(
    'mailto:admin@rps-network.local', // Replace with your admin email
    process.env.VAPID_PUBLIC_KEY, 
    process.env.VAPID_PRIVATE_KEY
);

/**
 * Sends a push notification to users based on their role or ID
 * @param {Array<string>} targetRoles - e.g. ['admin', 'tech'] (Pass null to target a specific user ID instead)
 * @param {string} title - Notification Title
 * @param {string} body - Notification Body
 * @param {number} targetUserId - Optional: Target a specific user ID instead of a role
 * @param {number} excludeUserId - Optional: The ID of the sender so they don't notify themselves
 */
const sendPushNotification = async (targetRoles, title, body, targetUserId = null, excludeUserId = null) => {
    try {
        let query = '';
        let queryParams = [];

        if (targetUserId) {
            query = 'SELECT id, expo_push_token FROM users WHERE id = $1 AND expo_push_token IS NOT NULL';
            queryParams = [targetUserId];
        } else if (targetRoles && targetRoles.length > 0) {
            query = 'SELECT id, expo_push_token FROM users WHERE role = ANY($1) AND expo_push_token IS NOT NULL';
            queryParams = [targetRoles];
        } else {
            return; // No target specified
        }

        const { rows } = await pool.query(query, queryParams);
        
        if (rows.length === 0) return; // No registered devices found

        let expoMessages = [];
        for (let row of rows) {
            if (excludeUserId && parseInt(row.id) === parseInt(excludeUserId)) continue; // Skip the sender!

            // 1. Is it a PWA Web Push Subscription? (Starts with JSON '{')
            if (row.expo_push_token.startsWith('{')) {
                try {
                    const subscription = JSON.parse(row.expo_push_token);
                    const payload = JSON.stringify({ title, body, url: '/' });
                    // Send Web Push securely using your Private Key!
                    await webpush.sendNotification(subscription, payload).catch(e => console.warn('Web Push failed:', e.message));
                } catch (e) {
                    console.error('Failed to parse Web Push subscription.');
                }
            } 
            // 2. Or is it a Native Android/iOS Expo App?
            else if (Expo.isExpoPushToken(row.expo_push_token)) {
                expoMessages.push({
                    to: row.expo_push_token,
                    sound: 'default',
                    title: title,
                    body: body,
                    data: { url: '/' },
                });
            }
        }

        if (expoMessages.length > 0) {
            let chunks = expo.chunkPushNotifications(expoMessages);
            for (let chunk of chunks) {
                await expo.sendPushNotificationsAsync(chunk);
            }
        }
    } catch (error) { console.error('Push Notification Error:', error); }
};

module.exports = { sendPushNotification };