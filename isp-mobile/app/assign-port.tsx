import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import MapView, { Marker } from '@/components/NativeMap';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

const API_URL = 'https://www.rps-mgmtools.online:16908';
const DEFAULT_REGION = { latitude: 15.36073, longitude: 120.9015, latitudeDelta: 0.05, longitudeDelta: 0.05 };

export default function AssignPortScreen() {
  const { clientId, clientName } = useLocalSearchParams();
  const router = useRouter();

  const [naps, setNaps] = useState<any[]>([]);
  const [selectedNap, setSelectedNap] = useState<string>('');
  const [availablePorts, setAvailablePorts] = useState<any[]>([]);
  const [selectedPort, setSelectedPort] = useState<string>('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const fetchNaps = async () => {
      try {
        const token = await AsyncStorage.getItem('token');
        const res = await axios.get(`${API_URL}/api/network/naps`, { headers: { Authorization: `Bearer ${token}` } });
        setNaps(res.data);
      } catch (e) { console.error("NAPs load failed", e); }
    };
    fetchNaps();
  }, []);

  const fetchAvailablePorts = async (napId: string) => {
    if (!napId) { setAvailablePorts([]); return; }
    try {
      const token = await AsyncStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/network/naps/${napId}/ports`, { headers: { Authorization: `Bearer ${token}` } });
      const ports = res.data;
      const nap = naps.find(n => n.id === parseInt(napId));
      const total = nap ? nap.total_ports : 8;

      const infraPorts: any = {};
      naps.forEach(n => { if (n.parent_id === parseInt(napId)) infraPorts[n.parent_port] = n; });

      const fullList = Array.from({ length: total }, (_, i) => i + 1).map(p => {
        const occupied = ports.find((op: any) => op.port_number === p);
        const infra = infraPorts[p];
        return {
          port: p,
          isOccupied: !!occupied || !!infra,
          label: infra ? 'INFRA' : occupied ? 'CLIENT' : 'FREE',
        };
      });
      setAvailablePorts(fullList);
    } catch (e) { console.error("Ports load failed", e); }
  };

  const handleNapSelect = (id: string) => {
    setSelectedNap(id);
    setSelectedPort('');
    fetchAvailablePorts(id);
  };

  const handleSave = async () => {
    if (!selectedNap || !selectedPort) return Alert.alert('Missing Selection', 'Please select both a NAP Box and a Port.');
    setSaving(true);
    try {
      const token = await AsyncStorage.getItem('token');
      await axios.put(`${API_URL}/api/clients/${clientId}/assign-port`, {
        nap_id: selectedNap,
        port_number: selectedPort
      }, { headers: { Authorization: `Bearer ${token}` } });
      
      Alert.alert('Success', 'Physical connection assigned successfully!');
      router.back();
    } catch (err) {
      Alert.alert('Error', 'Failed to assign port to client.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.title}>Assign Port to {clientName || 'Client'}</Text>
          <Text style={styles.subtitle}>Pick a NAP Box from the list or map.</Text>

          <View style={styles.mapContainer}>
            <MapView style={styles.map} initialRegion={DEFAULT_REGION}>
              {naps.filter(n => n.latitude && n.longitude && !isNaN(parseFloat(n.latitude))).map(nap => (
                <Marker
                  key={nap.id}
                  coordinate={{ latitude: parseFloat(nap.latitude), longitude: parseFloat(nap.longitude) }}
                  title={nap.name}
                  description={`${nap.total_ports} Ports`}
                  pinColor={selectedNap === nap.id.toString() ? "blue" : "red"}
                  onPress={() => handleNapSelect(nap.id.toString())}
                />
              ))}
            </MapView>
          </View>

          <Text style={styles.label}>Select NAP Box</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom: 16}}>
            {naps.map(nap => (
              <TouchableOpacity key={nap.id} onPress={() => handleNapSelect(nap.id.toString())} style={[styles.chip, selectedNap === nap.id.toString() && styles.chipActive]}>
                <Text style={[styles.chipText, selectedNap === nap.id.toString() && styles.chipTextActive]}>{nap.name}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {selectedNap ? (
            <>
              <Text style={styles.label}>Select Physical Port</Text>
              <View style={styles.portGrid}>
                {availablePorts.map(p => (
                  <TouchableOpacity
                    key={p.port} disabled={p.isOccupied} onPress={() => setSelectedPort(p.port.toString())}
                    style={[ styles.portNode, p.isOccupied ? styles.portUsed : selectedPort === p.port.toString() ? styles.portSelected : styles.portFree ]}
                  >
                    <Text style={[styles.portNodeText, p.isOccupied ? {color: '#f87171'} : selectedPort === p.port.toString() ? {color: '#fff'} : {color: '#34d399'}]}>P{p.port}</Text>
                    <Text style={{fontSize: 7, color: p.isOccupied ? '#f87171' : selectedPort === p.port.toString() ? '#fff' : '#34d399', fontWeight: 'bold'}}>{p.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity style={styles.cancelBtn} onPress={() => router.back()} disabled={saving}><Text style={styles.cancelBtnText}>Cancel</Text></TouchableOpacity>
        <TouchableOpacity style={[styles.saveBtn, (!selectedNap || !selectedPort) && {opacity: 0.5}]} onPress={handleSave} disabled={!selectedNap || !selectedPort || saving}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText}>💾 Save Assignment</Text>}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111827' },
  content: { padding: 16 },
  card: { backgroundColor: '#1f2937', padding: 20, borderRadius: 16, borderWidth: 1, borderColor: '#374151' },
  title: { fontSize: 20, fontWeight: 'bold', color: '#fff', marginBottom: 4 },
  subtitle: { fontSize: 14, color: '#9ca3af', marginBottom: 16 },
  mapContainer: { height: 250, borderRadius: 12, overflow: 'hidden', marginBottom: 20, borderWidth: 1, borderColor: '#374151' },
  map: { flex: 1 },
  label: { color: '#9ca3af', fontSize: 12, fontWeight: 'bold', textTransform: 'uppercase', marginBottom: 8 },
  chip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, backgroundColor: '#111827', borderWidth: 1, borderColor: '#374151', marginRight: 10 },
  chipActive: { borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.2)' },
  chipText: { color: '#9ca3af', fontWeight: 'bold' },
  chipTextActive: { color: '#60a5fa' },
  portGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  portNode: { width: '22%', aspectRatio: 1, borderRadius: 12, borderWidth: 2, justifyContent: 'center', alignItems: 'center' },
  portFree: { borderColor: 'rgba(16, 185, 129, 0.3)', backgroundColor: 'rgba(16, 185, 129, 0.1)' },
  portUsed: { borderColor: 'rgba(239, 68, 68, 0.3)', backgroundColor: 'rgba(239, 68, 68, 0.1)', opacity: 0.5 },
  portSelected: { borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.4)' },
  portNodeText: { fontWeight: 'bold', fontSize: 16 },
  footer: { padding: 16, borderTopWidth: 1, borderTopColor: '#374151', backgroundColor: '#1f2937', flexDirection: 'row', gap: 12 },
  cancelBtn: { flex: 1, backgroundColor: '#374151', padding: 16, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cancelBtnText: { color: '#d1d5db', fontWeight: 'bold', fontSize: 16 },
  saveBtn: { flex: 2, backgroundColor: '#2563eb', padding: 16, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  saveBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
});