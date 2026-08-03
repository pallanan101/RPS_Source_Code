import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Alert, Switch, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { useRouter } from 'expo-router';

const API_URL = 'https://www.rps-mgmtools.online:16908';


export default function ClientRegistrationScreen() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [successData, setSuccessData] = useState<any>(null);

  const [naps, setNaps] = useState<any[]>([]);
  const [portData, setPortData] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);

  const [formData, setFormData] = useState({
    first_name: '', last_name: '', phone: '', address: '',
    auto_generate_credentials: true, 
    portal_username: '', 
    portal_password: '', 
    confirm_password: '',
    nap_id: '', 
    port_number: '', 
    pppoe_username: '', 
    pppoe_password: '',
    router_model: 'TP-Link Archer', 
    router_web_user: 'admin', 
    router_web_pass: 'admin123',
    router_lan_ip: `192.168.${Math.floor(Math.random() * (250 - 13 + 1)) + 13}.1`,
    modem_mac_address: '', 
    modem_serial: '',
    plan_id: '', 
    due_day: new Date().getDate().toString(), 
    installation_fee: '', 
    assigned_staff: [] as any[]
  });

  // Frontend-side Credential Generation
  useEffect(() => {
    if (formData.auto_generate_credentials && formData.first_name && formData.last_name) {
      const first = formData.first_name.trim().toLowerCase().replace(/\s+/g, '');
      const last = formData.last_name.trim().toLowerCase().replace(/\s+/g, '');
      const suffix = formData.phone.slice(-2) || '00';
      
      setFormData(prev => ({
        ...prev,
        portal_username: first + suffix,
        portal_password: last + suffix,
        pppoe_username: prev.pppoe_username || `${formData.first_name.trim()}_${formData.last_name.trim()}`,
        pppoe_password: prev.pppoe_password || Math.random().toString(36).slice(-8)
      }));
    }
  }, [formData.first_name, formData.last_name, formData.phone, formData.auto_generate_credentials]);

  useEffect(() => {
    const fetchPrerequisites = async () => {
      try {
        const token = await AsyncStorage.getItem('token');
        const headers = { Authorization: `Bearer ${token}` };
        const [napsRes, plansRes, staffRes] = await Promise.all([
          axios.get(`${API_URL}/api/network/naps`, { headers }),
          axios.get(`${API_URL}/api/clients/plans`, { headers }),
          axios.get(`${API_URL}/api/staff`, { headers }) 
        ]);
        setNaps(napsRes.data); setPlans(plansRes.data); setStaffList(staffRes.data);
      } catch (err) { Alert.alert('Error', 'Failed to load initial data.'); }
    };
    fetchPrerequisites();
  }, []);

  useEffect(() => {
    if (!formData.nap_id) { setPortData([]); return; }
    const fetchPorts = async () => {
      try {
        const token = await AsyncStorage.getItem('token');
        const res = await axios.get(`${API_URL}/api/network/naps/${formData.nap_id}/ports`, { headers: { Authorization: `Bearer ${token}` } });
        setPortData(res.data);
      } catch (err) { console.error('Failed to load ports'); }
    };
    fetchPorts();
  }, [formData.nap_id]);

  const toggleStaff = (id: number) => {
    setFormData(prev => {
      const exists = prev.assigned_staff.find(s => s.id === id);
      if (exists) return { ...prev, assigned_staff: prev.assigned_staff.filter(s => s.id !== id) };
      return { ...prev, assigned_staff: [...prev.assigned_staff, { id, is_paid: false }] };
    });
  };

  const togglePaidStatus = (id: number) => {
    setFormData(prev => ({
      ...prev, assigned_staff: prev.assigned_staff.map(s => s.id === id ? { ...s, is_paid: !s.is_paid } : s)
    }));
  };

  const handleSubmit = async () => {
    if (!formData.pppoe_username || !formData.plan_id) return Alert.alert('Error', 'PPPoE Username and Plan are required.');
    if (!formData.auto_generate_credentials && formData.portal_password !== formData.confirm_password) {
      return Alert.alert('Error', 'Passwords do not match.');
    }

    setLoading(true);
    try {
      const token = await AsyncStorage.getItem('token');
      
      // Build a strictly typed, clean payload to guarantee backend compatibility
      const payload: any = {
        first_name: formData.first_name,
        last_name: formData.last_name,
        phone: formData.phone,
        address: formData.address,
        nap_id: formData.nap_id ? parseInt(formData.nap_id) : null,
        port_number: formData.port_number ? parseInt(formData.port_number) : null,
        portal_username: formData.portal_username,
        portal_password: formData.portal_password,
        pppoe_username: formData.pppoe_username,
        pppoe_password: formData.pppoe_password,
        router_model: formData.router_model,
        router_web_user: formData.router_web_user,
        router_web_pass: formData.router_web_pass,
        router_lan_ip: formData.router_lan_ip,
        modem_mac_address: formData.modem_mac_address,
        modem_serial: formData.modem_serial,
        plan_id: parseInt(formData.plan_id),
        due_day: parseInt(formData.due_day),
        auto_generate_credentials: formData.auto_generate_credentials,
        assigned_staff: formData.assigned_staff
      };

      if (formData.installation_fee && parseFloat(formData.installation_fee) > 0) {
        payload.installation_fee = parseFloat(formData.installation_fee);
      }

      const res = await axios.post(`${API_URL}/api/clients/register`, payload, { headers: { Authorization: `Bearer ${token}` } });
      setSuccessData({ ...res.data.portal_access, pppoe_user: formData.pppoe_username, pppoe_pass: formData.pppoe_password });
      setStep(4);
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Registration failed.');
    } finally { setLoading(false); }
  };

  const renderPortGrid = () => {
    const selectedNap = naps.find(n => n.id === parseInt(formData.nap_id));
    if (!selectedNap) return null;
    const usedPorts: any = {};
    portData.forEach(client => { usedPorts[client.port_number] = client; });

    const infraPorts: any = {};
    naps.forEach(n => { if (n.parent_id === selectedNap.id) infraPorts[n.parent_port] = n; });

    return (
      <View style={{marginTop: 16}}>
        <Text style={styles.label}>Select Physical Port</Text>
        <View style={styles.portGrid}>
          {Array.from({ length: selectedNap.total_ports }, (_, i) => {
            const portNum = i + 1;
            const isUsed = !!usedPorts[portNum];
            const isInfra = !!infraPorts[portNum];
            const isSelected = parseInt(formData.port_number) === portNum;

            return (
              <TouchableOpacity 
                key={portNum} 
                disabled={isUsed || isInfra}
                onPress={() => setFormData({...formData, port_number: portNum.toString()})}
                style={[styles.portNode, isInfra ? {borderColor: '#6366f1', backgroundColor: 'rgba(99, 102, 241, 0.1)'} : isUsed ? styles.portUsed : isSelected ? styles.portSelected : styles.portFree]}
              >
                <Text style={[styles.portNodeText, isInfra && {color: '#818cf8'}, isUsed && {color: '#f87171'}, isSelected && {color: '#ffffff'}]}>P{portNum}</Text>
                <Text style={{fontSize: 7, color: isInfra ? '#818cf8' : isUsed ? '#f87171' : '#34d399', fontWeight: 'bold'}}>{isInfra ? 'INFRA' : isUsed ? 'CLIENT' : 'FREE'}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header Progress */}
      <View style={styles.progressHeader}>
        {[1,2,3].map(num => (
          <View key={num} style={{flexDirection: 'row', alignItems: 'center'}}>
            <View style={[styles.stepCircle, step >= num && styles.stepCircleActive]}><Text style={styles.stepText}>{num}</Text></View>
            {num < 3 && <View style={[styles.stepLine, step > num && styles.stepLineActive]} />}
          </View>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        
        {/* STEP 1 */}
        {step === 1 && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>1. Client Profile</Text>
            <TextInput style={styles.input} placeholder="First Name" placeholderTextColor="#6b7280" value={formData.first_name} onChangeText={t => setFormData({...formData, first_name: t})} />
            <TextInput style={styles.input} placeholder="Last Name" placeholderTextColor="#6b7280" value={formData.last_name} onChangeText={t => setFormData({...formData, last_name: t})} />
            <TextInput style={styles.input} placeholder="Phone Number" placeholderTextColor="#6b7280" keyboardType="phone-pad" value={formData.phone} onChangeText={t => setFormData({...formData, phone: t})} />
            <TextInput style={styles.input} placeholder="Installation Address" placeholderTextColor="#6b7280" value={formData.address} onChangeText={t => setFormData({...formData, address: t})} />
            
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Auto-Generate Credentials</Text>
              <Switch value={formData.auto_generate_credentials} onValueChange={v => setFormData({...formData, auto_generate_credentials: v})} />
            </View>
            
            {!formData.auto_generate_credentials && (
               <View style={styles.manualCreds}>
                 <TextInput style={styles.input} placeholder="Portal Username" placeholderTextColor="#6b7280" value={formData.portal_username} onChangeText={t => setFormData({...formData, portal_username: t})} />
                 <TextInput style={styles.input} placeholder="Portal Password" placeholderTextColor="#6b7280" secureTextEntry value={formData.portal_password} onChangeText={t => setFormData({...formData, portal_password: t})} />
               </View>
            )}
            
            <TouchableOpacity 
              style={[styles.btnPrimary, (!formData.first_name || !formData.last_name || !formData.phone || !formData.address || (!formData.auto_generate_credentials && (!formData.portal_username || !formData.portal_password || formData.portal_password !== formData.confirm_password))) && { opacity: 0.5 }]} 
              onPress={() => setStep(2)} 
              disabled={
                !formData.first_name || 
                !formData.last_name || 
                !formData.phone || 
                !formData.address || 
                (!formData.auto_generate_credentials && (!formData.portal_username || !formData.portal_password || formData.portal_password !== formData.confirm_password))
              }
            >
              <Text style={styles.btnPrimaryText}>Next Step ➡️</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* STEP 2 */}
        {step === 2 && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>2. Infrastructure</Text>
            <Text style={styles.label}>Select NAP Box</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom: 16}}>
              {naps.map(nap => (
                <TouchableOpacity 
                  key={nap.id} 
                  onPress={() => setFormData({...formData, nap_id: nap.id.toString(), port_number: ''})}
                  style={[styles.chip, formData.nap_id === nap.id.toString() && styles.chipActive]}
                >
                  <Text style={[styles.chipText, formData.nap_id === nap.id.toString() && styles.chipTextActive]}>{nap.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            
            {formData.nap_id ? renderPortGrid() : null}

            <View style={styles.btnRow}>
              <TouchableOpacity style={styles.btnSecondary} onPress={() => setStep(1)}><Text style={styles.btnSecondaryText}>⬅️ Back</Text></TouchableOpacity>
              <TouchableOpacity style={styles.btnSecondary} onPress={() => { setFormData({...formData, nap_id: '', port_number: ''}); setStep(3); }}>
                <Text style={styles.btnSecondaryText}>Skip ⏭️</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnPrimary} onPress={() => setStep(3)} disabled={!!formData.nap_id && !formData.port_number}>
                <Text style={styles.btnPrimaryText}>Next Step ➡️</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* STEP 3 */}
        {step === 3 && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>3. Hardware & Subscription</Text>
            
            <View style={styles.group}>
              <Text style={styles.label}>Hardware Details</Text>
              <TextInput style={styles.input} placeholder="Router Model (e.g. Archer C50)" placeholderTextColor="#6b7280" value={formData.router_model} onChangeText={t => setFormData({...formData, router_model: t})} />
              <TextInput style={styles.input} placeholder="MAC Address" placeholderTextColor="#6b7280" value={formData.modem_mac_address} onChangeText={t => setFormData({...formData, modem_mac_address: t})} />
              <TextInput style={styles.input} placeholder="Serial Number" placeholderTextColor="#6b7280" value={formData.modem_serial} onChangeText={t => setFormData({...formData, modem_serial: t})} />
              <View style={{flexDirection: 'row', gap: 10}}>
                <TextInput style={[styles.input, {flex: 1}]} placeholder="Web User" placeholderTextColor="#6b7280" value={formData.router_web_user} onChangeText={t => setFormData({...formData, router_web_user: t})} />
                <TextInput style={[styles.input, {flex: 1}]} placeholder="Web Pass" placeholderTextColor="#6b7280" value={formData.router_web_pass} onChangeText={t => setFormData({...formData, router_web_pass: t})} />
              </View>
              <View style={{marginTop: 10}}>
                <Text style={[styles.label, {color: '#34d399'}]}>LAN Gateway IP</Text>
                <TextInput style={[styles.input, {borderColor: '#10b981'}]} placeholder="192.168.x.1" placeholderTextColor="#6b7280" value={formData.router_lan_ip} onChangeText={t => setFormData({...formData, router_lan_ip: t})} />
              </View>
            </View>

            <View style={styles.group}>
              <Text style={styles.label}>Speed Plan</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {plans.map(p => (
                  <TouchableOpacity key={p.id} onPress={() => setFormData({...formData, plan_id: p.id.toString()})} style={[styles.chip, formData.plan_id === p.id.toString() && styles.chipActive]}>
                    <Text style={[styles.chipText, formData.plan_id === p.id.toString() && styles.chipTextActive]}>{p.name} (₱{p.price})</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            <View style={styles.group}>
              <Text style={styles.label}>PPPoE Credentials</Text>
              <View style={{backgroundColor: '#111827', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#374151'}}>
                <TextInput style={{color: '#60a5fa', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', marginBottom: 8}} value={formData.pppoe_username} onChangeText={t => setFormData({...formData, pppoe_username: t})} placeholder="Username" placeholderTextColor="#374151" />
                <TextInput style={{color: '#60a5fa', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace'}} value={formData.pppoe_password} onChangeText={t => setFormData({...formData, pppoe_password: t})} placeholder="Password" placeholderTextColor="#374151" />
              </View>
            </View>

            <TextInput style={styles.input} placeholder="Monthly Due Day (1-31)" placeholderTextColor="#6b7280" keyboardType="number-pad" value={formData.due_day} onChangeText={t => setFormData({...formData, due_day: t})} />
            <TextInput style={styles.input} placeholder="Total Installation Fee (₱)" placeholderTextColor="#6b7280" keyboardType="number-pad" value={formData.installation_fee} onChangeText={t => setFormData({...formData, installation_fee: t})} />

            <View style={styles.group}>
              <Text style={styles.label}>Assign Field Staff</Text>
              <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 8}}>
                {staffList.map(s => {
                  const isSelected = formData.assigned_staff.some(st => st.id === s.id);
                  return (
                    <TouchableOpacity key={s.id} onPress={() => toggleStaff(s.id)} style={[styles.chip, isSelected && {borderColor: '#ea580c', backgroundColor: 'rgba(234, 88, 12, 0.2)'}]}>
                      <Text style={[styles.chipText, isSelected && {color: '#fb923c'}]}>{s.first_name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              
              {/* Staff Upfront Payment Status Toggles */}
              {formData.assigned_staff.length > 0 && (
                <View style={styles.staffTogglesBox}>
                  <Text style={styles.staffTogglesTitle}>Upfront Payment Status</Text>
                  {formData.assigned_staff.map(selectedStaff => {
                    const staffInfo = staffList.find(s => s.id === selectedStaff.id);
                    return (
                      <View key={selectedStaff.id} style={styles.staffToggleRow}>
                        <Text style={styles.staffToggleName}>{staffInfo?.first_name} {staffInfo?.last_name}</Text>
                        <View style={{flexDirection: 'row', alignItems: 'center'}}>
                          <Text style={[styles.staffToggleStatus, selectedStaff.is_paid ? {color: '#10b981'} : {color: '#9ca3af'}]}>
                            {selectedStaff.is_paid ? 'PAID' : 'PENDING'}
                          </Text>
                          <Switch 
                            value={selectedStaff.is_paid} 
                            onValueChange={() => togglePaidStatus(selectedStaff.id)}
                            trackColor={{ false: '#374151', true: '#10b981' }}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>

            <View style={styles.btnRow}>
              <TouchableOpacity style={styles.btnSecondary} onPress={() => setStep(2)}><Text style={styles.btnSecondaryText}>⬅️ Back</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.btnPrimary, {backgroundColor: '#10b981'}]} onPress={handleSubmit} disabled={loading || !formData.pppoe_username || !formData.plan_id}>
                <Text style={styles.btnPrimaryText}>{loading ? 'Executing...' : '⚡ Confirm & Activate'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* STEP 4: SUCCESS */}
        {step === 4 && successData && (
          <View style={[styles.card, {alignItems: 'center', paddingVertical: 40}]}>
            <Text style={{fontSize: 60, marginBottom: 16}}>🎉</Text>
            <Text style={[styles.sectionTitle, {textAlign: 'center'}]}>Installation Complete!</Text>
            <Text style={{color: '#9ca3af', textAlign: 'center', marginBottom: 24}}>Client added and MikroTik synced.</Text>
            
            <View style={styles.credsBox}>
              <Text style={{color: '#fb923c', fontWeight: 'bold', fontSize: 10, marginBottom: 4, textTransform: 'uppercase'}}>Portal Access</Text>
              <Text style={[styles.credsText, {fontSize: 14}]}>User: {successData.username}</Text>
              <Text style={[styles.credsText, {fontSize: 14, marginBottom: 12}]}>Pass: {successData.password}</Text>
              
              <View style={{height: 1, backgroundColor: '#374151', marginVertical: 8}} />

              <Text style={{color: '#10b981', fontWeight: 'bold', fontSize: 10, marginBottom: 4, textTransform: 'uppercase'}}>PPPoE Service</Text>
              <Text style={[styles.credsText, {fontSize: 14}]}>User: {successData.pppoe_user}</Text>
              <Text style={[styles.credsText, {fontSize: 14}]}>Pass: {successData.pppoe_pass}</Text>
            </View>

            <TouchableOpacity style={[styles.btnPrimary, {width: '100%', marginTop: 20}]} onPress={() => router.replace('/(tabs)')}>
              <Text style={styles.btnPrimaryText}>Return to Dashboard</Text>
            </TouchableOpacity>
          </View>
        )}

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111827' },
  progressHeader: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#1f2937', borderBottomWidth: 1, borderBottomColor: '#374151' },
  stepCircle: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#374151', justifyContent: 'center', alignItems: 'center' },
  stepCircleActive: { backgroundColor: '#2563eb' },
  stepText: { color: '#fff', fontWeight: 'bold', fontSize: 14 },
  stepLine: { width: 40, height: 4, backgroundColor: '#374151', marginHorizontal: 8, borderRadius: 2 },
  stepLineActive: { backgroundColor: '#2563eb' },
  content: { padding: 16 },
  card: { backgroundColor: '#1f2937', padding: 20, borderRadius: 16, borderWidth: 1, borderColor: '#374151' },
  sectionTitle: { fontSize: 22, fontWeight: 'bold', color: '#fff', marginBottom: 20 },
  label: { color: '#9ca3af', fontSize: 12, fontWeight: 'bold', textTransform: 'uppercase', marginBottom: 8 },
  input: { backgroundColor: '#111827', borderColor: '#374151', borderWidth: 1, color: '#fff', padding: 16, borderRadius: 12, marginBottom: 12, fontSize: 16 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderTopWidth: 1, borderTopColor: '#374151', marginTop: 8 },
  switchLabel: { color: '#d1d5db', fontSize: 16 },
  manualCreds: { backgroundColor: '#111827', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#ea580c', marginBottom: 12 },
  group: { marginBottom: 20 },
  chip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, backgroundColor: '#111827', borderWidth: 1, borderColor: '#374151', marginRight: 10 },
  chipActive: { borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.2)' },
  chipText: { color: '#9ca3af', fontWeight: 'bold' },
  chipTextActive: { color: '#60a5fa' },
  portGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  portNode: { width: '22%', aspectRatio: 1, borderRadius: 12, borderWidth: 2, justifyContent: 'center', alignItems: 'center' },
  portFree: { borderColor: 'rgba(16, 185, 129, 0.3)', backgroundColor: 'rgba(16, 185, 129, 0.1)' },
  portUsed: { borderColor: 'rgba(239, 68, 68, 0.3)', backgroundColor: 'rgba(239, 68, 68, 0.1)', opacity: 0.5 },
  portSelected: { borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.2)' },
  portNodeText: { color: '#34d399', fontWeight: 'bold', fontSize: 16 },
  btnRow: { flexDirection: 'row', gap: 12, marginTop: 24 },
  btnPrimary: { flex: 1, backgroundColor: '#2563eb', padding: 16, borderRadius: 12, alignItems: 'center' },
  btnPrimaryText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  btnSecondary: { backgroundColor: '#374151', padding: 16, borderRadius: 12, alignItems: 'center', paddingHorizontal: 24 },
  btnSecondaryText: { color: '#d1d5db', fontWeight: 'bold', fontSize: 16 },
  credsBox: { backgroundColor: '#111827', padding: 20, borderRadius: 12, borderWidth: 1, borderColor: '#374151', width: '100%' },
  credsText: { color: '#fff', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 18, marginBottom: 8 },
  staffTogglesBox: { backgroundColor: '#1f2937', padding: 12, borderRadius: 12, marginTop: 12, borderWidth: 1, borderColor: '#374151' },
  staffTogglesTitle: { color: '#ea580c', fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase', marginBottom: 8 },
  staffToggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#111827', padding: 8, borderRadius: 8, marginBottom: 4, borderWidth: 1, borderColor: '#374151' },
  staffToggleName: { color: '#ffffff', fontSize: 12, fontWeight: 'bold' },
  staffToggleStatus: { fontSize: 10, fontWeight: 'bold', marginRight: 8 }
});