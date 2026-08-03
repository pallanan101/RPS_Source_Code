const pool = require('../config/db');
const getMikrotik = require('../config/mikrotik');

// --- IN-MEMORY RAM CACHES ---
let previousBytes = {}; 
let liveTrafficCache = { isps: [], topClients: [], resources: null }; // Added resources!

let hourlyStats = { currentHourStr: null, isps: {}, clients: {} };

// --- THE ENGINE ---
async function runTrafficSweep() {
    try {
        const conn = await getMikrotik();
        
        // 1. Get lists from DB
        const ispRes = await pool.query('SELECT id, interface_name, provider_name FROM isp_connections');
        const ispList = ispRes.rows;
        const ispInterfaceNames = ispList.map(isp => isp.interface_name);

        const subRes = await pool.query("SELECT id, pppoe_username FROM subscriptions WHERE status = 'active'");
        const subMap = {};
        subRes.rows.forEach(sub => subMap[sub.pppoe_username] = sub.id);

        // 2. FETCH SYSTEM RESOURCES (NEW!)
        let sysRes = {};
        try {
            const resourceInfo = await conn.write('/system/resource/print');
            if (resourceInfo.length > 0) {
                const r = resourceInfo[0];
                const freeMem = parseInt(r['free-memory']);
                const totalMem = parseInt(r['total-memory']);
                
                sysRes = {
                    cpu: parseInt(r['cpu-load']),
                    memoryPct: Math.round(((totalMem - freeMem) / totalMem) * 100),
                    uptime: r['uptime'],
                    board: r['board-name'],
                    version: r['version'],
                    temp: 'N/A',
                    voltage: 'N/A'
                };
            }

            // Fetch Health (Temp/Voltage). Wrapped in try/catch because some boards don't have sensors!
            const healthInfo = await conn.write('/system/health/print');
            if (healthInfo.length > 0) {
                // RouterOS v7 handles health as an array of items, v6 is a single object
                healthInfo.forEach(item => {
                    if (item.name === 'temperature' || item.name === 'board-temperature1') sysRes.temp = item.value + '°C';
                    if (item.name === 'voltage') sysRes.voltage = item.value + 'V';
                    // v6 fallback
                    if (item.temperature) sysRes.temp = item.temperature + '°C';
                    if (item.voltage) sysRes.voltage = item.voltage + 'V';
                });
            }
        } catch (sysErr) {
            console.warn("Could not fetch router health/resources:", sysErr.message);
        }

        // 3. THE TRAFFIC SWEEP
        const interfaces = await conn.write('/interface/print', [
            '=detail=', '=.proplist=name,type,rx-byte,tx-byte'
        ]);

        const currentTime = Date.now();
        const topOfHour = new Date();
        topOfHour.setMinutes(0, 0, 0);
        const topOfHourStr = topOfHour.toISOString();

        if (hourlyStats.currentHourStr !== topOfHourStr) {
            hourlyStats = { currentHourStr: topOfHourStr, isps: {}, clients: {} };
        }

        let currentIsps = [];
        let currentClients = [];

        for (const iface of interfaces) {
            const name = iface.name;
            const rxBytes = parseInt(iface['rx-byte']) || 0;
            const txBytes = parseInt(iface['tx-byte']) || 0;

            if (previousBytes[name]) {
                const timeDiffSec = (currentTime - previousBytes[name].time) / 1000;
                const rxBps = Math.max(0, Math.round(((rxBytes - previousBytes[name].rx) * 8) / timeDiffSec));
                const txBps = Math.max(0, Math.round(((txBytes - previousBytes[name].tx) * 8) / timeDiffSec));

                if (ispInterfaceNames.includes(name)) {
                    const ispData = ispList.find(i => i.interface_name === name);
                    currentIsps.push({ id: ispData.id, name: ispData.provider_name, download_bps: rxBps, upload_bps: txBps });
                    
                    if (!hourlyStats.isps[ispData.id]) hourlyStats.isps[ispData.id] = { sumRx: 0, sumTx: 0, maxRx: 0, maxTx: 0, samples: 0 };
                    const stat = hourlyStats.isps[ispData.id];
                    stat.sumRx += rxBps; stat.sumTx += txBps;
                    stat.maxRx = Math.max(stat.maxRx, rxBps); stat.maxTx = Math.max(stat.maxTx, txBps);
                    stat.samples++;
                }
                
                if (iface.type === 'pppoe-in') {
                    const pppoeUser = name.replace('<pppoe-', '').replace('>', '');
                    const subId = subMap[pppoeUser];
                    if (subId) {
                        currentClients.push({ pppoe_username: pppoeUser, download_bps: rxBps, upload_bps: txBps });
                        
                        if (!hourlyStats.clients[subId]) hourlyStats.clients[subId] = { sumRx: 0, sumTx: 0, maxRx: 0, maxTx: 0, samples: 0 };
                        const stat = hourlyStats.clients[subId];
                        stat.sumRx += rxBps; stat.sumTx += txBps;
                        stat.maxRx = Math.max(stat.maxRx, rxBps); stat.maxTx = Math.max(stat.maxTx, txBps);
                        stat.samples++;
                    }
                }
            }
            previousBytes[name] = { rx: rxBytes, tx: txBytes, time: currentTime };
        }

        currentClients.sort((a, b) => b.download_bps - a.download_bps);
        
        // UPDATE CACHE WITH NEW RESOURCES OBJECT
        liveTrafficCache = { 
            isps: currentIsps, 
            topClients: currentClients.slice(0, 10),
            resources: sysRes 
        };

        flushToDatabase(hourlyStats);

    } catch (err) {
        console.error("Watchdog Sweep Failed:", err.message);
    }
}

async function flushToDatabase(stats) {
    const dbClient = await pool.connect();
    try {
        await dbClient.query('BEGIN');
        for (const [ispId, data] of Object.entries(stats.isps)) {
            if(data.samples === 0) continue;
            const avgRx = Math.round(data.sumRx / data.samples);
            const avgTx = Math.round(data.sumTx / data.samples);
            await dbClient.query(`
                INSERT INTO isp_traffic_logs (isp_connection_id, log_time, avg_rx_bps, avg_tx_bps, max_rx_bps, max_tx_bps)
                VALUES ($1, $2, $3, $4, $5, $6)
                ON CONFLICT (isp_connection_id, log_time) 
                DO UPDATE SET avg_rx_bps = EXCLUDED.avg_rx_bps, avg_tx_bps = EXCLUDED.avg_tx_bps, max_rx_bps = EXCLUDED.max_rx_bps, max_tx_bps = EXCLUDED.max_tx_bps;
            `, [ispId, stats.currentHourStr, avgRx, avgTx, data.maxRx, data.maxTx]);
        }
        for (const [subId, data] of Object.entries(stats.clients)) {
            if(data.samples === 0) continue;
            const avgRx = Math.round(data.sumRx / data.samples);
            const avgTx = Math.round(data.sumTx / data.samples);
            await dbClient.query(`
                INSERT INTO client_traffic_logs (subscription_id, log_time, avg_rx_bps, avg_tx_bps, max_rx_bps, max_tx_bps)
                VALUES ($1, $2, $3, $4, $5, $6)
                ON CONFLICT (subscription_id, log_time) 
                DO UPDATE SET avg_rx_bps = EXCLUDED.avg_rx_bps, avg_tx_bps = EXCLUDED.avg_tx_bps, max_rx_bps = EXCLUDED.max_rx_bps, max_tx_bps = EXCLUDED.max_tx_bps;
            `, [subId, stats.currentHourStr, avgRx, avgTx, data.maxRx, data.maxTx]);
        }
        await dbClient.query('COMMIT');
    } catch (err) {
        await dbClient.query('ROLLBACK');
    } finally {
        dbClient.release();
    }
}

function startWatchdog() {
    console.log("🐕 Traffic Watchdog Started: Sweeping MikroTik every 10 seconds.");
    runTrafficSweep();
    setInterval(runTrafficSweep, 10000); // Set to 10 seconds as requested!
}

function getLiveTraffic() { return liveTrafficCache; }

module.exports = { startWatchdog, getLiveTraffic };