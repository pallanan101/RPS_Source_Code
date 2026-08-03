import React, { useState, useEffect, useCallback } from 'react';
import { StyleSheet, Text, View, ActivityIndicator, ScrollView, Platform, Linking, TouchableOpacity, TextInput, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import MapView, { Marker } from '@/components/NativeMap';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

const API_URL = 'https://www.rps-mgmtools.online:16908';

export default function ClientProfileScreen() {
  const { id } = useLocalSearchParams();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Parity States from ClientProfile.jsx
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<any>({});
  const [isSaving, setIsSaving] = useState(false);
  const [naps, setNaps] = useState<any[]>([]);
  const [availablePorts, setAvailablePorts] = useState<any[]>([]);

  const fetchProfile = useCallback(async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/clients/${id}/full-profile`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setData(res.data);
      if (res.data.profile.nap_id) fetchAvailablePorts(res.data.profile.nap_id);
    } catch (err) {
      setError('Failed to load client profile.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchProfile();
    fetchNaps();
  }, [fetchProfile]);

  const fetchNaps = async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/network/naps`, { headers: { Authorization: `Bearer ${token}` } });
      setNaps(res.data);
    } catch (e) { console.error("NAPs load failed"); }
  };

  const fetchAvailablePorts = async (napId: any) => {
    if (!napId) { setAvailablePorts([]); return; }
    try {
      const token = await AsyncStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/network/naps/${napId}/ports`, { headers: { Authorization: `Bearer ${token}` } });
      const ports = res.data;
      const selectedNap = naps.find(n => n.id === parseInt(napId));
      const total = selectedNap ? selectedNap.total_ports : 8;
      
      const fullList = Array.from({ length: total }, (_, i) => i + 1).map(p => {
        const occupied = ports.find((op: any) => op.port_number === p);
        return { port: p, isOccupied: !!occupied, occupant: occupied?.first_name ? `${occupied.first_name} ${occupied.last_name}` : null };
      });
      setAvailablePorts(fullList);
    } catch (e) { console.error("Ports load failed"); }
  };

  const handleEditClick = () => {
    const p = data.profile;
    setEditForm({
      first_name: p.first_name || '',
      last_name: p.last_name || '',
      phone: p.phone || '',
      address: p.address || '',
      email: p.email || '',
      fb_handle: p.fb_handle || '',
      messenger_handle: p.messenger_handle || '',
      gender: p.gender || '',
      date_of_birth: p.date_of_birth ? p.date_of_birth.split('T')[0] : '',
      notes: p.notes || '',
      portal_password: '', 
      nap_id: p.nap_id ? String(p.nap_id) : '',
      port_number: p.port_number ? String(p.port_number) : '',
      pppoe_username: p.pppoe_username || '',
      pppoe_password: p.pppoe_password || '',
      due_day: p.due_day?.toString() || '',
      router_model: p.router_model || '',
      router_web_user: p.router_web_user || '',
      router_web_pass: p.router_web_pass || '',
      router_lan_ip: p.router_lan_ip || '',
      modem_mac_address: p.modem_mac_address || '',
      modem_serial: p.modem_serial || ''
    });
    setIsEditing(true);
    if (p.nap_id) fetchAvailablePorts(p.nap_id); // Ensure ports are loaded for the pre-selected NAP
  };

  const handleSaveProfile = async () => {
    setIsSaving(true);
    try {
      const token = await AsyncStorage.getItem('token');
      await axios.put(`${API_URL}/api/clients/${id}/profile`, editForm, {
        headers: { Authorization: `Bearer ${token}` }
      });
      Alert.alert('Success', 'Profile updated successfully.');
      setIsEditing(false);
      fetchProfile();
    } catch (err) {
      Alert.alert('Error', 'Failed to save profile updates.');
    } finally {
      setIsSaving(false);
    };
  };

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color="#3b82f6" /></View>;
  if (error) return <View style={styles.center}><Text style={{ color: '#f87171' }}>{error}</Text></View>;
  if (!data) return null;

  const { profile, invoices } = data;

  const openMaps = () => {
    if (profile.latitude && profile.longitude) {
      const url = Platform.select({
        ios: `maps:0,0?q=${profile.latitude},${profile.longitude}`,
        android: `geo:0,0?q=${profile.latitude},${profile.longitude}`
      });
      if (url) Linking.openURL(url);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.topBar}>
        <Text style={styles.topBarTitle}>{isEditing ? 'Edit Profile' : 'Client Details'}</Text>
        {!isEditing ? (
          <TouchableOpacity style={styles.editBtn} onPress={handleEditClick}>
            <Text style={styles.editBtnText}>✏️ Edit</Text>
          </TouchableOpacity>
        ) : (
          <View style={{flexDirection: 'row', gap: 10}}>
            <TouchableOpacity onPress={() => setIsEditing(false)}><Text style={{color: '#9ca3af', fontWeight: 'bold'}}>Cancel</Text></TouchableOpacity>
            <TouchableOpacity onPress={handleSaveProfile} disabled={isSaving}><Text style={{color: '#34d399', fontWeight: 'bold'}}>{isSaving ? '...' : 'Save'}</Text></TouchableOpacity>
          </View>
        )}
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        
        {isEditing ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>PERSONAL INFORMATION</Text>
            <TextInput style={styles.input} placeholder="First Name" placeholderTextColor="#6b7280" value={editForm.first_name} onChangeText={t => setEditForm({...editForm, first_name: t})} />
            <TextInput style={styles.input} placeholder="Last Name" placeholderTextColor="#6b7280" value={editForm.last_name} onChangeText={t => setEditForm({...editForm, last_name: t})} />
            <TextInput style={styles.input} placeholder="Phone" placeholderTextColor="#6b7280" value={editForm.phone} onChangeText={t => setEditForm({...editForm, phone: t})} />
            <TextInput style={styles.input} placeholder="Address" placeholderTextColor="#6b7280" value={editForm.address} onChangeText={t => setEditForm({...editForm, address: t})} />
            
            <Text style={[styles.sectionTitle, {marginTop: 10}]}>SUBSCRIPTION & HARDWARE</Text>
            <View style={styles.group}>
              <Text style={styles.label}>PPPoE Username</Text>
              <TextInput style={styles.input} value={editForm.pppoe_username} onChangeText={t => setEditForm({...editForm, pppoe_username: t})} />
            </View>
            <View style={styles.group}>
              <Text style={styles.label}>PPPoE Password</Text>
              <TextInput style={styles.input} value={editForm.pppoe_password} onChangeText={t => setEditForm({...editForm, pppoe_password: t})} />
            </View>
            <View style={styles.group}>
              <Text style={styles.label}>Monthly Due Day (1-31)</Text>
              <TextInput style={styles.input} keyboardType="numeric" value={editForm.due_day} onChangeText={t => setEditForm({...editForm, due_day: t})} />
            </View>

            <View style={styles.group}>
              <Text style={styles.label}>Router Model</Text>
              <TextInput style={styles.input} value={editForm.router_model} onChangeText={t => setEditForm({...editForm, router_model: t})} />
            </View>
            <View style={styles.row}>
              <View style={{flex: 1}}>
                <Text style={styles.label}>Web User</Text>
                <TextInput style={styles.input} value={editForm.router_web_user} onChangeText={t => setEditForm({...editForm, router_web_user: t})} />
              </View>
              <View style={{flex: 1, marginLeft: 10}}>
                <Text style={styles.label}>Web Pass</Text>
                <TextInput style={styles.input} value={editForm.router_web_pass} onChangeText={t => setEditForm({...editForm, router_web_pass: t})} />
              </View>
            </View>
            <View style={styles.group}>
              <Text style={styles.label}>LAN Gateway IP</Text>
              <TextInput style={styles.input} value={editForm.router_lan_ip} onChangeText={t => setEditForm({...editForm, router_lan_ip: t})} />
            </View>

            <View style={styles.group}>
              <Text style={styles.label}>MAC Address</Text>
              <TextInput style={styles.input} value={editForm.modem_mac_address} onChangeText={t => setEditForm({...editForm, modem_mac_address: t})} />
            </View>

            <Text style={[styles.sectionTitle, {marginTop: 10}]}>NETWORK MIGRATION</Text>
            <View style={styles.group}>
              <Text style={styles.label}>Assigned NAP</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <TouchableOpacity onPress={() => { setEditForm({...editForm, nap_id: '', port_number: ''}); setAvailablePorts([]); }} style={[styles.chip, !editForm.nap_id && styles.chipActive]}>
                  <Text style={[styles.chipText, !editForm.nap_id && styles.chipTextActive]}>Unassigned</Text>
                </TouchableOpacity>
                {naps.map(n => (
                  <TouchableOpacity key={n.id} onPress={() => { setEditForm({...editForm, nap_id: n.id.toString(), port_number: ''}); fetchAvailablePorts(n.id); }} style={[styles.chip, editForm.nap_id === n.id.toString() && styles.chipActive]}>
                    <Text style={[styles.chipText, editForm.nap_id === n.id.toString() && styles.chipTextActive]}>{n.name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            {editForm.nap_id && (
              <View style={styles.group}>
                <Text style={styles.label}>Physical Port</Text>
                <View style={styles.portGrid}>
                  {availablePorts.map(p => (
                    <TouchableOpacity 
                      key={p.port} 
                      disabled={p.isOccupied && p.port !== profile.port_number}
                      onPress={() => setEditForm({...editForm, port_number: p.port.toString()})}
                      style={[styles.portNode, (p.isOccupied && p.port !== profile.port_number) ? styles.portUsed : editForm.port_number === p.port.toString() ? styles.portSelected : styles.portFree]}
                    >
                      <Text style={[styles.portNodeText, (p.isOccupied && p.port !== profile.port_number) ? {color: '#f87171'} : editForm.port_number === p.port.toString() ? {color: '#fff'} : {color: '#34d399'}]}>P{p.port}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            <TextInput style={[styles.input, {height: 80, textAlignVertical: 'top'}]} placeholder="Internal Notes" placeholderTextColor="#6b7280" multiline value={editForm.notes} onChangeText={t => setEditForm({...editForm, notes: t})} />
          </View>
        ) : (
          <>
        {/* Identity Card */}
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{profile.first_name.charAt(0)}{profile.last_name.charAt(0)}</Text>
            </View>
            <View style={{flex: 1, marginLeft: 16}}>
              <Text style={styles.name}>{profile.first_name} {profile.last_name}</Text>
              <Text style={[styles.status, profile.status === 'active' ? {color: '#34d399'} : {color: '#f87171'}]}>{profile.status.toUpperCase()}</Text>
            </View>
          </View>
          <Text style={styles.infoText}>📞 {profile.phone}</Text>
          <Text style={styles.infoText}>📍 {profile.address}</Text>

          {/* Extended Details */}
          <View style={styles.extendedBox}>
            <View style={styles.extRow}><Text style={styles.extLabel}>Email</Text><Text style={styles.extVal}>{profile.email || 'N/A'}</Text></View>
            <View style={styles.extRow}><Text style={styles.extLabel}>Facebook</Text><Text style={styles.extVal}>{profile.fb_handle || 'N/A'}</Text></View>
            <View style={styles.extRow}><Text style={styles.extLabel}>Messenger</Text><Text style={styles.extVal}>{profile.messenger_handle || 'N/A'}</Text></View>
            <View style={styles.extRow}><Text style={styles.extLabel}>DOB / Gender</Text><Text style={styles.extVal}>{profile.date_of_birth ? new Date(profile.date_of_birth).toLocaleDateString() : 'N/A'} • {profile.gender || 'N/A'}</Text></View>
            <View style={{marginTop: 6}}><Text style={styles.extLabel}>Internal Notes</Text><Text style={[styles.extVal, {marginTop: 4, fontStyle: 'italic'}]}>{profile.notes || 'No notes saved for this client.'}</Text></View>
          </View>
        </View>

        {/* Subscription Info */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>SUBSCRIPTION DETAILS</Text>
          <Text style={styles.infoText}>Plan: <Text style={styles.highlight}>{profile.plan_name}</Text> (₱{profile.plan_price})</Text>
          <View style={styles.extendedBox}>
            <View style={styles.extRow}><Text style={styles.extLabel}>PPPoE User</Text><Text style={[styles.extVal, {fontFamily: 'monospace'}]}>{profile.pppoe_username}</Text></View>
            <View style={styles.extRow}><Text style={styles.extLabel}>PPPoE Pass</Text><Text style={[styles.extVal, {fontFamily: 'monospace'}]}>{profile.pppoe_password}</Text></View>
          </View>
          <Text style={styles.infoText}>Billing Cycle: Due on the <Text style={styles.highlight}>{profile.due_day}</Text>th</Text>
        </View>

        {/* Hardware Card */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>HARDWARE CONFIGURATION</Text>
          <Text style={styles.infoText}>Model: <Text style={styles.highlight}>{profile.router_model || 'N/A'}</Text></Text>
          <View style={styles.extendedBox}>
            <View style={styles.extRow}><Text style={styles.extLabel}>MAC Address</Text><Text style={styles.extVal}>{profile.modem_mac_address || 'N/A'}</Text></View>
            <View style={styles.extRow}><Text style={styles.extLabel}>Serial Num</Text><Text style={styles.extVal}>{profile.modem_serial || 'N/A'}</Text></View>
            <View style={styles.separator} />
            <View style={styles.extRow}><Text style={styles.extLabel}>Web UI User</Text><Text style={styles.extVal}>{profile.router_web_user || 'admin'}</Text></View>
            <View style={styles.extRow}><Text style={styles.extLabel}>Web UI Pass</Text><Text style={styles.extVal}>{profile.router_web_pass || 'N/A'}</Text></View>
            <View style={styles.extRow}><Text style={styles.extLabel}>LAN Gateway</Text><Text style={[styles.extVal, {color: '#34d399', fontWeight: 'bold'}]}>{profile.router_lan_ip || 'N/A'}</Text></View>
          </View>
        </View>

        {/* Infrastructure Info */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>PHYSICAL CONNECTION</Text>
          <Text style={styles.infoText}>NAP Box: {profile.nap_name || 'Unassigned'}</Text>
          <Text style={styles.infoText}>Port: {profile.port_number || 'N/A'}</Text>
          {profile.latitude && profile.longitude && (
            <>
              <View style={styles.mapContainer}>
                <MapView 
                  style={styles.map} 
                  initialRegion={{
                    latitude: parseFloat(profile.latitude),
                    longitude: parseFloat(profile.longitude),
                    latitudeDelta: 0.005,
                    longitudeDelta: 0.005,
                  }}
                  scrollEnabled={false}
                  zoomEnabled={false}
                >
                  <Marker coordinate={{ latitude: parseFloat(profile.latitude), longitude: parseFloat(profile.longitude) }} />
                </MapView>
              </View>
              <TouchableOpacity style={styles.mapButton} onPress={openMaps}>
                <Text style={styles.mapButtonText}>📍 Open in Maps</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* Invoices */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>LATEST INVOICES</Text>
          {invoices.length === 0 ? (
            <Text style={styles.infoText}>No invoices generated yet.</Text>
          ) : (
            invoices.slice(0, 5).map((inv: any) => (
              <View key={inv.id} style={styles.invoiceRow}>
                <Text style={{color: '#fff', width: '30%'}}>{new Date(inv.due_date).toLocaleDateString()}</Text>
                <Text style={{color: '#fff', width: '30%'}}>₱{inv.amount_due}</Text>
                <Text style={{color: inv.status === 'paid' ? '#34d399' : '#f87171', width: '40%', textAlign: 'right', fontWeight: 'bold'}}>{inv.status.toUpperCase()}</Text>
              </View>
            ))
          )}
        </View>
          </>
        )}

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111827' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#111827' },
  content: { padding: 16 },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#374151' },
  topBarTitle: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  editBtn: { backgroundColor: 'rgba(59, 130, 246, 0.2)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(59, 130, 246, 0.4)' },
  editBtnText: { color: '#60a5fa', fontWeight: 'bold', fontSize: 12 },
  card: { backgroundColor: '#1f2937', borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#374151' },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#2563eb', justifyContent: 'center', alignItems: 'center' },
  avatarText: { fontSize: 24, fontWeight: 'bold', color: '#fff' },
  name: { fontSize: 22, fontWeight: 'bold', color: '#fff' },
  status: { color: '#34d399', fontSize: 12, fontWeight: 'bold', marginTop: 4 },
  infoText: { color: '#d1d5db', fontSize: 15, marginBottom: 8 },
  sectionTitle: { color: '#9ca3af', fontSize: 12, fontWeight: 'bold', marginBottom: 12, letterSpacing: 1 },
  highlight: { color: '#60a5fa', fontWeight: 'bold' },
  mapButton: { backgroundColor: '#374151', padding: 12, borderRadius: 8, marginTop: 8, alignItems: 'center' },
  mapButtonText: { color: '#60a5fa', fontWeight: 'bold' },
  invoiceRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#374151' },
  extendedBox: { backgroundColor: '#111827', padding: 16, borderRadius: 12, marginTop: 12, borderWidth: 1, borderColor: '#374151' },
  extRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  extLabel: { color: '#6b7280', fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase' },
  extVal: { color: '#d1d5db', fontSize: 13 },
  mapContainer: { height: 160, width: '100%', borderRadius: 12, overflow: 'hidden', marginTop: 12, borderWidth: 1, borderColor: '#374151' },
  map: { flex: 1 },
  input: { backgroundColor: '#111827', borderColor: '#374151', borderWidth: 1, color: '#fff', padding: 12, borderRadius: 10, marginBottom: 12, fontSize: 14 },
  label: { color: '#6b7280', fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase', marginBottom: 4, marginLeft: 4 },
  group: { marginBottom: 8 },
  row: { flexDirection: 'row', gap: 10 },
  separator: { height: 1, backgroundColor: '#374151', marginVertical: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, backgroundColor: '#111827', borderWidth: 1, borderColor: '#374151', marginRight: 8 },
  chipActive: { borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.2)' },
  chipText: { color: '#9ca3af', fontSize: 12, fontWeight: 'bold' },
  chipTextActive: { color: '#60a5fa' },
  portGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  portNode: { width: '18%', aspectRatio: 1, borderRadius: 8, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  portFree: { borderColor: 'rgba(16, 185, 129, 0.3)', backgroundColor: 'rgba(16, 185, 129, 0.1)' },
  portUsed: { borderColor: 'rgba(239, 68, 68, 0.3)', backgroundColor: 'rgba(239, 68, 68, 0.1)', opacity: 0.5 },
  portSelected: { borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.4)' },
  portNodeText: { fontWeight: 'bold', fontSize: 12 },
});