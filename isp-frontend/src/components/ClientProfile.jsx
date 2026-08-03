import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { MapContainer, TileLayer, Marker, Popup, Polyline } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

// --- LEAFLET ICON FIX ---
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

const getIcon = (type) => {
  let color = 'blue'; // Default NAP
  if (type === 'SPLITTER') color = 'violet';
  if (type === 'OLT') color = 'gold';

  return new L.Icon({
    iconUrl: `https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-${color}.png`,
    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowSize: [41, 41]
  });
};

const defaultCenter = [15.36073, 120.9015];

export default function ClientProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Edit State
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [isSaving, setIsSaving] = useState(false);

  const [naps, setNaps] = useState([]);
  const [availablePorts, setAvailablePorts] = useState([]);

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const token = localStorage.getItem('token');
        const res = await axios.get(`https://www.rps-mgmtools.online:16908/api/clients/${id}/full-profile`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        setData(res.data);
        if (res.data.profile.nap_id) fetchAvailablePorts(res.data.profile.nap_id);
      } catch (err) {
        setError('Failed to load client profile.');
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, [id]);

  // Fetch NAPs list for the dropdown
  useEffect(() => {
    const fetchNaps = async () => {
      try {
        const token = localStorage.getItem('token');
        const res = await axios.get('https://www.rps-mgmtools.online:16908/api/network/naps', {
          headers: { Authorization: `Bearer ${token}` }
        });
        setNaps(res.data);
      } catch (e) { console.error("NAPs load failed"); }
    };
    fetchNaps();
  }, []);

  const fetchAvailablePorts = async (napId) => {
    if (!napId) {
      setAvailablePorts([]);
      return;
    }
    try {
      const token = localStorage.getItem('token');
      const res = await axios.get(`https://www.rps-mgmtools.online:16908/api/network/naps/${napId}/ports`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      // Include the current port in the "available" list so it doesn't vanish from selection
      const ports = res.data;
      const selectedNap = naps.find(n => n.id === parseInt(napId));
      const total = selectedNap ? selectedNap.total_ports : 8;
      
      const fullList = Array.from({ length: total }, (_, i) => i + 1).map(p => {
        const occupied = ports.find(op => String(op.port_number) === String(p));
        return { port: p, isOccupied: !!occupied, occupant: occupied?.first_name ? `${occupied.first_name} ${occupied.last_name}` : null };
      });
      setAvailablePorts(fullList);
    } catch (e) { console.error("Ports load failed"); }
  };

  const handleEditClick = () => {
    // Populate form with existing data, handling nulls
    setEditForm({
      first_name: data.profile.first_name || '',
      last_name: data.profile.last_name || '',
      phone: data.profile.phone || '',
      address: data.profile.address || '',
      email: data.profile.email || '',
      fb_handle: data.profile.fb_handle || '',
      messenger_handle: data.profile.messenger_handle || '',
      gender: data.profile.gender || '',
      date_of_birth: data.profile.date_of_birth ? data.profile.date_of_birth.split('T')[0] : '',
      notes: data.profile.notes || '',
      portal_password: '', 
      nap_id: data.profile.nap_id ? String(data.profile.nap_id) : '',
      port_number: data.profile.port_number ? String(data.profile.port_number) : '',
      pppoe_username: data.profile.pppoe_username || '',
      pppoe_password: data.profile.pppoe_password || '',
      due_day: data.profile.due_day || '',
      router_model: data.profile.router_model || '',
      router_web_user: data.profile.router_web_user || '',
      router_web_pass: data.profile.router_web_pass || '',
      modem_mac_address: data.profile.modem_mac_address || '',
      modem_serial: data.profile.modem_serial || ''
    });
    setIsEditing(true);
    if (data.profile.nap_id) fetchAvailablePorts(data.profile.nap_id);
  };

  const handleSaveProfile = async () => {
    setIsSaving(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.put(`https://www.rps-mgmtools.online:16908/api/clients/${id}/profile`, editForm, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      alert('Profile updated successfully.');
      setIsEditing(false);
      window.location.reload(); // Refresh to show latest data from DB
    } catch (err) {
      alert('Failed to save profile updates.');
    } finally {
      setIsSaving(false);
    }
  };

  if (loading) return <div className="text-white p-8">Loading Profile...</div>;
  if (error) return <div className="text-red-400 p-8">{error}</div>;
  if (!data) return null;

  const { profile, invoices } = data;

  return (
    <div className="max-w-6xl mx-auto space-y-6 animate-fadeIn pb-12">
      {/* Header Actions */}
      <div className="flex justify-between items-center">
        <button onClick={() => navigate(-1)} className="text-gray-400 hover:text-white transition-colors">
          ⬅️ Back to Dashboard
        </button>
        {!isEditing && (
          <button onClick={handleEditClick} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded font-bold shadow-md transition-all">
            ✏️ Edit Client
          </button>
        )}
      </div>

      {/* Top Section: Identity */}
      <div className="bg-gray-800 border border-gray-700 rounded-2xl p-6 shadow-xl relative">
        {isEditing ? (
          <div className="space-y-4 animate-fadeIn">
            <h3 className="text-lg font-bold text-white mb-4 border-b border-gray-700 pb-2">Edit Client Profile</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
              <div>
                <label className="block text-gray-400 text-xs uppercase mb-1">First Name</label>
                <input type="text" name="first_name" value={editForm.first_name} onChange={e => setEditForm({...editForm, first_name: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-gray-400 text-xs uppercase mb-1">Last Name</label>
                <input type="text" name="last_name" value={editForm.last_name} onChange={e => setEditForm({...editForm, last_name: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-gray-400 text-xs uppercase mb-1">Phone</label>
                <input type="text" name="phone" value={editForm.phone} onChange={e => setEditForm({...editForm, phone: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white outline-none focus:border-blue-500" />
              </div>
              <div className="md:col-span-2 lg:col-span-3">
                <label className="block text-gray-400 text-xs uppercase mb-1">Address</label>
                <input type="text" name="address" value={editForm.address} onChange={e => setEditForm({...editForm, address: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-gray-400 text-xs uppercase mb-1">Email</label>
                <input type="email" name="email" value={editForm.email} onChange={e => setEditForm({...editForm, email: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-gray-400 text-xs uppercase mb-1">Facebook Handle</label>
                <input type="text" name="fb_handle" value={editForm.fb_handle} onChange={e => setEditForm({...editForm, fb_handle: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-gray-400 text-xs uppercase mb-1">Messenger Handle</label>
                <input type="text" name="messenger_handle" value={editForm.messenger_handle} onChange={e => setEditForm({...editForm, messenger_handle: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-gray-400 text-xs uppercase mb-1">Gender</label>
                <select name="gender" value={editForm.gender} onChange={e => setEditForm({...editForm, gender: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white outline-none focus:border-blue-500">
                  <option value="">Select...</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-gray-400 text-xs uppercase mb-1">Date of Birth</label>
                <input type="date" name="date_of_birth" value={editForm.date_of_birth} onChange={e => setEditForm({...editForm, date_of_birth: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white outline-none focus:border-blue-500" />
              </div>
              <div>
                <label className="block text-orange-400 text-xs uppercase mb-1">New Portal Password</label>
                <input type="text" name="portal_password" placeholder="Leave blank to keep current" value={editForm.portal_password} onChange={e => setEditForm({...editForm, portal_password: e.target.value})} className="w-full bg-gray-900 border border-orange-500/50 rounded p-2 text-white outline-none focus:border-orange-500 placeholder-gray-600" />
              </div>
              
  
              {/* SUBSCRIPTION & HARDWARE EDITING */}
              <div className="md:col-span-2 lg:col-span-3 grid grid-cols-1 md:grid-cols-3 gap-4 bg-blue-900/10 p-4 rounded-xl border border-blue-500/30">
                <div className="col-span-3 text-xs font-bold text-blue-400 uppercase tracking-widest border-b border-blue-500/30 pb-2 mb-2">Account & Hardware Configuration</div>
                <div>
                  <label className="block text-gray-400 text-[10px] uppercase mb-1">PPPoE Username</label>
                <input type="text" value={editForm.pppoe_username || ''} onChange={e => setEditForm({...editForm, pppoe_username: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white text-sm outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="block text-gray-400 text-[10px] uppercase mb-1">PPPoE Password</label>
                <input type="text" value={editForm.pppoe_password || ''} onChange={e => setEditForm({...editForm, pppoe_password: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white text-sm outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="block text-gray-400 text-[10px] uppercase mb-1">Monthly Due Day (1-31)</label>
                  <input type="number" value={editForm.due_day} onChange={e => setEditForm({...editForm, due_day: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white text-sm outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="block text-gray-400 text-[10px] uppercase mb-1">Router Model</label>
                  <input type="text" value={editForm.router_model} onChange={e => setEditForm({...editForm, router_model: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white text-sm outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="block text-gray-400 text-[10px] uppercase mb-1">Web UI User</label>
                  <input type="text" value={editForm.router_web_user} onChange={e => setEditForm({...editForm, router_web_user: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white text-sm outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="block text-gray-400 text-[10px] uppercase mb-1">Web UI Pass</label>
                  <input type="text" value={editForm.router_web_pass} onChange={e => setEditForm({...editForm, router_web_pass: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white text-sm outline-none focus:border-blue-500" />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-gray-400 text-[10px] uppercase mb-1">MAC Address</label>
                  <input type="text" value={editForm.modem_mac_address} onChange={e => setEditForm({...editForm, modem_mac_address: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white text-sm outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="block text-gray-400 text-[10px] uppercase mb-1">Serial Number</label>
                  <input type="text" value={editForm.modem_serial} onChange={e => setEditForm({...editForm, modem_serial: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white text-sm outline-none focus:border-blue-500" />
                </div>
              </div>



              {/* INFRASTRUCTURE EDITING */}
              <div className="md:col-span-2 lg:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-4 bg-gray-900/50 p-4 rounded-xl border border-gray-700">
                <div className="col-span-2 text-xs font-bold text-blue-400 uppercase tracking-widest border-b border-gray-700 pb-2 mb-2">Network Migration</div>
                
                {/* MAP PICKER */}
                <div className="col-span-1 md:col-span-2 h-[350px] w-full bg-gray-900 rounded-xl overflow-hidden border border-gray-700 shadow-inner z-0 relative mb-2">
                  <MapContainer 
                    center={data.profile.latitude && data.profile.longitude ? [parseFloat(data.profile.latitude), parseFloat(data.profile.longitude)] : defaultCenter} 
                    zoom={16} 
                    style={{ height: '100%', width: '100%' }}
                  >
                    <TileLayer 
                      attribution='&copy; Google Maps'
                      url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}" 
                    />
                    {/* Render Uplinks */}
                    {naps.map(nap => {
                      if (nap.parent_id) {
                        const parent = naps.find(n => n.id === nap.parent_id);
                        if (parent && parent.latitude && parent.longitude && nap.latitude && nap.longitude) {
                          return (
                            <Polyline 
                              key={`line-${nap.id}`}
                              positions={[ [parent.latitude, parent.longitude], [nap.latitude, nap.longitude] ]}
                              pathOptions={{ color: nap.node_type === 'NAP' ? '#3b82f6' : '#a855f7', weight: 2, dashArray: '10, 10', opacity: 0.5 }}
                            />
                          );
                        }
                      }
                      return null;
                    })}
                    {/* Render Nodes */}
                    {naps.filter(n => n.latitude && n.longitude).map(nap => (
                      <Marker 
                        key={nap.id} 
                        position={[parseFloat(nap.latitude), parseFloat(nap.longitude)]} 
                        icon={getIcon(nap.node_type)}
                        eventHandlers={{ 
                          click: () => {
                            setEditForm(prev => ({...prev, nap_id: String(nap.id), port_number: ''}));
                            fetchAvailablePorts(nap.id);
                          } 
                        }}
                      >
                        <Popup>
                          <div className="text-gray-900 font-bold text-sm">{nap.name}</div>
                          <div className="text-xs text-gray-600">{nap.node_type} • {nap.total_ports} Ports</div>
                        </Popup>
                      </Marker>
                    ))}
                  </MapContainer>
                  <div className="absolute bottom-2 left-2 right-2 bg-black/60 p-2 rounded text-[10px] text-gray-300 text-center z-[500] pointer-events-none">
                    Click a pin on the map to auto-select the NAP Box
                  </div>
                </div>

                <div>
                  <label className="block text-gray-400 text-xs uppercase mb-1">Assigned NAP Box</label>
                  <div className="flex gap-2">
                    <select 
                    value={editForm.nap_id || ''} 
                      onChange={e => { setEditForm({...editForm, nap_id: e.target.value, port_number: ''}); fetchAvailablePorts(e.target.value); }} 
                      className="flex-1 bg-gray-900 border border-gray-600 rounded p-2 text-white outline-none focus:border-blue-500"
                    >
                      <option value="">Unassigned / No NAP</option>
                      {naps.map(n => <option key={n.id} value={String(n.id)}>{n.name} ({n.node_type})</option>)}
                    </select>
                    {editForm.nap_id && (
                      <button type="button" onClick={() => { setEditForm({...editForm, nap_id: '', port_number: ''}); setAvailablePorts([]); }} className="text-red-400 hover:text-white text-xs px-2">Clear</button>
                    )}
                  </div>
                </div>
                <div>
                  <label className="block text-gray-400 text-xs uppercase mb-1">Physical Port</label>
                  <select 
                  value={editForm.port_number || ''} 
                    onChange={e => setEditForm({...editForm, port_number: e.target.value})} 
                    className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white outline-none focus:border-blue-500"
                    disabled={!editForm.nap_id}
                  >
                    <option value="">Select Port...</option>
                    {availablePorts.map(p => (
                    <option key={p.port} value={String(p.port)} disabled={p.isOccupied && String(p.port) !== String(data.profile.port_number)}>
                      Port {p.port} {p.isOccupied ? (String(p.port) === String(data.profile.port_number) ? ' (Current)' : ` (Used by ${p.occupant})`) : ' (Available)'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="md:col-span-2 lg:col-span-3">
                <label className="block text-gray-400 text-xs uppercase mb-1">Internal Notes</label>
                <textarea name="notes" value={editForm.notes} onChange={e => setEditForm({...editForm, notes: e.target.value})} rows="2" className="w-full bg-gray-900 border border-gray-600 rounded p-2 text-white outline-none focus:border-blue-500"></textarea>
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-4 border-t border-gray-700">
              <button onClick={() => setIsEditing(false)} className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded font-bold transition-colors">Cancel</button>
              <button onClick={handleSaveProfile} disabled={isSaving} className="px-6 py-2 bg-green-600 hover:bg-green-700 text-white rounded font-bold transition-colors disabled:opacity-50">
                {isSaving ? 'Saving...' : '💾 Save Changes'}
              </button>
            </div>
          </div>
        ) : (
          <div className="animate-fadeIn">
            <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
              <div className="w-24 h-24 bg-linear-to-br from-blue-600 to-indigo-800 rounded-full flex items-center justify-center text-4xl font-black text-white shadow-inner shrink-0">
                {profile.first_name.charAt(0)}{profile.last_name.charAt(0)}
              </div>
              <div className="flex-1">
                <div className="flex justify-between items-start">
                  <div>
                    <h1 className="text-3xl font-black text-white">{profile.first_name} {profile.last_name}</h1>
                    <p className="text-gray-400 mt-1 flex items-center gap-4">
                      <span>📞 {profile.phone}</span>
                      <span>📍 {profile.address}</span>
                    </p>
                  </div>
                  <span className={`px-4 py-2 rounded-full text-xs font-black uppercase tracking-wider border ${
                    profile.status === 'active' ? 'bg-emerald-900/30 text-emerald-400 border-emerald-500/50' : 'bg-red-900/30 text-red-400 border-red-500/50'
                  }`}>
                    {profile.status}
                  </span>
                </div>

                {/* EXTENDED DETAILS GRID */}
                <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4 text-sm bg-gray-900/50 p-4 rounded-xl border border-gray-700/50">
                  <div>
                    <span className="text-gray-500 block text-[10px] font-bold uppercase tracking-wider mb-0.5">Email</span> 
                    <span className="text-gray-300">{profile.email || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-gray-500 block text-[10px] font-bold uppercase tracking-wider mb-0.5">Facebook</span> 
                    <span className="text-blue-400">{profile.fb_handle || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-gray-500 block text-[10px] font-bold uppercase tracking-wider mb-0.5">Messenger</span> 
                    <span className="text-blue-400">{profile.messenger_handle || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-gray-500 block text-[10px] font-bold uppercase tracking-wider mb-0.5">Date of Birth / Gender</span> 
                    <span className="text-gray-300">{profile.date_of_birth ? new Date(profile.date_of_birth).toLocaleDateString() : 'N/A'} • {profile.gender || 'N/A'}</span>
                  </div>
                  <div className="col-span-2 md:col-span-4 border-t border-gray-700/50 pt-3 mt-1">
                    <span className="text-gray-500 block text-[10px] font-bold uppercase tracking-wider mb-0.5">Internal Notes</span> 
                    <span className="text-gray-400 italic">{profile.notes || 'No notes saved for this client.'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Middle Section: Technical & Infrastructure */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Subscription Info */}
        <div className="bg-gray-800 border border-gray-700 rounded-2xl p-6 shadow-xl relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-10 text-6xl">⚡</div>
          <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest mb-4">Subscription Details</h3>
          <div className="space-y-4">
            <div>
              <p className="text-xs text-gray-500 uppercase">Plan</p>
              <p className="text-xl font-bold text-white">{profile.plan_name || 'No Plan'} <span className="text-sm font-normal text-gray-400">(₱{profile.plan_price})</span></p>
            </div>
            <div>
              <p className="text-xs text-gray-500 uppercase">PPPoE Username</p>
              <p className="text-lg font-mono text-blue-400">{profile.pppoe_username || 'N/A'}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 uppercase">Billing Cycle</p>
              <p className="text-base text-gray-300">Due on the <span className="font-bold text-white">{profile.due_day}</span> of every month</p>
            </div>
          </div>
        </div>

        {/* Infrastructure Info */}
        <div className="bg-gray-800 border border-gray-700 rounded-2xl p-6 shadow-xl relative overflow-hidden">
          <div className="absolute top-0 right-0 p-4 opacity-10 text-6xl">🗺️</div>
          <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest mb-4">Physical Connection</h3>
          <div className="space-y-4">
            <div>
              <p className="text-xs text-gray-500 uppercase">Assigned NAP Box</p>
              <p className="text-xl font-bold text-white">{profile.nap_name || 'Unassigned'}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500 uppercase">Physical Port</p>
              <p className="text-lg font-mono text-emerald-400">{profile.port_number ? `Port ${profile.port_number}` : 'N/A'}</p>
            </div>
            
            {/* MAP VIEW */}
            {profile.latitude && profile.longitude ? (
              <div className="mt-4">
                <div className="h-48 w-full rounded-xl overflow-hidden border border-gray-700 shadow-inner z-0 relative">
                  <MapContainer center={[profile.latitude, profile.longitude]} zoom={16} style={{ height: '100%', width: '100%' }}>
                    <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                    <Marker position={[profile.latitude, profile.longitude]}>
                      <Popup>
                        <div className="text-gray-900 font-bold">{profile.nap_name}</div>
                      </Popup>
                    </Marker>
                  </MapContainer>
                </div>
                <a 
                  href={`https://www.google.com/maps?q=${profile.latitude},${profile.longitude}`} 
                  target="_blank" 
                  rel="noreferrer"
                  className="inline-block mt-3 bg-gray-900 hover:bg-gray-700 border border-gray-600 text-blue-400 text-xs px-3 py-1.5 rounded transition-colors"
                >
                  📍 Open in Google Maps
                </a>
              </div>
            ) : (
               <p className="text-sm text-gray-500 italic mt-2">No coordinates saved for this NAP Box.</p>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Section: Billing History */}
      <div className="bg-gray-800 border border-gray-700 rounded-2xl shadow-xl overflow-hidden">
        <div className="p-6 border-b border-gray-700 flex justify-between items-center">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">🧾 Invoice History</h3>
        </div>
        
        <table className="w-full text-left text-sm text-gray-300">
          <thead className="bg-gray-900/50 text-xs uppercase text-gray-500 font-bold tracking-wider">
            <tr>
              <th className="px-6 py-4">Invoice #</th>
              <th className="px-6 py-4">Due Date</th>
              <th className="px-6 py-4">Amount</th>
              <th className="px-6 py-4">Status</th>
            </tr>
          </thead>
          <tbody>
            {invoices.length === 0 ? (
              <tr><td colSpan="4" className="px-6 py-8 text-center text-gray-500">No invoices generated yet.</td></tr>
            ) : (
              invoices.map(inv => (
                <tr key={inv.id} className="border-b border-gray-700 hover:bg-gray-700/50 transition-colors">
                  <td className="px-6 py-4 font-mono text-gray-400">INV-{String(inv.id).padStart(5, '0')}</td>
                  <td className="px-6 py-4">{new Date(inv.due_date).toLocaleDateString()}</td>
                  <td className="px-6 py-4 font-bold text-white">₱{parseFloat(inv.amount_due).toFixed(2)}</td>
                  <td className="px-6 py-4">
                    <span className={`px-2 py-1 rounded text-[10px] font-black uppercase ${inv.status === 'paid' ? 'bg-emerald-900/50 text-emerald-400 border border-emerald-800' : 'bg-orange-900/50 text-orange-400 border border-orange-800'}`}>
                      {inv.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}