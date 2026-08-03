import React, { useState, useMemo } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity, Alert, TextInput, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { useRouter } from 'expo-router';

const API_URL = 'https://www.rps-mgmtools.online:16908';


export default function RouterSyncScreen() {
  const router = useRouter();
  const [auditData, setAuditData] = useState<any>(null);
  const [isAuditing, setIsAuditing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const handleAudit = async () => {
    setIsAuditing(true);
    setAuditData(null);
    try {
      const token = await AsyncStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/network/client-sync`, { headers: { Authorization: `Bearer ${token}` } });
      setAuditData(res.data);
    } catch (err) { Alert.alert('Error', 'Audit failed'); }
    finally { setIsAuditing(false); }
  };

  // --- AUDIT ACTIONS ---
  const handleDeleteRogue = (username: string) => {
    Alert.alert("Delete Rogue", `Nuke the secret '${username}' from MikroTik? This cannot be undone.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        try {
          const token = await AsyncStorage.getItem('token');
          await axios.delete(`${API_URL}/api/network/rogue/${username}`, { headers: { Authorization: `Bearer ${token}` } });
          handleAudit(); // Refresh
        } catch (err) { Alert.alert('Error', 'Failed to delete secret.'); }
      }}
    ]);
  };

  const handleResync = (username: string) => {
    Alert.alert("Re-sync Secret", `Re-create secret for '${username}' in MikroTik using DB records?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Sync", onPress: async () => {
        try {
          const token = await AsyncStorage.getItem('token');
          const res = await axios.post(`${API_URL}/api/clients/resync-secret`, { pppoe_username: username }, { headers: { Authorization: `Bearer ${token}` } });
          Alert.alert('Success', res.data.message);
          handleAudit(); // Refresh
        } catch (err: any) { Alert.alert('Error', err.response?.data?.error || 'Failed to re-sync.'); }
      }}
    ]);
  };

  const handleSyncRogue = (rogueItem: any) => {
    router.push({
      pathname: '/register',
      params: {
        pppoe_username: rogueItem.pppoe_username,
        pppoe_password: rogueItem.password,
        mikrotik_profile: rogueItem.profile,
      }
    });
  };

  // --- FILTERING ---
  const filteredRogue = useMemo(() => {
    if (!auditData?.rogue) return [];
    if (!searchTerm) return auditData.rogue;
    const lower = searchTerm.toLowerCase();
    return auditData.rogue.filter((i: any) =>
      i.pppoe_username.toLowerCase().includes(lower) ||
      (i.address && i.address.includes(lower))
    );
  }, [auditData, searchTerm]);

  const filteredMissing = useMemo(() => {
    if (!auditData?.missing) return [];
    if (!searchTerm) return auditData.missing;
    const lower = searchTerm.toLowerCase();
    return auditData.missing.filter((i: any) =>
      i.pppoe_username.toLowerCase().includes(lower) ||
      (i.first_name && i.first_name.toLowerCase().includes(lower)) ||
      (i.last_name && i.last_name.toLowerCase().includes(lower))
    );
  }, [auditData, searchTerm]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>📡 Router Sync</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16 }}>

        <View style={styles.card}>
          <View style={{flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16}}>
            <Text style={styles.cardTitle}>Network Audit</Text>
            <TouchableOpacity style={styles.btnSecondary} onPress={handleAudit} disabled={isAuditing}>
              <Text style={styles.btnTextSecondary}>{isAuditing ? 'Scanning...' : 'Run Check'}</Text>
            </TouchableOpacity>
          </View>

          {auditData && (
             <View style={{gap: 20}}>
               <View style={{flexDirection: 'row', gap: 8}}>
                  <View style={styles.statBox}><Text style={styles.statLabel}>DB Clients</Text><Text style={styles.statValue}>{auditData.total_db}</Text></View>
                  <View style={styles.statBox}><Text style={styles.statLabel}>Router Secrets</Text><Text style={styles.statValue}>{auditData.total_mikrotik}</Text></View>
                  <View style={styles.statBox}><Text style={styles.statLabel}>Synced</Text><Text style={[styles.statValue, {color: '#34d399'}]}>{auditData.synced?.length || 0}</Text></View>
               </View>

               <TextInput style={styles.input} placeholder="Search by Name, PPPoE, or IP..." placeholderTextColor="#6b7280" value={searchTerm} onChangeText={setSearchTerm} />

               <View style={styles.auditBlock}>
                 <Text style={[styles.auditTitle, {color: '#f87171'}]}>Missing from Router ({auditData.missing.length})</Text>
                 {filteredMissing.map((m: any) => (
                    <View key={m.id} style={styles.auditItemRow}>
                      <View>
                        <Text style={{color: '#fff', fontSize: 14, fontWeight: 'bold'}}>{m.name}</Text>
                        <Text style={{color: '#fca5a5', fontSize: 12, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace'}}>{m.pppoe_username}</Text>
                      </View>
                      <View style={{flexDirection: 'row', gap: 6}}>
                        <TouchableOpacity onPress={() => handleResync(m.pppoe_username)} style={styles.actBtnPrimary}><Text style={styles.actBtnTextPri}>Re-Sync</Text></TouchableOpacity>
                      </View>
                    </View>
                 ))}
               </View>

               <View style={styles.auditBlock}>
                 <Text style={[styles.auditTitle, {color: '#fb923c'}]}>Unrecorded "Ghost" Clients ({auditData.rogue.length})</Text>
                 {filteredRogue.map((r: any, idx: number) => (
                    <View key={idx} style={styles.auditItemRow}>
                      <View style={{flex: 1, marginRight: 8}}>
                        <Text style={{color: '#fdba74', fontSize: 14, fontWeight: 'bold', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace'}}>{r.pppoe_username}</Text>
                        <Text style={{color: '#9ca3af', fontSize: 12}}>{r.profile} • Last Seen: {r.last_seen ? new Date(r.last_seen).toLocaleDateString() : 'N/A'}</Text>
                        {r.is_online ? (
                          <Text style={{color: '#34d399', fontSize: 12}}>Online: {r.address || r.ip_address}</Text>
                        ) : (
                          <Text style={{color: '#6b7280', fontSize: 12}}>Offline</Text>
                        )}
                      </View>
                      <View style={{flexDirection: 'row', gap: 6}}>
                        <TouchableOpacity onPress={() => handleSyncRogue(r)} style={styles.actBtnSuccess}><Text style={styles.actBtnTextSuc}>Adopt</Text></TouchableOpacity>
                        <TouchableOpacity onPress={() => handleDeleteRogue(r.pppoe_username)} style={styles.actBtnDanger}><Text style={styles.actBtnTextDan}>Nuke</Text></TouchableOpacity>
                      </View>
                    </View>
                 ))}
               </View>
             </View>
          )}
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111827' },
  header: { padding: 20, borderBottomWidth: 1, borderBottomColor: '#374151', backgroundColor: '#1f2937' },
  title: { fontSize: 24, fontWeight: 'bold', color: '#ffffff' },
  card: { backgroundColor: '#1f2937', padding: 16, borderRadius: 12, marginBottom: 16, borderWidth: 1, borderColor: '#374151' },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: '#fff' },
  input: { backgroundColor: '#111827', borderColor: '#374151', borderWidth: 1, color: '#fff', padding: 12, borderRadius: 8, marginBottom: 12 },
  btnSecondary: { backgroundColor: '#374151', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  btnTextSecondary: { color: '#fff', fontWeight: 'bold', fontSize: 12 },
  auditBlock: { marginTop: 16 },
  auditTitle: { fontWeight: 'bold', marginBottom: 12, fontSize: 16 },
  auditItemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#111827', padding: 12, borderRadius: 8, marginBottom: 8, borderWidth: 1, borderColor: '#374151' },
  actBtnPrimary: { backgroundColor: 'rgba(59, 130, 246, 0.2)', borderColor: '#3b82f6', borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  actBtnTextPri: { color: '#60a5fa', fontSize: 11, fontWeight: 'bold' },
  actBtnDanger: { backgroundColor: 'rgba(239, 68, 68, 0.2)', borderColor: '#ef4444', borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  actBtnTextDan: { color: '#f87171', fontSize: 11, fontWeight: 'bold' },
  actBtnSuccess: { backgroundColor: 'rgba(16, 185, 129, 0.2)', borderColor: '#10b981', borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  actBtnTextSuc: { color: '#34d399', fontSize: 11, fontWeight: 'bold' },
  statBox: { flex: 1, backgroundColor: '#111827', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#374151', alignItems: 'center' },
  statLabel: { color: '#9ca3af', fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase' },
  statValue: { color: '#fff', fontSize: 24, fontWeight: '900' },
});