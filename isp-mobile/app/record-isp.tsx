import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, TextInput, Alert, ActivityIndicator, ScrollView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { useRouter } from 'expo-router';

const API_URL = 'https://www.rps-mgmtools.online:16908';

export default function RecordISPScreen() {
  const router = useRouter();
  const [interfaces, setInterfaces] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [formData, setFormData] = useState({
    mikrotik_id: 1,
    interface_name: '',
    provider_name: '',
    connection_type: 'Primary'
  });

  useEffect(() => {
    const fetchInterfaces = async () => {
      try {
        const token = await AsyncStorage.getItem('token');
        const res = await axios.get(`${API_URL}/api/mikrotik/interfaces`, { headers: { Authorization: `Bearer ${token}` } });
        const physicalPorts = res.data.filter((i: any) => i.type === 'ether' || i.type === 'vlan');
        setInterfaces(physicalPorts);
      } catch (err) { Alert.alert('Error', 'Failed to connect to MikroTik. Are you logged in as a Tech?'); router.back(); } 
      finally { setLoading(false); }
    };
    fetchInterfaces();
  }, []);

  const handleSubmit = async () => {
    if (!formData.interface_name || !formData.provider_name) return Alert.alert('Error', 'Please fill all fields.');
    try {
      const token = await AsyncStorage.getItem('token');
      await axios.post(`${API_URL}/api/mikrotik/isp-connections`, formData, { headers: { Authorization: `Bearer ${token}` } });
      Alert.alert('Success', 'ISP Uplink recorded successfully!');
      router.back();
    } catch (err) { Alert.alert('Error', 'Failed to record ISP connection.'); }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color="#ea580c" /><Text style={{color: '#9ca3af', marginTop: 12}}>Querying Router Ports...</Text></View>;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <Text style={styles.description}>Directly map physical MikroTik interfaces to ISP provider records. Restricted to Engineering.</Text>

        <Text style={styles.label}>1. Select Live Interface</Text>
        <View style={styles.ifaceGrid}>
          {interfaces.map(iface => (
            <TouchableOpacity key={iface.name} onPress={() => setFormData({...formData, interface_name: iface.name})} style={[styles.ifaceCard, formData.interface_name === iface.name && styles.ifaceCardActive]}>
               <Text style={[styles.ifaceName, formData.interface_name === iface.name && {color: '#fff'}]}>{iface.name}</Text>
               <Text style={[styles.ifaceStatus, iface.running ? {color: '#34d399'} : {color: '#ef4444'}]}>{iface.running ? '🟢 Active' : '🔴 Down'}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={[styles.label, {marginTop: 20}]}>2. ISP Provider Details</Text>
        <TextInput style={styles.input} placeholder="e.g. PLDT Enterprise Fiber" placeholderTextColor="#6b7280" value={formData.provider_name} onChangeText={t => setFormData({...formData, provider_name: t})} />

        <TouchableOpacity style={styles.btn} onPress={handleSubmit}>
          <Text style={styles.btnText}>Map to Database</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111827' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#111827' },
  description: { color: '#9ca3af', fontSize: 14, marginBottom: 24, fontStyle: 'italic' },
  label: { color: '#fb923c', fontSize: 12, fontWeight: 'bold', textTransform: 'uppercase', marginBottom: 12 },
  ifaceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  ifaceCard: { width: '48%', backgroundColor: '#1f2937', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#374151' },
  ifaceCardActive: { borderColor: '#ea580c', backgroundColor: 'rgba(234, 88, 12, 0.2)' },
  ifaceName: { color: '#d1d5db', fontWeight: 'bold', fontSize: 16, marginBottom: 4 },
  ifaceStatus: { fontSize: 10, fontWeight: 'bold' },
  input: { backgroundColor: '#1f2937', borderColor: '#374151', borderWidth: 1, color: '#fff', padding: 16, borderRadius: 12, marginBottom: 24, fontSize: 16 },
  btn: { backgroundColor: '#ea580c', padding: 18, borderRadius: 12, alignItems: 'center', shadowColor: '#ea580c', shadowOffset: {width: 0, height: 4}, shadowOpacity: 0.3, shadowRadius: 8, elevation: 5 },
  btnText: { color: '#fff', fontWeight: '900', fontSize: 16 }
});