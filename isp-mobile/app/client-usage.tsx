import React, { useState, useEffect, useMemo } from 'react';
import { StyleSheet, Text, View, ScrollView, ActivityIndicator, Platform, TouchableOpacity, Modal, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

const API_URL = 'https://www.rps-mgmtools.online:16908';

// --- HELPER ---
const formatBandwidth = (bps: number) => {
  if (!bps || bps === 0) return '0 bps';
  const mbps = bps / 1000000;
  if (mbps >= 1) return `${mbps.toFixed(2)} Mbps`;
  const kbps = bps / 1000;
  return `${kbps.toFixed(1)} Kbps`;
};

export default function ClientUsageScreen() {
  const [liveTopClients, setLiveTopClients] = useState<any[]>([]);
  const [clientList, setClientList] = useState<any[]>([]);
  
  // Inspector State
  const [selectedSubId, setSelectedSubId] = useState('');
  const [timeRange, setTimeRange] = useState('day');
  const [clientHistory, setClientHistory] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [isPickerVisible, setIsPickerVisible] = useState(false);

  const headers = async () => ({ Authorization: `Bearer ${await AsyncStorage.getItem('token')}` });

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
        const h = await headers();
        const res = await axios.get(`${API_URL}/api/mikrotik/client-list`, { headers: h });
        setClientList(res.data);
      } catch (err) { console.error(err); }
    };
    fetchList();
  }, []);

  const fetchLive = async () => {
    try {
      const h = await headers();
      const res = await axios.get(`${API_URL}/api/mikrotik/live-traffic`, { headers: h });
      setLiveTopClients(res.data.topClients || []);
    } catch (err) { console.error(err); }
  };

  useEffect(() => {
    fetchLive();
    const liveInterval = setInterval(fetchLive, 5000); 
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
        const h = await headers();
        const res = await axios.get(`${API_URL}/api/mikrotik/client-history/${selectedSubId}?range=${timeRange}`, { headers: h });
        setClientHistory(res.data);
      } catch (err) { console.error(err); }
      finally { setLoadingHistory(false); }
    };
    fetchHistory();
  }, [selectedSubId, timeRange]);

  const selectedClientName = useMemo(() => {
    if (!selectedSubId) return "Select Client to Inspect";
    const client = clientList.find(c => c.sub_id.toString() === selectedSubId.toString());
    return client ? `${client.first_name} ${client.last_name}` : "Select Client to Inspect";
  }, [selectedSubId, clientList]);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>👥 Live Analytics</Text>
        <Text style={styles.subtitle}>Real-time Top Talkers Leaderboard</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        
        {/* CLIENT INSPECTOR */}
        <View style={[styles.card, {marginBottom: 16}]}>
          <Text style={styles.label}>Select Client</Text>
          <TouchableOpacity style={styles.pickerBtn} onPress={() => setIsPickerVisible(true)}>
            <Text style={styles.pickerBtnText}>{selectedClientName}</Text>
          </TouchableOpacity>

          <Text style={styles.label}>Time Range</Text>
          <View style={{flexDirection: 'row', gap: 8, marginBottom: 16}}>
            {['day', 'week', 'month'].map(range => (
              <TouchableOpacity key={range} onPress={() => setTimeRange(range)} style={[styles.chip, timeRange === range && styles.chipActive]}>
                <Text style={[styles.chipText, timeRange === range && styles.chipTextActive]}>{range === 'day' ? '24h' : range === 'week' ? '7d' : '30d'}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {selectedSubId && inspectorStats && (
            <View style={styles.statsGrid}>
              <View style={styles.statCard}><Text style={styles.statLabel}>Avg DL</Text><Text style={[styles.statValue, {color: '#34d399'}]}>{inspectorStats.avgDl} M</Text></View>
              <View style={styles.statCard}><Text style={styles.statLabel}>Avg UL</Text><Text style={[styles.statValue, {color: '#60a5fa'}]}>{inspectorStats.avgUl} M</Text></View>
              <View style={styles.statCard}><Text style={styles.statLabel}>Peak DL</Text><Text style={[styles.statValue, {color: '#34d399'}]}>{inspectorStats.peakDl} M</Text></View>
              <View style={styles.statCard}><Text style={styles.statLabel}>Peak UL</Text><Text style={[styles.statValue, {color: '#60a5fa'}]}>{inspectorStats.peakUl} M</Text></View>
            </View>
          )}

          <View style={styles.chartPlaceholder}>
            {!selectedSubId ? (
              <Text style={styles.placeholderText}>Select a client to view history</Text>
            ) : loadingHistory ? (
              <ActivityIndicator color="#60a5fa" />
            ) : clientHistory.length === 0 ? (
              <Text style={styles.placeholderText}>No data for this period</Text>
            ) : (
              <Text style={styles.placeholderText}>[Chart Component Placeholder]</Text>
            )}
          </View>
        </View>

        {/* LIVE LEADERBOARD */}
        <View style={[styles.card, {paddingTop: 0}]}>
           <View style={{flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16}}>
             <Text style={{color: '#fff', fontWeight: 'bold', fontSize: 16}}>🔥 Top Bandwidth Hogs</Text>
             <View style={{width: 8, height: 8, borderRadius: 4, backgroundColor: '#10b981'}} />
           </View>

           {liveTopClients.length === 0 ? (
             <ActivityIndicator size="large" color="#3b82f6" style={{marginVertical: 20}} />
           ) : (
             liveTopClients.map((client, index) => (
                <TouchableOpacity 
                  key={client.pppoe_username} 
                  style={styles.clientRow}
                  onPress={() => {
                    const matchedClient = clientList.find(c => c.pppoe_username === client.pppoe_username);
                    if (matchedClient) setSelectedSubId(matchedClient.sub_id);
                  }}
                >
                  <View style={{flexDirection: 'row', alignItems: 'center', gap: 12}}>
                    <View style={[styles.rankBadge, index === 0 ? {backgroundColor: 'rgba(249, 115, 22, 0.2)'} : index < 3 ? {backgroundColor: 'rgba(59, 130, 246, 0.2)'} : {}]}>
                      <Text style={[styles.rankText, index === 0 ? {color: '#fdba74'} : index < 3 ? {color: '#93c5fd'} : {}]}>{index + 1}</Text>
                    </View>
                    <Text style={styles.username}>{client.pppoe_username}</Text>
                  </View>
                  <View style={{alignItems: 'flex-end'}}>
                    <Text style={{color: '#34d399', fontWeight: 'bold', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace'}}>{formatBandwidth(client.upload_bps)}</Text>
                    <Text style={{color: '#60a5fa', fontSize: 10, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace'}}>{formatBandwidth(client.download_bps)}</Text>
                  </View>
                </TouchableOpacity>
             ))
           )}
        </View>
      </ScrollView>

      {/* Client Picker Modal */}
      <Modal visible={isPickerVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Select Client</Text>
            <FlatList
              data={clientList}
              keyExtractor={item => item.sub_id.toString()}
              renderItem={({item}) => (
                <TouchableOpacity style={styles.pickerItem} onPress={() => { setSelectedSubId(item.sub_id); setIsPickerVisible(false); }}>
                  <Text style={styles.pickerItemText}>{item.first_name} {item.last_name}</Text>
                  <Text style={styles.pickerItemSubtext}>{item.pppoe_username}</Text>
                </TouchableOpacity>
              )}
            />
            <TouchableOpacity style={styles.closeBtn} onPress={() => setIsPickerVisible(false)}>
              <Text style={styles.closeBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111827' },
  header: { padding: 20, borderBottomWidth: 1, borderBottomColor: '#374151', backgroundColor: '#1f2937' },
  title: { fontSize: 24, fontWeight: 'bold', color: '#ffffff' },
  subtitle: { fontSize: 14, color: '#9ca3af', marginTop: 4 },
  content: { padding: 16 },
  card: { backgroundColor: '#1f2937', padding: 16, borderRadius: 16, borderWidth: 1, borderColor: '#374151' },
  clientRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#111827', padding: 12, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: '#374151' },
  rankBadge: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#374151', justifyContent: 'center', alignItems: 'center' },
  rankText: { color: '#9ca3af', fontWeight: '900', fontSize: 12 },
  username: { color: '#d1d5db', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 14 },
  label: { color: '#9ca3af', fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase', marginBottom: 8 },
  pickerBtn: { backgroundColor: '#111827', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#374151', marginBottom: 16 },
  pickerBtnText: { color: '#fff', fontSize: 16 },
  chip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, backgroundColor: '#111827', borderWidth: 1, borderColor: '#374151' },
  chipActive: { borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.2)' },
  chipText: { color: '#9ca3af', fontWeight: 'bold' },
  chipTextActive: { color: '#60a5fa' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  statCard: { flex: 1, minWidth: '48%', backgroundColor: '#111827', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#374151' },
  statLabel: { color: '#9ca3af', fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase', marginBottom: 4 },
  statValue: { fontSize: 18, fontWeight: '900' },
  chartPlaceholder: { height: 150, backgroundColor: '#111827', borderRadius: 12, borderWidth: 2, borderColor: '#374151', borderStyle: 'dashed', justifyContent: 'center', alignItems: 'center' },
  placeholderText: { color: '#6b7280', fontStyle: 'italic' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: '#1f2937', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: '70%' },
  modalTitle: { color: '#fff', fontSize: 20, fontWeight: 'bold', marginBottom: 16 },
  pickerItem: { paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: '#374151' },
  pickerItemText: { color: '#fff', fontSize: 16 },
  pickerItemSubtext: { color: '#9ca3af', fontSize: 12, marginTop: 4 },
  closeBtn: { backgroundColor: '#374151', padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 20 },
  closeBtnText: { color: '#fff', fontWeight: 'bold' },
});