import { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

export default function ClientUsage() {
  const [liveTopClients, setLiveTopClients] = useState([]);
  const [clientList, setClientList] = useState([]);
  
  // Inspector State
  const [selectedSubId, setSelectedSubId] = useState('');
  const [timeRange, setTimeRange] = useState('day');
  const [clientHistory, setClientHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const navigate = useNavigate();
  const getToken = () => localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${getToken()}` };

  // --- HELPERS ---
  const formatBandwidth = (bps) => {
    if (!bps || bps === 0) return '0 bps';
    const mbps = bps / 1000000;
    if (mbps >= 1) return `${mbps.toFixed(2)} Mbps`;
    const kbps = bps / 1000;
    return `${kbps.toFixed(1)} Kbps`;
  };

  // Calculate Averages and Peaks for the selected client in the graph
  const inspectorStats = useMemo(() => {
    if (!clientHistory || clientHistory.length === 0) return null;
    
    const count = clientHistory.length;
    const totalDl = clientHistory.reduce((sum, item) => sum + (item.Upload || 0), 0);
    const totalUl = clientHistory.reduce((sum, item) => sum + (item.Download || 0), 0);
    const peakDl = Math.max(...clientHistory.map(item => item.Upload || 0));
    const peakUl = Math.max(...clientHistory.map(item => item.Download || 0));

    return {
      avgDl: (totalDl / count).toFixed(2),
      avgUl: (totalUl / count).toFixed(2),
      peakDl: peakDl.toFixed(2),
      peakUl: peakUl.toFixed(2)
    };
  }, [clientHistory]);

  // 1. Fetch the Dropdown List
  useEffect(() => {
    const fetchList = async () => {
      try {
        const res = await axios.get('https://www.rps-mgmtools.online:16908/api/mikrotik/client-list', { headers });
        setClientList(res.data);
      } catch (err) { console.error(err); }
    };
    fetchList();
  }, []);

  // 2. Fetch the Live Leaderboard (Every 10 seconds)
  useEffect(() => {
    const fetchLive = async () => {
      try {
        const res = await axios.get('https://www.rps-mgmtools.online:16908/api/mikrotik/live-traffic', { headers });
        setLiveTopClients(res.data.topClients || []);
      } catch (err) { console.error(err); }
    };
    fetchLive();
    const liveInterval = setInterval(fetchLive, 10000);
    return () => clearInterval(liveInterval);
  }, []);

  // 3. Fetch Selected Client's Graph History
  useEffect(() => {
    if (!selectedSubId) {
      setClientHistory([]);
      return;
    }
    const fetchHistory = async () => {
      setLoadingHistory(true);
      try {
        const res = await axios.get(`https://www.rps-mgmtools.online:16908/api/mikrotik/client-history/${selectedSubId}?range=${timeRange}`, { headers });
        setClientHistory(res.data);
      } catch (err) { console.error(err); }
      finally { setLoadingHistory(false); }
    };
    fetchHistory();
  }, [selectedSubId, timeRange]);

  const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-gray-900 border border-gray-700 p-3 rounded-lg shadow-xl">
          <p className="text-gray-300 text-xs mb-2">{label}</p>
          <p className="text-emerald-400 font-bold text-sm">DL Avg: {payload[0]?.value} Mbps</p>
          <p className="text-emerald-600 text-xs mb-1">Peak: {payload[0]?.payload.Peak_UL} Mbps</p>
          <p className="text-blue-400 font-bold text-sm">UL Avg: {payload[1]?.value} Mbps</p>
          <p className="text-blue-600 text-xs">Peak: {payload[1]?.payload.Peak_DL} Mbps</p>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      
      {/* HEADER BAR */}
      <div className="flex justify-between items-center bg-gray-800 p-6 rounded-2xl border border-gray-700 shadow-xl">
        <div>
          <button onClick={() => navigate('/admin/mikrotik')} className="text-indigo-400 hover:text-white text-sm font-bold mb-2 flex items-center gap-1 transition-colors">
            ⬅️ Back to Global Traffic
          </button>
          <h1 className="text-3xl font-black text-white mb-1">👥 Client Usage Analytics</h1>
          <p className="text-sm text-gray-400">Identify bandwidth hogs and analyze individual historical consumption.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* LEFT COL: LIVE LEADERBOARD */}
        <div className="lg:col-span-1 bg-gray-800 border border-gray-700 rounded-2xl shadow-xl p-6 flex flex-col h-[500px]">
          <h2 className="text-lg font-black text-white border-b border-gray-700 pb-3 mb-4 flex justify-between items-center">
            <span>🔥 Live Top Talkers</span>
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          </h2>
          
          <div className="flex-1 overflow-y-auto space-y-3 pr-2 custom-scrollbar">
            {liveTopClients.length === 0 ? (
              <div className="text-center text-gray-500 text-sm italic mt-10">No active client traffic detected.</div>
            ) : (
              liveTopClients.map((client, index) => (
                <div key={client.pppoe_username} className="bg-gray-900 p-3 rounded-xl border border-gray-700 flex justify-between items-center hover:border-gray-500 transition-colors cursor-pointer" 
                     onClick={() => {
                        // Find the subId based on username to quick-load their graph
                        const matchedClient = clientList.find(c => c.pppoe_username === client.pppoe_username);
                        if (matchedClient) setSelectedSubId(matchedClient.sub_id);
                     }}>
                  <div className="flex items-center gap-3">
                    <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black ${index === 0 ? 'bg-orange-500/20 text-orange-400' : index < 3 ? 'bg-blue-500/20 text-blue-400' : 'bg-gray-800 text-gray-500'}`}>
                      {index + 1}
                    </div>
                    <div className="font-mono text-sm text-gray-300">{client.pppoe_username}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-emerald-400 font-bold text-sm">{formatBandwidth(client.upload_bps)}</div>
                    <div className="text-blue-400 text-[10px]">{formatBandwidth(client.download_bps)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* RIGHT COL: CLIENT INSPECTOR */}
        <div className="lg:col-span-2 bg-gray-800 border border-gray-700 rounded-2xl shadow-xl p-6 flex flex-col h-[500px]">
          
          {/* Inspector Controls */}
          <div className="flex flex-col md:flex-row gap-4 mb-6 z-10">
            <div className="flex-1">
              <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Select Client to Inspect</label>
              <select 
                className="w-full p-3 bg-gray-900 border border-gray-600 rounded-xl text-white outline-none focus:border-indigo-500"
                value={selectedSubId}
                onChange={e => setSelectedSubId(e.target.value)}
              >
                <option value="">-- Choose a Client --</option>
                {clientList.map(c => (
                  <option key={c.sub_id} value={c.sub_id}>{c.first_name} {c.last_name} ({c.pppoe_username})</option>
                ))}
              </select>
            </div>
            
            <div className="w-full md:w-auto">
              <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Time Range</label>
              <div className="flex bg-gray-900 rounded-lg p-1 border border-gray-600">
                {['day', 'week', 'month'].map(range => (
                  <button
                    key={range}
                    onClick={() => setTimeRange(range)}
                    className={`px-4 py-2 text-sm font-bold rounded-md capitalize transition-all ${timeRange === range ? 'bg-indigo-600 text-white shadow-md' : 'text-gray-400 hover:text-white'}`}
                  >
                    {range === 'day' ? '24h' : range === 'week' ? '7d' : '30d'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Average & Peak Stats Summary */}
          {selectedSubId && inspectorStats && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6 animate-fadeIn">
              <div className="bg-gray-900/50 p-3 rounded-xl border border-gray-700">
                <p className="text-[10px] text-gray-500 uppercase font-bold mb-1">Avg Download</p>
                <p className="text-emerald-400 font-bold text-lg">{inspectorStats.avgDl} <span className="text-xs font-normal">Mbps</span></p>
              </div>
              <div className="bg-gray-900/50 p-3 rounded-xl border border-gray-700">
                <p className="text-[10px] text-gray-500 uppercase font-bold mb-1">Avg Upload</p>
                <p className="text-blue-400 font-bold text-lg">{inspectorStats.avgUl} <span className="text-xs font-normal">Mbps</span></p>
              </div>
              <div className="bg-gray-900/50 p-3 rounded-xl border border-gray-700">
                <p className="text-[10px] text-gray-500 uppercase font-bold mb-1">Peak Download</p>
                <p className="text-emerald-500 font-black text-lg">{inspectorStats.peakDl} <span className="text-xs font-normal">Mbps</span></p>
              </div>
              <div className="bg-gray-900/50 p-3 rounded-xl border border-gray-700">
                <p className="text-[10px] text-gray-500 uppercase font-bold mb-1">Peak Upload</p>
                <p className="text-blue-500 font-black text-lg">{inspectorStats.peakUl} <span className="text-xs font-normal">Mbps</span></p>
              </div>
            </div>
          )}

          {/* Graph Area */}
          <div className="flex-1 relative">
            {!selectedSubId ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-500 border-2 border-dashed border-gray-700 rounded-xl">
                <span className="text-4xl mb-2">📊</span>
                <p>Select a client from the dropdown or click a user in the leaderboard to view history.</p>
              </div>
            ) : loadingHistory ? (
              <div className="absolute inset-0 flex items-center justify-center text-gray-500 animate-pulse font-bold">Fetching logs...</div>
            ) : clientHistory.length === 0 ? (
              <div className="absolute inset-0 flex items-center justify-center text-gray-500">No historical data recorded for this period yet.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={clientHistory} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorDlClient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.4}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorUlClient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.4}/>
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#374151" vertical={false} />
                  <XAxis dataKey="time" stroke="#9ca3af" fontSize={10} tickMargin={10} minTickGap={30} />
                  <YAxis stroke="#9ca3af" fontSize={10} tickFormatter={(val) => `${val} M`} />
                  <Tooltip content={<CustomTooltip />} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: '12px', color: '#9ca3af' }} />
                  <Area name="Download" type="monotone" dataKey="Upload" stroke="#10b981" strokeWidth={3} fillOpacity={1} fill="url(#colorDlClient)" />
                  <Area name="Upload" type="monotone" dataKey="Download" stroke="#3b82f6" strokeWidth={3} fillOpacity={1} fill="url(#colorUlClient)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}