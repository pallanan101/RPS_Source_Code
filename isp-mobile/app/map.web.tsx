import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, Modal, TextInput, ScrollView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { useRouter } from 'expo-router';
// --- LEAFLET IMPORTS ---
import { MapContainer, TileLayer, Marker, Popup, useMapEvents, Polyline } from 'react-leaflet';
import L from 'leaflet';

if (typeof document !== 'undefined') {
  const styleId = 'leaflet-css';
  if (!document.getElementById(styleId)) {
    const link = document.createElement('link');
    link.id = styleId;
    link.rel = 'stylesheet';
    link.href = 'https://unpkg.com/leaflet@1.7.1/dist/leaflet.css';
    document.head.appendChild(link);
  }
}

// --- LEAFLET ICON FIX ---
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

// --- HELPER COMPONENT: CLICK TO PICK LOCATION ---
function LocationPicker({ position, setPosition }: { position: [number, number], setPosition: (pos: [number, number]) => void }) {
  useMapEvents({
    click(e) {
      setPosition([e.latlng.lat, e.latlng.lng]);
    },
  });
  return position ? (
    <Marker 
      position={position} 
      draggable={true} 
      eventHandlers={{ dragend: (e) => { const newPos = e.target.getLatLng(); setPosition([newPos.lat, newPos.lng]); } }} 
    />
  ) : null;
}

const API_URL = 'https://www.rps-mgmtools.online:16908';
const DEFAULT_CENTER: [number, number] = [15.36073, 120.9015];

export default function MapScreenWeb() {
  const router = useRouter();
  const [naps, setNaps] = useState<any[]>([]);
  const [selectedNap, setSelectedNap] = useState<any>(null);
  const [portData, setPortData] = useState<any[]>([]);
  const [parentPortsForEdit, setParentPortsForEdit] = useState<any[]>([]);
  
  const [isAddMode, setIsAddMode] = useState(false);
  const [formData, setFormData] = useState({ name: '', total_ports: 8, notes: '', node_type: 'NAP', parent_id: '', parent_port: '' });
  const [isEditNapModalOpen, setIsEditNapModalOpen] = useState(false);
  const [editNapForm, setEditNapForm] = useState<any>({});
  const [pickerPos, setPickerPos] = useState<[number, number]>(DEFAULT_CENTER);

  const fetchNaps = async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/network/naps`, { headers: { Authorization: `Bearer ${token}` } });
      setNaps(res.data);
    } catch (err) { console.error(err); }
  };

  useEffect(() => { fetchNaps(); }, []);

  const fetchParentPortsForEdit = async (parentId: any) => {
    if (!parentId) { setParentPortsForEdit([]); return; }
    try {
      const token = await AsyncStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/network/naps/${parentId}/ports`, { headers: { Authorization: `Bearer ${token}` } });
      setParentPortsForEdit(res.data);
    } catch (e) { console.error("Parent Ports load failed"); }
  };

  // --- HARDWARE-ACCURATE DEFAULTING (Add Mode) ---
  useEffect(() => {
    if (!formData.parent_id) {
      if (formData.parent_port !== '') setFormData(prev => ({ ...prev, parent_port: '' }));
      return;
    }
    const parentNode = naps.find(n => n.id === parseInt(formData.parent_id));
    if (parentNode && parentPortsForEdit) {
      const isSplitter = parentNode.node_type === 'SPLITTER';
      const isExpressOccupied = naps.some(n => n.parent_id === parentNode.id && n.parent_port === 0);
      if (!isSplitter && !isExpressOccupied) {
        if (formData.parent_port !== '0') setFormData(prev => ({ ...prev, parent_port: '0' }));
      } else {
        const firstFree = Array.from({ length: parentNode.total_ports }, (_, i) => i + 1)
          .find(p => !parentPortsForEdit.some(sp => sp.port_number === p) && !naps.some(infra => infra.parent_id === parentNode.id && infra.parent_port === p));
        const freeStr = firstFree ? String(firstFree) : '';
        if (formData.parent_port === '' && freeStr !== '') setFormData(prev => ({ ...prev, parent_port: freeStr }));
      }
    }
  }, [formData.parent_id, parentPortsForEdit, naps]);

  // --- HARDWARE-ACCURATE DEFAULTING (Edit Mode) ---
  useEffect(() => {
    if (!editNapForm.parent_id) return;
    const parentNode = naps.find(n => n.id === parseInt(editNapForm.parent_id));
    if (parentNode && parentPortsForEdit && editNapForm.parent_port === '') {
      const isSplitter = parentNode.node_type === 'SPLITTER';
      const isExpressOccupied = naps.some(n => n.parent_id === parentNode.id && n.parent_port === 0 && n.id !== editNapForm.id);
      if (!isSplitter && !isExpressOccupied) {
        setEditNapForm((prev: any) => ({ ...prev, parent_port: '0' }));
      } else {
        const firstFree = Array.from({ length: parentNode.total_ports }, (_, i) => i + 1)
          .find(p => !parentPortsForEdit.some(sp => sp.port_number === p) && !naps.some(infra => infra.parent_id === parentNode.id && infra.parent_port === p && infra.id !== editNapForm.id));
        if (firstFree) setEditNapForm((prev: any) => ({ ...prev, parent_port: String(firstFree) }));
      }
    }
  }, [editNapForm.parent_id, parentPortsForEdit, naps]);

  const handleSelectNap = async (nap: any) => {
    setSelectedNap(nap);
    try {
      const token = await AsyncStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/network/naps/${nap.id}/ports`, { headers: { Authorization: `Bearer ${token}` } });
      setPortData(res.data);
    } catch (err) { console.error(err); }
  };

  const getIcon = (nodeType: string) => {
    let color = 'red'; // Default NAP
    if (nodeType === 'SPLITTER') color = 'purple';
    if (nodeType === 'OLT') color = 'gold';
  
    return new L.Icon({
      iconRetinaUrl: `https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-${color}.png`,
      iconUrl: `https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-${color}.png`,
      shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
      shadowSize: [41, 41]
    });
  };

  const handleOpenEditNapModal = (nap: any) => {
    setEditNapForm({
      id: nap.id, name: nap.name, total_ports: nap.total_ports, notes: nap.notes,
      node_type: nap.node_type, parent_id: String(nap.parent_id || ''), parent_port: String(nap.parent_port || '')
    });
    fetchParentPortsForEdit(nap.parent_id);
    setPickerPos([parseFloat(nap.latitude), parseFloat(nap.longitude)]);
    setIsEditNapModalOpen(true);
  };



  const handleAddNap = async () => {
    if (!formData.name) return window.alert('Name is required.');
    try {
      const token = await AsyncStorage.getItem('token');
      await axios.post(`${API_URL}/api/network/add-nap`, {
        ...formData, latitude: pickerPos[0], longitude: pickerPos[1]
      }, { headers: { Authorization: `Bearer ${token}` } });
      
      setIsAddMode(false);
      setFormData({ name: '', total_ports: 8, notes: '', node_type: 'NAP', parent_id: '', parent_port: '' });
      setPickerPos(DEFAULT_CENTER);
      fetchNaps();
      window.alert('Infrastructure deployed.');
    } catch (err) { window.alert("Failed to save NAP box"); }
  };

  const handleEditNap = async () => {
    if (!editNapForm.name) return window.alert('Name is required.');
    try {
      const token = await AsyncStorage.getItem('token');
      await axios.put(`${API_URL}/api/network/naps/${editNapForm.id}`, {
        name: editNapForm.name,
        total_ports: editNapForm.total_ports,
        notes: editNapForm.notes,
        node_type: editNapForm.node_type,
        parent_id: editNapForm.parent_id ? parseInt(editNapForm.parent_id) : null,
        parent_port: editNapForm.parent_port ? parseInt(editNapForm.parent_port) : null,
        latitude: pickerPos[0], longitude: pickerPos[1]
      }, { headers: { Authorization: `Bearer ${token}` } });
      setIsEditNapModalOpen(false);
      setSelectedNap(null);
      fetchNaps();
    } catch (err) { window.alert("Failed to save NAP box"); }
  };

  const handleDeleteNap = async (id: number) => {
    if (!window.confirm("Delete this NAP Box permanently?")) return;
    try {
      const token = await AsyncStorage.getItem('token');
      await axios.delete(`${API_URL}/api/network/naps/${id}`, { headers: { Authorization: `Bearer ${token}` } });
      setSelectedNap(null);
      fetchNaps();
    } catch (err: any) { window.alert(err?.response?.data?.error || 'Failed to delete NAP.'); }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={{ padding: 20, borderBottomWidth: 1, borderBottomColor: '#374151', backgroundColor: '#1f2937' }}>
        <Text style={{ fontSize: 24, fontWeight: 'bold', color: '#ffffff' }}>🗺️ Infrastructure</Text>
        <Text style={{ fontSize: 14, color: '#9ca3af', marginTop: 4 }}>Select a NAP box below to inspect ports.</Text>
      </View>

      {/* Interactive Web-Native Leaflet Map */}
      <View style={{ width: '100%', height: 350, backgroundColor: '#374151', borderBottomWidth: 1, borderBottomColor: '#1f2937', zIndex: 0 }}>
        <MapContainer center={DEFAULT_CENTER} zoom={15} style={{ height: '100%', width: '100%' }}>
          <TileLayer 
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" 
          />
          {/* Polylines for Uplinks */}
          {naps.map(nap => {
            if (nap.parent_id && nap.latitude && nap.longitude) {
              const parent = naps.find(n => n.id === nap.parent_id);
              if (parent && parent.latitude && parent.longitude) {
                return (
                  <Polyline 
                    key={`line-${nap.id}`}
                    positions={[[parseFloat(parent.latitude), parseFloat(parent.longitude)], [parseFloat(nap.latitude), parseFloat(nap.longitude)]]}
                    pathOptions={{ color: '#3b82f6', weight: 2, dashArray: '10, 10', opacity: 0.5 }}
                  />
                );
              }
            }
            return null;
          })}
          {!isAddMode && naps.filter(n => n.latitude && n.longitude && !isNaN(parseFloat(n.latitude)) && !isNaN(parseFloat(n.longitude))).map(nap => (
            <Marker key={nap.id} position={[parseFloat(nap.latitude), parseFloat(nap.longitude)]} icon={getIcon(nap.node_type)} eventHandlers={{ click: () => handleSelectNap(nap) }}>
              <Popup>
                <div style={{ color: '#111827', fontWeight: 'bold', fontSize: '14px', fontFamily: 'sans-serif' }}>{nap.name}</div>
                <div style={{ fontSize: '12px', color: '#4b5563', fontFamily: 'sans-serif' }}>{nap.node_type} • {nap.total_ports} Ports</div>
              </Popup>
            </Marker>
          ))}
          {isAddMode && <LocationPicker position={pickerPos} setPosition={setPickerPos} />}
        </MapContainer>
      </View>

      <ScrollView style={{ padding: 16 }}>
         {naps.map(nap => (
            <TouchableOpacity key={nap.id} style={styles.card} onPress={() => handleSelectNap(nap)}>
               <Text style={styles.cardTitle}>{nap.name}</Text>
               <Text style={{color: '#9ca3af', fontSize: 12}}>{nap.total_ports} Ports • {nap.notes || 'No notes'}</Text>
            </TouchableOpacity>
         ))}
      </ScrollView>

      {!isAddMode && !selectedNap && (
        <TouchableOpacity style={styles.fab} onPress={() => setIsAddMode(true)}>
          <Text style={styles.fabText}>📍 Deploy New NAP</Text>
        </TouchableOpacity>
      )}

      {isAddMode && (
        <View style={styles.bottomSheet}>
          <Text style={styles.sheetTitle}>📍 Register NAP Box</Text>
          <ScrollView>
            <View style={styles.group}>
              <Text style={styles.label}>Node Type</Text>
              <View style={styles.chipContainer}>
                {['OLT', 'SPLITTER', 'NAP'].map(type => (
                  <TouchableOpacity key={type} onPress={() => setFormData({...formData, node_type: type})} style={[styles.chip, formData.node_type === type && styles.chipActive]}>
                    <Text style={[styles.chipText, formData.node_type === type && styles.chipTextActive]}>{type}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <TextInput style={styles.input} placeholder="Name / Identifier (e.g., NAP-01-A)" placeholderTextColor="#6b7280" value={formData.name} onChangeText={t => setFormData({...formData, name: t})} />
            
            <View style={styles.group}>
              <Text style={styles.label}>Splitter Capacity (Ports)</Text>
              <View style={styles.chipContainer}>
                {[1, 2, 4, 8, 16, 32, 64].map(portCount => (
                  <TouchableOpacity key={portCount} onPress={() => setFormData({...formData, total_ports: portCount})} style={[styles.chip, formData.total_ports === portCount && styles.chipActive]}>
                    <Text style={[styles.chipText, formData.total_ports === portCount && styles.chipTextActive]}>{portCount}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={styles.group}>
              <Text style={styles.label}>Uplink Source (Parent)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom: 10}}>
                <TouchableOpacity onPress={() => { setFormData({...formData, parent_id: '', parent_port: ''}); setParentPortsForEdit([]); }} style={[styles.chip, !formData.parent_id && styles.chipActive]}>
                  <Text style={[styles.chipText, !formData.parent_id && styles.chipTextActive]}>-- No Parent (Root) --</Text>
                </TouchableOpacity>
                {naps.map(n => (
                  <TouchableOpacity key={n.id} onPress={() => { setFormData({...formData, parent_id: String(n.id), parent_port: ''}); fetchParentPortsForEdit(n.id); }} style={[styles.chip, formData.parent_id === String(n.id) && styles.chipActive]}>
                    <Text style={[styles.chipText, formData.parent_id === String(n.id) && styles.chipTextActive]}>{n.name} ({n.node_type})</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            {formData.parent_id && (
              <View style={styles.group}>
                <Text style={styles.label}>Source Port (Select Available)</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {(() => {
                    const parentNode = naps.find(n => n.id === parseInt(formData.parent_id));
                    if (!parentNode) return null;
                    const isSplitter = parentNode.node_type === 'SPLITTER';
                    const isExpressOccupied = naps.some(n => n.parent_id === parentNode.id && n.parent_port === 0);
                    
                    const portsToRender = [];
                    if (!isSplitter) {
                      const label = `Express / Loop Out${isExpressOccupied ? ' (Used)' : ''}`;
                      portsToRender.push({ num: 0, label, occupied: isExpressOccupied });
                    }
                    for (let i = 1; i <= parentNode.total_ports; i++) {
                      const isSubscribed = parentPortsForEdit.some(p => p.port_number === i); 
                      const isInfra = naps.some(n => n.parent_id === parentNode.id && n.parent_port === i);
                      const occupied = isSubscribed || isInfra;
                      const reason = isSubscribed ? ' (User)' : isInfra ? ' (Infra)' : '';
                      portsToRender.push({ num: i, label: `Port ${i}${reason}`, occupied });
                    }

                    return portsToRender.map(p => (
                      <TouchableOpacity key={p.num} onPress={() => setFormData({...formData, parent_port: String(p.num)})} disabled={p.occupied} style={[styles.chip, formData.parent_port === String(p.num) && styles.chipActive, p.occupied && styles.chipDisabled]}>
                        <Text style={[styles.chipText, formData.parent_port === String(p.num) && styles.chipTextActive, p.occupied && styles.chipTextDisabled]}>{p.label}</Text>
                      </TouchableOpacity>
                    ));
                  })()}
                </ScrollView>
              </View>
            )}
            <TextInput style={styles.input} placeholder="Notes / Landmark" placeholderTextColor="#6b7280" value={formData.notes} onChangeText={t => setFormData({...formData, notes: t})} />
          </ScrollView>
          <View style={{flexDirection: 'row', gap: 10}}>
            <View style={[styles.input, {flex: 1, justifyContent: 'center'}]}><Text style={{color: '#60a5fa', fontSize: 12, fontFamily: 'monospace'}}>Lat: {pickerPos[0].toFixed(6)}</Text></View>
            <View style={[styles.input, {flex: 1, justifyContent: 'center'}]}><Text style={{color: '#60a5fa', fontSize: 12, fontFamily: 'monospace'}}>Lng: {pickerPos[1].toFixed(6)}</Text></View>
          </View>
          <Text style={{color: '#9ca3af', fontSize: 10, textAlign: 'center', marginBottom: 12}}>Click on the map or drag the pin to set exact location.</Text>

          <View style={{flexDirection: 'row', gap: 10}}>
            <TouchableOpacity style={[styles.btn, {flex: 1, backgroundColor: '#374151'}]} onPress={() => setIsAddMode(false)}><Text style={styles.btnText}>Cancel</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.btn, {flex: 1, backgroundColor: '#2563eb'}]} onPress={handleAddNap}><Text style={styles.btnText}>Save Box</Text></TouchableOpacity>
          </View>
        </View>
      )}

      <Modal visible={!!selectedNap} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {selectedNap && (
              <>
                <View style={{flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start'}}>
                  <View style={{flex: 1}}>
                    <Text style={styles.modalTitle}>{selectedNap.name}</Text>
                    <Text style={{color: '#d1d5db', fontSize: 12, marginBottom: 4}}>{selectedNap.node_type}</Text>
                    <Text style={{color: '#60a5fa', fontSize: 10, fontFamily: 'monospace'}}>{selectedNap.latitude}, {selectedNap.longitude}</Text>
                    {selectedNap.parent_name && <Text style={{color: '#34d399', fontSize: 10, marginTop: 4}}>Uplink: {selectedNap.parent_name} (Port {selectedNap.parent_port})</Text>}
                  </View>
                  <TouchableOpacity onPress={() => setSelectedNap(null)} style={styles.closeBtn}><Text style={{color: '#fff', fontWeight: 'bold'}}>✕</Text></TouchableOpacity>
                  <TouchableOpacity onPress={() => handleOpenEditNapModal(selectedNap)} style={[styles.closeBtn, {marginLeft: 10, backgroundColor: '#2563eb'}]}><Text style={{color: '#fff', fontWeight: 'bold'}}>✏️</Text></TouchableOpacity>
                </View>
                
                <Text style={{color: '#9ca3af', fontStyle: 'italic', marginVertical: 8, fontSize: 12}}>{selectedNap.notes || 'No landmark notes provided.'}</Text>

                <Text style={{color: '#d1d5db', fontWeight: 'bold', marginTop: 12, marginBottom: 8, textTransform: 'uppercase', fontSize: 10}}>Port Allocations ({selectedNap.total_ports})</Text>
                <ScrollView style={{maxHeight: 250}}>
                  <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 8}}>
                    {/* 0: EXPRESS OUT PORT (Visual Topology Parity) */}
                    {selectedNap.node_type !== 'SPLITTER' && (() => {
                      const expressConn = naps.find(n => n.parent_id === selectedNap.id && n.parent_port === 0);
                      return (
                        <TouchableOpacity 
                          disabled={true}
                          style={[styles.portCard, expressConn ? { backgroundColor: 'rgba(99, 102, 241, 0.2)', borderColor: '#6366f1' } : { backgroundColor: 'rgba(55, 65, 81, 0.3)', borderColor: '#374151' }]}
                        >
                          <Text style={[styles.portNumber, { color: expressConn ? '#818cf8' : '#9ca3af' }]}>P0</Text>
                          <Text style={{fontSize: 7, color: expressConn ? '#818cf8' : '#9ca3af', fontWeight: 'bold'}}>{expressConn ? 'EXPRESS OUT' : 'LOOP'}</Text>
                          {expressConn && <Text style={styles.portUser}>{expressConn.name}</Text>}
                        </TouchableOpacity>
                      );
                    })()}
                    {Array.from({ length: parseInt(selectedNap.total_ports) || 8 }, (_, i) => {
                      const portNum = i + 1;
                      const conn = portData.find(p => p.port_number === portNum);
                      const isTerminated = conn?.sub_status === 'Terminated';
                      const isInfraDownlink = naps.some(n => n.parent_id === selectedNap.id && n.parent_port === portNum);

                      return (
                        <TouchableOpacity 
                          key={portNum} 
                          disabled={!conn}
                          onPress={() => router.push(`/client/${conn.client_id || conn.id}`)}
                          style={[styles.portCard, conn ? (isTerminated ? styles.portCardTerminated : styles.portCardUsed) : styles.portCardFree]}
                        >
                          <Text style={[styles.portNumber, isInfraDownlink ? {color: '#818cf8'} : !conn ? {color: '#34d399'} : {color: '#f87171'}]}>P{portNum}</Text>
                          <Text style={{fontSize: 7, color: isInfraDownlink ? '#818cf8' : !conn ? '#34d399' : '#f87171', fontWeight: 'bold'}}>{isInfraDownlink ? 'INFRA' : !conn ? 'FREE' : 'CLIENT'}</Text>
                          {conn && <Text style={[styles.portUser, isTerminated && {textDecorationLine: 'line-through'}]}>{`${conn.first_name} ${conn.last_name || ''}`}</Text>}
                          {isInfraDownlink && <Text style={styles.portUser}>{naps.find(n => n.parent_id === selectedNap.id && n.parent_port === portNum)?.name}</Text>}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>

                <TouchableOpacity style={{marginTop: 20, alignItems: 'center'}} onPress={() => handleDeleteNap(selectedNap.id)}>
                  <Text style={{color: '#ef4444', fontWeight: 'bold', fontSize: 12}}>🗑️ Delete Box</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Edit NAP Modal (Web) */}
      <Modal visible={isEditNapModalOpen} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <ScrollView>
              <Text style={styles.sheetTitle}>✏️ Edit NAP Box</Text>
              <TextInput style={styles.input} placeholder="Name / Identifier" placeholderTextColor="#6b7280" value={editNapForm.name} onChangeText={t => setEditNapForm({...editNapForm, name: t})} />
              <TextInput style={styles.input} placeholder="Notes / Landmark" placeholderTextColor="#6b7280" value={editNapForm.notes} onChangeText={t => setEditNapForm({...editNapForm, notes: t})} />
              
              <View style={styles.group}>
                <Text style={styles.label}>Node Type</Text>
                <View style={styles.chipContainer}>
                  {['OLT', 'SPLITTER', 'NAP'].map(type => (
                    <TouchableOpacity key={type} onPress={() => setEditNapForm({...editNapForm, node_type: type})} style={[styles.chip, editNapForm.node_type === type && styles.chipActive]}>
                      <Text style={[styles.chipText, editNapForm.node_type === type && styles.chipTextActive]}>{type}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.group}>
                <Text style={styles.label}>Splitter Capacity (Ports)</Text>
                <View style={styles.chipContainer}>
                  {[1, 2, 4, 8, 16, 32, 64].map(portCount => (
                    <TouchableOpacity key={portCount} onPress={() => setEditNapForm({...editNapForm, total_ports: portCount})} style={[styles.chip, editNapForm.total_ports === portCount && styles.chipActive]}>
                      <Text style={[styles.chipText, editNapForm.total_ports === portCount && styles.chipTextActive]}>{portCount}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.group}>
                <Text style={styles.label}>Uplink Source (Parent)</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom: 10}}>
                  <TouchableOpacity onPress={() => { setEditNapForm({...editNapForm, parent_id: '', parent_port: ''}); setParentPortsForEdit([]); }} style={[styles.chip, !editNapForm.parent_id && styles.chipActive]}>
                    <Text style={[styles.chipText, !editNapForm.parent_id && styles.chipTextActive]}>-- No Parent (Root) --</Text>
                  </TouchableOpacity>
                  {naps.map(n => (
                    <TouchableOpacity key={n.id} onPress={() => { setEditNapForm({...editNapForm, parent_id: String(n.id), parent_port: ''}); fetchParentPortsForEdit(n.id); }} style={[styles.chip, editNapForm.parent_id === String(n.id) && styles.chipActive]}>
                      <Text style={[styles.chipText, editNapForm.parent_id === String(n.id) && styles.chipTextActive]}>{n.name} ({n.node_type})</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              {editNapForm.parent_id && (
                <View style={styles.group}>
                  <Text style={styles.label}>Source Port (Select Available)</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    {(() => {
                      const parentNode = naps.find(n => n.id === parseInt(editNapForm.parent_id));
                      if (!parentNode) return null;
                      const isSplitter = parentNode.node_type === 'SPLITTER';
                      const isExpressOccupied = naps.some(n => n.parent_id === parentNode.id && n.parent_port === 0 && n.id !== editNapForm.id); // Exclude current NAP
                      
                      const portsToRender = [];
                      if (!isSplitter) {
                        const label = `Express / Loop Out${isExpressOccupied ? ' (Used)' : ''}`;
                        portsToRender.push({ num: 0, label, occupied: isExpressOccupied });
                      }
                      for (let i = 1; i <= parentNode.total_ports; i++) {
                        const isSubscribed = parentPortsForEdit.some(p => p.port_number === i); 
                        const isInfra = naps.some(n => n.parent_id === parentNode.id && n.parent_port === i && n.id !== editNapForm.id); // Exclude current NAP
                        const occupied = isSubscribed || isInfra;
                        const reason = isSubscribed ? ' (User)' : isInfra ? ' (Infra)' : '';
                        portsToRender.push({ num: i, label: `Port ${i}${reason}`, occupied });
                      }

                      return portsToRender.map(p => (
                        <TouchableOpacity key={p.num} onPress={() => setEditNapForm({...editNapForm, parent_port: String(p.num)})} disabled={p.occupied} style={[styles.chip, editNapForm.parent_port === String(p.num) && styles.chipActive, p.occupied && styles.chipDisabled]}>
                          <Text style={[styles.chipText, editNapForm.parent_port === String(p.num) && styles.chipTextActive, p.occupied && styles.chipTextDisabled]}>{p.label}</Text>
                        </TouchableOpacity>
                      ));
                    })()}
                  </ScrollView>
                </View>
              )}
            </ScrollView>
            <View style={{flexDirection: 'row', gap: 10, marginTop: 20}}>
                <TouchableOpacity style={[styles.btn, {flex: 1, backgroundColor: '#374151'}]} onPress={() => setIsEditNapModalOpen(false)}><Text style={styles.btnText}>Cancel</Text></TouchableOpacity>
                <TouchableOpacity style={[styles.btn, {flex: 1, backgroundColor: '#2563eb'}]} onPress={handleEditNap}><Text style={styles.btnText}>Save Changes</Text></TouchableOpacity>
              </View>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111827' },
  card: { backgroundColor: '#1f2937', padding: 16, borderRadius: 12, marginBottom: 12, borderWidth: 1, borderColor: '#374151' },
  cardTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold', marginBottom: 4 },
  fab: { position: 'absolute', bottom: 30, alignSelf: 'center', backgroundColor: '#2563eb', paddingHorizontal: 24, paddingVertical: 16, borderRadius: 30, shadowColor: '#000', shadowOffset: {width: 0, height: 4}, shadowOpacity: 0.3, shadowRadius: 4, elevation: 8 },
  fabText: { color: '#ffffff', fontWeight: '900', fontSize: 16 },
  bottomSheet: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#1f2937', padding: 24, borderTopLeftRadius: 24, borderTopRightRadius: 24, shadowColor: '#000', shadowOffset: {width: 0, height: -4}, shadowOpacity: 0.5, shadowRadius: 10, elevation: 20, maxHeight: '80%' },
  sheetTitle: { fontSize: 20, fontWeight: 'bold', color: '#fff', marginBottom: 16 },
  input: { backgroundColor: '#111827', borderColor: '#374151', borderWidth: 1, color: '#fff', padding: 14, borderRadius: 12, marginBottom: 12 },
  btn: { padding: 16, borderRadius: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: 'bold' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#1f2937', padding: 24, borderTopLeftRadius: 24, borderTopRightRadius: 24, shadowColor: '#000', shadowOffset: {width: 0, height: -4}, shadowOpacity: 0.5, shadowRadius: 10, elevation: 20, maxHeight: '80%' },
  modalTitle: { fontSize: 24, fontWeight: '900', color: '#fff' },
  closeBtn: { backgroundColor: '#374151', width: 32, height: 32, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
  portCard: { width: '23%', aspectRatio: 1, borderWidth: 1, borderRadius: 8, justifyContent: 'center', alignItems: 'center', padding: 4 },
  portCardFree: { backgroundColor: 'rgba(16, 185, 129, 0.1)', borderColor: 'rgba(16, 185, 129, 0.3)' },
  portCardUsed: { backgroundColor: 'rgba(239, 68, 68, 0.1)', borderColor: 'rgba(239, 68, 68, 0.3)' },
  portCardTerminated: { backgroundColor: 'rgba(75, 85, 99, 0.3)', borderColor: '#4b5563' },
  portNumber: { fontSize: 12, fontWeight: '900', marginBottom: 2 },
  portUser: { color: '#ffffff', fontSize: 9, fontWeight: '600', textAlign: 'center' },
  label: { color: '#9ca3af', fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase', marginBottom: 8 },
  group: { marginBottom: 16 },
  chipContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, backgroundColor: '#111827', borderWidth: 1, borderColor: '#374151' },
  chipActive: { borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.2)' },
  chipText: { color: '#9ca3af', fontWeight: 'bold' },
  chipTextActive: { color: '#60a5fa' },
  chipDisabled: { opacity: 0.5, backgroundColor: '#374151', borderColor: '#4b5563' },
  chipTextDisabled: { color: '#6b7280' }
});