import { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { MapContainer, TileLayer, Marker, Popup, useMapEvents, Polyline } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { Link } from 'react-router-dom';

// --- LEAFLET ICON FIX ---
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

// --- CUSTOM MARKER ICONS BY NODE TYPE ---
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


// --- HELPER COMPONENT: CLICK TO PICK LOCATION ---
function LocationPicker({ position, setPosition }) {
  useMapEvents({
    click(e) {
      setPosition([e.latlng.lat, e.latlng.lng]);
    },
  });
  return position ? (
    <Marker 
      position={position} 
      draggable={true} 
      eventHandlers={{
        dragend: (e) => {
          const newPos = e.target.getLatLng();
          setPosition([newPos.lat, newPos.lng]);
        }
      }} 
    />
  ) : null;
}

export default function NapBoxes() {
  // Your specific anchor coordinates
  const defaultCenter = [15.36073, 120.9015]; 

  // STATE
  const [naps, setNaps] = useState([]);
  const [selectedNap, setSelectedNap] = useState(null);
  const [portData, setPortData] = useState([]);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  
  // --- ASSIGN PORT STATE ---
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [assignPortNumber, setAssignPortNumber] = useState(null);
  const [unassignedClients, setUnassignedClients] = useState([]);
  const [isAssigning, setIsAssigning] = useState(false);
  const [searchUnassigned, setSearchUnassigned] = useState('');
  
  // FORM STATE
  const [pickerPos, setPickerPos] = useState(defaultCenter);
  const [formData, setFormData] = useState({ name: '', total_ports: 8, notes: '', node_type: 'NAP', parent_id: '', parent_port: '' });
  const [parentPorts, setParentPorts] = useState([]); // Tracks occupancy of the selected parent

  const getToken = () => localStorage.getItem('token');

  // Effect to scan parent node occupancy when selecting an uplink in the registration modal
  useEffect(() => {
    if (!formData.parent_id) {
      setParentPorts([]);
      return;
    }
    const fetchParentPorts = async () => {
      try {
        const res = await axios.get(`https://www.rps-mgmtools.online:16908/api/network/naps/${formData.parent_id}/ports`, {
          headers: { Authorization: `Bearer ${getToken()}` }
        });
        const ports = res.data;
        setParentPorts(ports);

        // HARDWARE-ACCURATE DEFAULTING:
        // For backbone infrastructure, we default to Port 0 (Express/Loop Out)
        const parentNode = naps.find(n => n.id === parseInt(formData.parent_id));
        if (parentNode) {
          const isSplitter = parentNode.node_type === 'SPLITTER';
          const isExpressOccupied = naps.some(n => n.parent_id === parentNode.id && n.parent_port === 0);
          
          if (!isSplitter && !isExpressOccupied) {
            setFormData(prev => ({ ...prev, parent_port: 0 }));
          } else {
            // If Express is taken, find the first available distribution port
            const firstFree = Array.from({ length: parentNode.total_ports }, (_, i) => i + 1)
              .find(p => !ports.some(sp => sp.port_number === p) && !naps.some(infra => infra.parent_id === parentNode.id && infra.parent_port === p));
            setFormData(prev => ({ ...prev, parent_port: firstFree || '' }));
          }
        }
      } catch (err) { console.error("Failed to scan parent ports"); }
    };
    fetchParentPorts();
  }, [formData.parent_id, naps]);

  const fetchNaps = async () => {
    try {
      const res = await axios.get('https://www.rps-mgmtools.online:16908/api/network/naps', {
        headers: { Authorization: `Bearer ${getToken()}` }
      });
      setNaps(res.data);
    } catch (err) { console.error(err); }
  };

  const filteredNaps = useMemo(() => {
    if (!searchTerm) return naps;
    const lower = searchTerm.toLowerCase();
    return naps.filter(nap => 
      nap.name.toLowerCase().includes(lower) || 
      nap.node_type.toLowerCase().includes(lower)
    );
  }, [naps, searchTerm]);

  useEffect(() => { fetchNaps(); }, []);

  const handleSelectNap = async (nap) => {
    setSelectedNap(nap);
    try {
      const res = await axios.get(`https://www.rps-mgmtools.online:16908/api/network/naps/${nap.id}/ports`, {
        headers: { Authorization: `Bearer ${getToken()}` }
      });
      setPortData(res.data);
    } catch (err) { console.error(err); }
  };


  const handleEditClick = () => {
    if (!selectedNap) return;
    setFormData({
      name: selectedNap.name,
      total_ports: selectedNap.total_ports,
      notes: selectedNap.notes || '',
      node_type: selectedNap.node_type,
      parent_id: selectedNap.parent_id || '',
      parent_port: selectedNap.parent_port !== null ? selectedNap.parent_port : ''
    });
    setPickerPos([parseFloat(selectedNap.latitude), parseFloat(selectedNap.longitude)]);
    setIsEditMode(true);
    setIsAddModalOpen(true);
  };

const handleDeleteNap = async (id) => {
    if (!window.confirm("⚠️ WARNING: This will permanently remove this NAP from the map. Continue?")) return;

    try {
      await axios.delete(`https://www.rps-mgmtools.online:16908/api/network/naps/${id}`, {
        headers: { Authorization: `Bearer ${getToken()}` }
      });
      setSelectedNap(null); // Clear the selection
      fetchNaps(); // Refresh list and map
    } catch (err) {
      alert(err.response?.data?.error || "Failed to delete NAP box.");
    }
  };

  const handleSubmitNap = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const payload = {
        ...formData,
        latitude: pickerPos[0],
        longitude: pickerPos[1]
      };

      if (isEditMode) {
        await axios.put(`https://www.rps-mgmtools.online:16908/api/network/naps/${selectedNap.id}`, payload, { headers: { Authorization: `Bearer ${getToken()}` } });
        alert("Infrastructure updated successfully.");
      } else {
        await axios.post('https://www.rps-mgmtools.online:16908/api/network/add-nap', payload, { headers: { Authorization: `Bearer ${getToken()}` } });
      }

      setIsAddModalOpen(false);
      setIsEditMode(false);
      setFormData({ 
        name: '', 
        total_ports: 8, 
        notes: '', 
        node_type: 'NAP', 
        parent_id: '', 
        parent_port: '' 
      });
      setPickerPos(defaultCenter); // Reset to your main area
      fetchNaps();
      if (selectedNap) handleSelectNap(selectedNap);
    } catch (err) { alert(err.response?.data?.error || "Error saving NAP box"); }
    finally { setIsSaving(false); }
  };

  // --- ASSIGN CLIENT LOGIC ---
  const handleOpenAssignModal = async (portNum) => {
    setAssignPortNumber(portNum);
    setIsAssignModalOpen(true);
    setSearchUnassigned('');
    try {
      const res = await axios.get('https://www.rps-mgmtools.online:16908/api/clients/dashboard', {
        headers: { Authorization: `Bearer ${getToken()}` }
      });
      const available = (res.data.clients || []).filter(c => (!c.nap_name || !c.port_number) && c.sub_status !== 'Terminated');
      setUnassignedClients(available);
    } catch (err) {
      console.error('Failed to load unassigned clients.', err);
    }
  };

  const handleAssignClient = async (clientId) => {
    setIsAssigning(true);
    try {
      await axios.put(`https://www.rps-mgmtools.online:16908/api/clients/${clientId}/assign-port`, {
        nap_id: selectedNap.id,
        port_number: assignPortNumber
      }, { headers: { Authorization: `Bearer ${getToken()}` } });
      
      setIsAssignModalOpen(false);
      handleSelectNap(selectedNap); // Refresh the port display
    } catch (err) {
      alert('Failed to assign client to port.');
    } finally {
      setIsAssigning(false);
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto mt-4 space-y-6 pb-20 p-4">
      
      {/* --- ENLARGED MAP SECTION (Increased to h-[500px]) --- */}
      <div className="bg-gray-800 border border-gray-700 rounded-2xl h-[600px] overflow-hidden relative shadow-2xl z-0">
        <MapContainer center={defaultCenter} zoom={15} style={{ height: '100%', width: '100%' }}>
          <TileLayer 
            attribution='&copy; Google Maps'
            url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}" 
          />
          {/* Render Connection Lines (Uplinks) */}
          {naps.map(nap => {
            if (nap.parent_id) {
              const parent = naps.find(n => n.id === nap.parent_id);
              if (parent) {
                return (
                  <Polyline 
                    key={`line-${nap.id}`}
                    positions={[
                      [parent.latitude, parent.longitude],
                      [nap.latitude, nap.longitude]
                    ]}
                    pathOptions={{ 
                      color: nap.node_type === 'NAP' ? '#3b82f6' : '#a855f7', 
                      weight: 2,
                      dashArray: '10, 10',
                      opacity: 0.5
                    }}
                  />
                );
              }
            }
            return null;
          })}

          {naps.map(nap => (
            <Marker 
              key={nap.id} 
              position={[nap.latitude, nap.longitude]} 
              icon={getIcon(nap.node_type)}
              eventHandlers={{ click: () => handleSelectNap(nap) }}
            >
              <Popup>
                <div className="text-gray-900 font-bold">{nap.name}</div>
                <div className="text-xs text-gray-600">{nap.total_ports} Ports</div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
        
        {/* Floating Action Button */}
        <button 
          onClick={() => {
            setIsEditMode(false);
            setFormData({ 
              name: '', 
              total_ports: 8, 
              notes: '', 
              node_type: 'NAP', 
              parent_id: '', 
              parent_port: '' 
            });
            setPickerPos(defaultCenter);
            setIsAddModalOpen(true);
          }} 
          className="absolute bottom-8 right-8 z-[400] bg-blue-600 text-white px-8 py-4 rounded-full font-bold shadow-2xl hover:bg-blue-700 transition-all transform hover:scale-105 flex items-center gap-2"
        >
          <span className="text-xl">📍</span> Register New NAP
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* --- LEFT: SCROLLABLE LIST --- */}
        <div className="bg-gray-800 p-6 rounded-2xl border border-gray-700 h-[600px] overflow-y-auto lg:col-span-1 shadow-lg">
          <h2 className="text-white font-bold mb-4 flex items-center gap-2 text-3xl">
            🗺️ Infrastructure
          </h2>
          <div className="relative mb-4">
            <input 
              type="text" 
              placeholder="Search NAP/Splitter..." 
              className="w-full bg-gray-900 border border-gray-700 rounded-xl p-3 pl-10 text-sm text-white outline-none focus:border-blue-500 shadow-inner"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            <span className="absolute left-3 top-3 text-gray-500">🔍</span>
          </div>
          <div className="space-y-3">
            {filteredNaps.map(nap => (
              <div 
                key={nap.id} 
                onClick={() => handleSelectNap(nap)} 
                className={`p-4 rounded-xl border cursor-pointer transition-all ${selectedNap?.id === nap.id ? 'bg-blue-600/20 border-blue-500 shadow-[0_0_15px_rgba(59,130,246,0.2)]' : 'bg-gray-900 border-gray-700 hover:border-gray-500'}`}
              >
                <p className="text-white font-semibold">{nap.name}</p>
                <div className="flex justify-between mt-1">
                   <span className="text-[10px] text-gray-500 font-mono">ID: {nap.id}</span>
                   <span className="text-[10px] bg-gray-800 px-2 py-0.5 rounded text-gray-400">{nap.total_ports} Ports</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* --- RIGHT: PORT VISUALS & DATA --- */}
        <div className="bg-gray-800 p-8 rounded-2xl border border-gray-700 lg:col-span-3 min-h-[600px] shadow-lg">
          {selectedNap ? (
            <>
          <div className="flex justify-between items-start border-b border-gray-700 pb-6 mb-6">
  <div>
    <h2 className="text-4xl font-black text-white mb-1">{selectedNap.name}</h2>
    <div className="flex items-center gap-3">
      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${selectedNap.node_type === 'SPLITTER' ? 'bg-purple-900/30 text-purple-400 border-purple-500/50' : 'bg-blue-900/30 text-blue-400 border-blue-500/50'}`}>
        {selectedNap.node_type}
      </span>
      <p className="text-gray-500 text-sm font-mono">{selectedNap.latitude}, {selectedNap.longitude}</p>
    </div>
    {selectedNap.parent_name && (
      <p className="text-emerald-400 text-xs mt-2 font-bold">🛰️ UPLINK: {selectedNap.parent_name} (Port {selectedNap.parent_port})</p>
    )}
  </div>
  <div className="flex flex-col items-end gap-3">
    <div className="flex gap-2">
    <button 
      onClick={handleEditClick}
      className="px-4 py-2 bg-blue-900/20 border border-blue-500/50 text-blue-400 rounded-lg text-xs font-bold hover:bg-blue-600 hover:text-white transition-all"
    >
      ✏️ Edit Box Info
    </button>
    <button 
      onClick={() => handleDeleteNap(selectedNap.id)}
      className="px-4 py-2 bg-red-900/20 border border-red-500/50 text-red-500 rounded-lg text-xs font-bold hover:bg-red-600 hover:text-white transition-all"
    >
      🗑️ Delete Box
    </button>
    </div>
    <div className="text-right">
       <p className="text-gray-400 text-xs uppercase tracking-widest">Description</p>
       <p className="text-white italic text-sm">{selectedNap.notes || 'No notes'}</p>
    </div>
  </div>
</div>
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-gray-400 font-bold uppercase text-xs tracking-widest">Hardware Port Mapping</h3>
                <div className="flex gap-4">
                  <span className="flex items-center gap-1 text-[10px] text-blue-400"><span className="w-2 h-2 bg-blue-500 rounded-full"></span> Feeder</span>
                  <span className="flex items-center gap-1 text-[10px] text-indigo-400"><span className="w-2 h-2 bg-indigo-500 rounded-full"></span> Backbone</span>
                  <span className="flex items-center gap-1 text-[10px] text-emerald-400"><span className="w-2 h-2 bg-emerald-500 rounded-full"></span> Distribution</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-4">
                {/* 1. VISUAL UPLINK (IN) PORT */}
                <div className="p-4 border-2 border-dashed border-blue-500/30 bg-blue-900/10 rounded-xl text-center opacity-80">
                  <p className="text-[10px] font-black mb-1 text-blue-400 italic">INCOMING</p>
                  <p className="text-[10px] text-white font-medium uppercase leading-tight">
                    {selectedNap.parent_name ? `FROM ${selectedNap.parent_name}` : 'ROOT'}
                  </p>
                </div>

                {/* 2. VISUAL EXPRESS (OUT) PORT - Designated as Port 0 */}
                {selectedNap.node_type !== 'SPLITTER' && (() => {
                  const expressLink = naps.find(n => n.parent_id === selectedNap.id && n.parent_port === 0);
                  return (
                    <div className={`p-4 border-2 border-dashed rounded-xl text-center transition-all ${expressLink ? 'border-indigo-500 bg-indigo-900/20' : 'border-gray-700 bg-gray-900/50'}`}>
                      <p className={`text-[10px] font-black mb-1 ${expressLink ? 'text-indigo-400' : 'text-gray-500'}`}>EXPRESS OUT</p>
                      <p className="text-[10px] text-white font-medium uppercase leading-tight">{expressLink ? `TO ${expressLink.name}` : 'LOOP'}</p>
                    </div>
                  );
                })()}

                {/* 3. DYNAMIC DROP PORTS */}
                {Array.from({ length: selectedNap.total_ports }, (_, i) => {
                  const portNum = i + 1;
                  const conn = portData.find(p => p.port_number === portNum);
                  // Check if this port is occupied by another NAP/Splitter
                  const infraDownlink = naps.find(n => n.parent_id === selectedNap.id && n.parent_port === portNum);

                  const isTerminated = conn?.status === 'Terminated';

                  return (
                    <div key={portNum} 
                      onClick={() => { if (!infraDownlink && !conn) handleOpenAssignModal(portNum); }}
                      className={`relative group p-4 border-2 rounded-xl text-center transition-all ${infraDownlink ? 'border-indigo-500 bg-indigo-900/20 shadow-[0_0_10px_rgba(99,102,241,0.3)]' :
                      !conn ? 'border-emerald-500/30 bg-emerald-900/10 cursor-pointer hover:bg-emerald-800/30 shadow-[0_0_15px_rgba(16,185,129,0)] hover:shadow-[0_0_15px_rgba(16,185,129,0.3)] hover:-translate-y-1' : 
                      isTerminated ? 'border-gray-600 bg-gray-800/50' : 
                      'border-red-500/30 bg-red-900/10'
                    }`}>
                      <p className={`text-xs font-black mb-1 ${
                        infraDownlink ? 'text-indigo-400' :
                        !conn ? 'text-emerald-400' : 
                        isTerminated ? 'text-gray-500' : 
                        'text-red-400'
                      }`}>PORT {portNum}</p>

                      {infraDownlink ? (
                        <p className="text-[10px] font-bold text-white uppercase leading-tight cursor-default" title={`Downlink to ${infraDownlink.name}`}>
                          🔗 {infraDownlink.name}
                        </p>
                      ) : conn ? (
                        <Link 
                          to={`/admin/client/${conn.client_id || conn.id}`}
                          className={`text-[10px] font-medium block leading-tight hover:underline transition-colors ${isTerminated ? 'text-gray-500 line-through hover:text-gray-300' : 'text-blue-400 hover:text-blue-300'}`}
                          title="View Client Profile"
                        >
                          {conn.first_name} {conn.last_name}
                        </Link>
                      ) : (
                        <>
                          <p className="text-[10px] font-medium text-white">AVAILABLE</p>
                          <p className="text-[8px] text-emerald-400 opacity-0 group-hover:opacity-100 transition-opacity mt-1">CLICK TO ASSIGN</p>
                        </>
                      )}
                      {conn && (
                         <div className={`absolute -top-2 left-1/2 -translate-x-1/2 text-[9px] text-white px-2 py-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity ${isTerminated ? 'bg-gray-600' : 'bg-red-600'}`}>
                            {isTerminated ? 'TERMINATED' : 'OCCUPIED'}
                         </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-gray-500 text-center">
              <div className="text-6xl mb-4 opacity-20">📡</div>
              <p className="text-xl font-medium">Select a NAP box to scan ports</p>
              <p className="text-sm text-gray-600 mt-2">Click a pin on the map or an item from the list.</p>
            </div>
          )}
        </div>
      </div>

      {/* --- ADD MODAL (Enhanced Picker) --- */}
      {isAddModalOpen && (
        <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-[1000] p-4 backdrop-blur-sm">
          <div className="bg-gray-800 p-8 rounded-3xl border border-gray-700 max-w-4xl w-full shadow-2xl">
            <h2 className="text-2xl font-bold text-white mb-6">{isEditMode ? `Edit Infrastructure: ${selectedNap.name}` : 'Deploy New Infrastructure'}</h2>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Location Picker Map */}
              <div className="h-80 bg-gray-900 rounded-2xl border border-gray-700 overflow-hidden relative shadow-inner">
                <MapContainer center={defaultCenter} zoom={16} style={{ height: '100%' }}>
                  <TileLayer 
                    attribution='&copy; Google Maps'
                    url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}" 
                  />
                  <LocationPicker position={pickerPos} setPosition={setPickerPos} />
                </MapContainer>
                <div className="absolute bottom-2 left-2 right-2 bg-black/60 p-2 rounded text-[10px] text-gray-300 text-center z-[500] pointer-events-none">
                   Click map or drag pin to set exact coordinates
                </div>
              </div>

              {/* Form Side */}
              <form onSubmit={handleSubmitNap} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] text-gray-500 uppercase font-bold mb-1">Node Type</label>
                    <select className="w-full p-3 bg-gray-900 border border-gray-700 text-white rounded-xl outline-none" value={formData.node_type} onChange={e => setFormData({...formData, node_type: e.target.value})}>
                      <option value="NAP">Distribution NAP</option>
                      <option value="SPLITTER">FBT / Splitter</option>
                      <option value="OLT">Core OLT</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-500 uppercase font-bold mb-1">Name / Identifier</label>
                    <input type="text" placeholder="e.g., NAP-01-A" className="w-full p-3 bg-gray-900 border border-gray-700 text-white rounded-xl outline-none" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} required />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] text-gray-500 uppercase font-bold mb-1">Uplink Source (Parent)</label>
                    <select className="w-full p-3 bg-gray-900 border border-gray-700 text-white rounded-xl outline-none" value={formData.parent_id} onChange={e => setFormData({...formData, parent_id: e.target.value})}>
                      <option value="">-- No Parent (Root) --</option>
                      {naps.map(n => (
                        <option key={n.id} value={n.id} disabled={isEditMode && n.id === selectedNap.id}>{n.name} ({n.node_type})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-500 uppercase font-bold mb-1">Source Port (Select Available)</label>
                    <select 
                      className="w-full p-3 bg-gray-900 border border-gray-700 text-white rounded-xl outline-none disabled:opacity-50" 
                      value={formData.parent_port} 
                      onChange={e => setFormData({...formData, parent_port: e.target.value})}
                      disabled={!formData.parent_id}
                    >
                      <option value="">-- Choose Port --</option>
                      {(() => {
                        const parentNode = naps.find(n => n.id === parseInt(formData.parent_id));
                        if (!parentNode) return null;
                        const isSplitter = parentNode.node_type === 'SPLITTER';
                        const isExpressOccupied = naps.some(n => n.parent_id === parentNode.id && n.parent_port === 0);
                        
                        return (
                          <>
                            {!isSplitter && (
                              <>
                                <option value={0} disabled={isExpressOccupied}>
                                  Port 0: Express / Loop Out {isExpressOccupied ? '(Occupied)' : '(Available - Recommended)'}
                                </option>
                                <hr className="border-gray-700 my-1" />
                              </>
                            )}
                            {Array.from({ length: parentNode.total_ports }, (_, i) => {
                          const pNum = i + 1;
                          const isSubscribed = parentPorts.some(p => p.port_number === pNum);
                          const isInfra = naps.some(n => n.parent_id === parentNode.id && n.parent_port === pNum);
                          return (
                            <option key={pNum} value={pNum} disabled={isSubscribed || isInfra}>
                              Port {pNum} {isSubscribed ? '(User)' : isInfra ? '(Infra)' : '(Available)'}
                            </option>
                          );
                            })}
                          </>
                        );
                      })()}
                    </select>
                  </div>
                </div>
                
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-gray-900 p-3 rounded-xl border border-gray-700">
                    <p className="text-[9px] text-gray-500 font-bold uppercase">Latitude</p>
                    <p className="text-sm font-mono text-blue-400">{Number(pickerPos[0]).toFixed(6)}</p>
                  </div>
                  <div className="bg-gray-900 p-3 rounded-xl border border-gray-700">
                    <p className="text-[9px] text-gray-500 font-bold uppercase">Longitude</p>
                    <p className="text-sm font-mono text-blue-400">{Number(pickerPos[1]).toFixed(6)}</p>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] text-gray-500 uppercase font-bold mb-1">Splitter Capacity</label>
                  <select 
                    className="w-full p-3 bg-gray-900 border border-gray-700 text-white rounded-xl focus:ring-2 focus:ring-blue-500 outline-none disabled:opacity-50" 
                    value={formData.total_ports} 
                    onChange={e => setFormData({...formData, total_ports: parseInt(e.target.value)})}
                    disabled={isEditMode}
                  >
                    <option value={1}>1 Port (Direct Drop)</option>
                    <option value={2}>2 Port Splitter</option>
                    <option value={4}>4 Port Splitter</option>
                    <option value={8}>8 Port Splitter</option>
                    <option value={16}>16 Port Splitter</option>
                    <option value={32}>32 Port Splitter</option>
                    <option value={64}>64 Port (High-Density OLT)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] text-gray-500 uppercase font-bold mb-1">Landmark / Installation Notes</label>
                  <textarea placeholder="e.g., Near the mango tree, high mounting" className="w-full p-3 bg-gray-900 border border-gray-700 text-white rounded-xl h-24 focus:ring-2 focus:ring-blue-500 outline-none resize-none" value={formData.notes} onChange={e => setFormData({...formData, notes: e.target.value})} />
                </div>

                <div className="flex justify-end items-center gap-4 pt-4">
                  <button type="button" onClick={() => { setIsAddModalOpen(false); setIsEditMode(false); }} className="text-gray-400 font-bold hover:text-white transition-colors">Discard</button>
                  <button 
                    type="submit" 
                    disabled={isSaving}
                    className="bg-blue-600 text-white px-8 py-3 rounded-xl font-bold shadow-lg hover:bg-blue-700 transition-all disabled:opacity-50"
                  >
                    {isSaving ? 'Processing...' : isEditMode ? 'Update Infrastructure' : 'Save & Deploy'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* --- QUICK ASSIGN PORT MODAL --- */}
      {isAssignModalOpen && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[1100] p-4 backdrop-blur-sm">
           <div className="bg-gray-800 p-8 rounded-3xl border border-gray-700 max-w-lg w-full shadow-2xl flex flex-col max-h-[80vh]">
             <div className="flex justify-between items-center mb-2">
                <h2 className="text-2xl font-bold text-white">🔌 Assign Port {assignPortNumber}</h2>
                <button onClick={() => setIsAssignModalOpen(false)} className="text-gray-400 hover:text-white font-bold text-xl">✕</button>
             </div>
             <p className="text-gray-400 text-sm mb-6">Select an unassigned client for <strong className="text-white">{selectedNap?.name}</strong>.</p>
             
             <input 
                type="text" placeholder="Search clients..." 
                className="w-full bg-gray-900 border border-gray-700 rounded-xl p-4 text-white outline-none focus:border-emerald-500 mb-4 shadow-inner"
                value={searchUnassigned} onChange={e => setSearchUnassigned(e.target.value)}
             />
             
             <div className="overflow-y-auto space-y-3 pr-2 flex-1">
                {unassignedClients.length === 0 ? (
                  <p className="text-center text-gray-500 py-8 italic">No unassigned clients found.</p>
                ) : (
                  unassignedClients.filter(c => `${c.first_name} ${c.last_name} ${c.pppoe_username}`.toLowerCase().includes(searchUnassigned.toLowerCase())).map(c => (
                    <div key={c.client_id} className="flex justify-between items-center bg-gray-900/50 p-4 rounded-xl border border-gray-700 hover:border-emerald-500/50 transition-colors group">
                      <div>
                        <p className="text-white font-bold text-lg">{c.first_name} {c.last_name}</p>
                        <p className="text-emerald-400/80 text-xs font-mono">{c.pppoe_username}</p>
                      </div>
                      <button onClick={() => handleAssignClient(c.client_id)} disabled={isAssigning} className="bg-emerald-600/20 text-emerald-400 border border-emerald-500/50 hover:bg-emerald-600 hover:text-white px-5 py-2 rounded-lg text-sm font-bold disabled:opacity-50 transition-all group-hover:shadow-[0_0_10px_rgba(16,185,129,0.3)]">
                        {isAssigning ? '...' : 'Assign'}
                      </button>
                    </div>
                  ))
                )}
             </div>
           </div>
        </div>
      )}

    </div>
  );
}