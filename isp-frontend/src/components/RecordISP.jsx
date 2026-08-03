import { useState, useEffect } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

export default function RecordISP() {
  const [interfaces, setInterfaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [formData, setFormData] = useState({
    mikrotik_id: 1, // Assuming router 1 for now, can be dynamic later
    interface_name: '',
    provider_name: '',
    connection_type: 'Primary'
  });

  const navigate = useNavigate();
  const getToken = () => localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${getToken()}` };

  useEffect(() => {
    const fetchInterfaces = async () => {
      try {
        const res = await axios.get('https://www.rps-mgmtools.online:16908/api/mikrotik/interfaces', { headers });
        // Filter to only show actual ethernet or fiber ports (ignoring bridge/pppoe virtuals)
        const physicalPorts = res.data.filter(i => i.type === 'ether' || i.type === 'vlan');
        setInterfaces(physicalPorts);
      } catch (err) {
        alert('Failed to connect to MikroTik. Are you logged in as a Tech?');
        navigate('/'); // Bounce unauthorized users
      } finally {
        setLoading(false);
      }
    };
    fetchInterfaces();
  }, [navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await axios.post('https://www.rps-mgmtools.online:16908/api/mikrotik/isp-connections', formData, { headers });
      alert('ISP Uplink recorded successfully!');
      setFormData({ ...formData, interface_name: '', provider_name: '' });
    } catch (err) {
      alert('Failed to record ISP connection. ',err);
    }
  };

  if (loading) return <div className="p-10 text-white animate-pulse">Establishing uplink to router...</div>;

  return (
    <div className="max-w-2xl mx-auto mt-10">
      <div className="bg-gray-800 border-t-4 border-orange-500 rounded-2xl shadow-2xl p-8">
        <h2 className="text-2xl font-black text-white mb-2 flex items-center gap-2">
          <span>⚙️</span> Classified: Map ISP Uplink
        </h2>
        <p className="text-gray-400 text-sm mb-8">
          Directly map physical MikroTik interfaces to ISP records. Restricted to Engineering.
        </p>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label className="block text-xs text-orange-400 uppercase font-bold mb-2">1. Select Live Interface</label>
            <select 
              className="w-full p-3 bg-gray-900 border border-gray-700 text-white rounded-xl outline-none focus:border-orange-500"
              value={formData.interface_name}
              onChange={e => setFormData({...formData, interface_name: e.target.value})}
              required
            >
              <option value="">-- Querying Router Ports --</option>
              {interfaces.map(iface => (
                <option key={iface.name} value={iface.name}>
                  {iface.name} {iface.running ? '(🟢 Active)' : '(🔴 Down)'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-orange-400 uppercase font-bold mb-2">2. ISP Provider Details</label>
            <input 
              type="text" 
              placeholder="e.g. PLDT Enterprise Fiber"
              className="w-full p-3 bg-gray-900 border border-gray-700 text-white rounded-xl outline-none focus:border-orange-500 mb-4"
              value={formData.provider_name}
              onChange={e => setFormData({...formData, provider_name: e.target.value})}
              required
            />
            <select 
              className="w-full p-3 bg-gray-900 border border-gray-700 text-white rounded-xl outline-none focus:border-orange-500"
              value={formData.connection_type}
              onChange={e => setFormData({...formData, connection_type: e.target.value})}
            >
              <option value="Primary">Primary Link</option>
              <option value="Backup">Failover / Backup</option>
              <option value="Load Balanced">Load Balanced / PCC</option>
            </select>
          </div>

          <button type="submit" className="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold p-4 rounded-xl shadow-lg transition-colors">
            Map to Database
          </button>
        </form>
      </div>
    </div>
  );
}