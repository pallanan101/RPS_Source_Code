const { Pool } = require('pg');
require('dotenv').config();

// This grabs the secrets from your .env vault
const pool = new Pool({
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    database: process.env.DB_NAME,
});

// Test the connection
pool.connect((err, client, release) => {
    if (err) {
        return console.error('❌ Database connection failed:', err.stack);
    }
    console.log('✅ Connected to PostgreSQL Database successfully!');
    release(); // Free up the connection
});

module.exports = pool;