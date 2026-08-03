import { useState, useEffect } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

export default function MikrotikDashboard() {
  const [historyData, setHistoryData] = useState({});
  // FIX #1: Initial state structure matches the new API response
  const [liveTraffic, setLiveTraffic] = useState({ isps: [], resources: null });
  const [loading, setLoading] = useState(true);
  
  // Filters
  const [timeRange, setTimeRange] = useState('day'); // day, week, month, custom
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const navigate = useNavigate();
  const getToken = () => localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${getToken()}` };

  const fetchHistory = async () => {
    setLoading(true);
    try {
      let url = `https://www.rps-mgmtools.online:16908/api/mikrotik/isp-history?range=${timeRange}`;
      if (timeRange === 'custom' && customStart && customEnd) {
        url = `https://www.rps-mgmtools.online:16908/api/mikrotik/isp-history?start=${customStart}&end=${customEnd}`;
      }
      const res = await axios.get(url, { headers });
      setHistoryData(res.data);
    } catch (err) {
      console.error('Failed to load graphs');
    } finally {
      setLoading(false);
    }
  };

  const fetchLive = async () => {
    try {
      const res = await axios.get('https://www.rps-mgmtools.online:16908/api/mikrotik/live-traffic', { headers });
      // FIX #2: Saving the whole object (isps + resources)
      setLiveTraffic(res.data);
    } catch (err) { console.error(err); }
  };

  useEffect(() => {
    fetchHistory();
    fetchLive();
    const liveInterval = setInterval(fetchLive, 10000); // 10s Watchdog
    return () => clearInterval(liveInterval);
  }, [timeRange, customStart, customEnd]);

  const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-gray-900 border border-gray-700 p-3 rounded-lg shadow-xl">
          <p className="text-gray-300 text-xs mb-2">{label}</p>
          <p className="text-emerald-400 font-bold text-sm">DL Avg: {payload[0]?.value} Mbps</p>
          <p className="text-emerald-600 text-xs mb-1">Peak: {payload[0]?.payload.Peak_DL} Mbps</p>
          <p className="text-blue-400 font-bold text-sm">UL Avg: {payload[1]?.value} Mbps</p>
          <p className="text-blue-600 text-xs">Peak: {payload[1]?.payload.Peak_UL} Mbps</p>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      
      {/* HEADER BAR */}
      <div className="flex flex-col md:flex-row justify-between items-center bg-gray-800 p-6 rounded-2xl border border-gray-700 shadow-xl gap-4">
        <div>
          <h1 className="text-3xl font-black text-white mb-1">🖧 Global Traffic Center</h1>
          <p className="text-sm text-gray-400">Monitor main ISP uplinks and core network health.</p>
        </div>
        
        <button 
          onClick={() => navigate('/admin/mikrotik/clients')}
          className="px-6 py-3 bg-indigo-600/20 text-indigo-400 border border-indigo-500/50 hover:bg-indigo-600 hover:text-white rounded-xl font-bold transition-all flex items-center gap-2"
        >
          👥 View Individual Client Usage ➡️
        </button>
      </div>

      {/* SYSTEM RESOURCES (LIVE TELEMETRY) */}
      {liveTraffic.resources && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4 animate-fadeIn">
          
          <div className="bg-gray-800 p-4 rounded-xl border border-gray-700 shadow-lg">
            <div className="text-xs text-gray-500 uppercase font-bold mb-1">Hardware</div>
            <div className="text-sm font-bold text-white truncate">{liveTraffic.resources.board}</div>
            <div className="text-[10px] text-blue-400 mt-1">v{liveTraffic.resources.version}</div>
          </div>

          <div className="bg-gray-800 p-4 rounded-xl border border-gray-700 shadow-lg relative overflow-hidden">
            <div className="text-xs text-gray-500 uppercase font-bold mb-1">CPU Load</div>
            <div className={`text-2xl font-black ${liveTraffic.resources.cpu > 80 ? 'text-red-400' : 'text-emerald-400'}`}>
              {liveTraffic.resources.cpu}%
            </div>
            <div className="absolute bottom-0 left-0 h-1 bg-emerald-500" style={{ width: `${liveTraffic.resources.cpu}%` }}></div>
          </div>

          <div className="bg-gray-800 p-4 rounded-xl border border-gray-700 shadow-lg relative overflow-hidden">
            <div className="text-xs text-gray-500 uppercase font-bold mb-1">RAM Used</div>
            <div className={`text-2xl font-black ${liveTraffic.resources.memoryPct > 85 ? 'text-orange-400' : 'text-blue-400'}`}>
              {liveTraffic.resources.memoryPct}%
            </div>
            <div className="absolute bottom-0 left-0 h-1 bg-blue-500" style={{ width: `${liveTraffic.resources.memoryPct}%` }}></div>
          </div>

          <div className="bg-gray-800 p-4 rounded-xl border border-gray-700 shadow-lg">
            <div className="text-xs text-gray-500 uppercase font-bold mb-1">Health</div>
            <div className="text-lg font-bold text-white">
              🌡️ {liveTraffic.resources.temp}
            </div>
            <div className="text-xs text-orange-400 mt-1">⚡ {liveTraffic.resources.voltage}</div>
          </div>

          <div className="bg-gray-800 p-4 rounded-xl border border-gray-700 shadow-lg">
            <div className="text-xs text-gray-500 uppercase font-bold mb-1">Uptime</div>
            <div className="text-sm font-bold text-white">
              {liveTraffic.resources.uptime}
            </div>
          </div>

        </div>
      )}

      {/* FILTER BAR */}
      <div className="bg-gray-800 p-4 rounded-xl border border-gray-700 flex flex-wrap gap-4 items-center shadow-lg">
        <div className="flex bg-gray-900 rounded-lg p-1 border border-gray-700">
          {['day', 'week', 'month', 'custom'].map(range => (
            <button
              key={range}
              onClick={() => setTimeRange(range)}
              className={`px-4 py-2 text-sm font-bold rounded-md capitalize transition-all ${timeRange === range ? 'bg-blue-600 text-white shadow-md' : 'text-gray-400 hover:text-white'}`}
            >
              {range === 'day' ? '24 Hours' : range === 'week' ? '7 Days' : range === 'month' ? '30 Days' : 'Custom'}
            </button>
          ))}
        </div>

        {timeRange === 'custom' && (
          <div className="flex items-center gap-2 animate-fadeIn">
            <input type="date" className="p-2 bg-gray-900 border border-gray-600 rounded text-white text-sm outline-none focus:border-blue-500" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
            <span className="text-gray-500 text-sm">to</span>
            <input type="date" className="p-2 bg-gray-900 border border-gray-600 rounded text-white text-sm outline-none focus:border-blue-500" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
          </div>
        )}
      </div>

      {/* RENDER GRAPHS FOR EACH ISP */}
      {loading ? (
        <div className="p-10 text-center text-gray-500 animate-pulse font-bold bg-gray-800 rounded-2xl border border-gray-700">Loading Network Telemetry...</div>
      ) : Object.keys(historyData).length === 0 ? (
        <div className="p-10 text-center text-gray-500 bg-gray-800 border-2 border-dashed border-gray-700 rounded-2xl">
          No historical traffic data found. The Watchdog needs time to collect data.
        </div>
      ) : (
        Object.keys(historyData).map(ispName => {
          // FIX #3: Added the ? to safely chain .find()
          const liveStat = liveTraffic.isps?.find(l => l.name === ispName);
          const liveRx = liveStat ? (liveStat.download_bps / 1000000).toFixed(2) : 0;
          const liveTx = liveStat ? (liveStat.upload_bps / 1000000).toFixed(2) : 0;

          return (
            <div key={ispName} className="bg-gray-800 border border-gray-700 rounded-2xl shadow-xl p-6">
              
              {/* GRAPH HEADER & LIVE METRICS */}
              <div className="flex justify-between items-end mb-6 border-b border-gray-700 pb-4">
                <h2 className="text-xl font-black text-white">{ispName} <span className="text-xs text-gray-500 font-normal ml-2">Uplink</span></h2>
                
                <div className="flex gap-4">
                  <div className="text-right">
                    <div className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">Live Download</div>
                    <div className="text-xl font-mono text-white flex items-center justify-end gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping"></span>
                      {liveRx} <span className="text-xs text-gray-400">Mbps</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-blue-400 font-bold uppercase tracking-wider">Live Upload</div>
                    <div className="text-xl font-mono text-white">
                      {liveTx} <span className="text-xs text-gray-400">Mbps</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* RECHARTS AREA GRAPH */}
              <div className="w-full h-[350px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={historyData[ispName]} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorDl" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.4}/>
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                      </linearGradient>
                      <linearGradient id="colorUl" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.4}/>
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#374151" vertical={false} />
                    <XAxis dataKey="time" stroke="#9ca3af" fontSize={10} tickMargin={10} minTickGap={30} />
                    <YAxis stroke="#9ca3af" fontSize={10} tickFormatter={(val) => `${val} M`} />
                    <Tooltip content={<CustomTooltip />} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: '12px', color: '#9ca3af' }} />
                    <Area type="monotone" dataKey="Download" stroke="#10b981" strokeWidth={3} fillOpacity={1} fill="url(#colorDl)" />
                    <Area type="monotone" dataKey="Upload" stroke="#3b82f6" strokeWidth={3} fillOpacity={1} fill="url(#colorUl)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

            </div>
          );
        })
      )}
    </div>
  );
}