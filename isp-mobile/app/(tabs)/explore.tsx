import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, ScrollView, ActivityIndicator, Platform, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

// REPLACE THIS WITH YOUR PC'S IPv4 ADDRESS AND BACKEND PORT
const API_URL = 'https://www.rps-mgmtools.online:16908';

export default function MikrotikScreen() {
  const router = useRouter();
  const [liveTraffic, setLiveTraffic] = useState<{ isps: any[], resources: any }>({ isps: [], resources: null });
  const [loading, setLoading] = useState(true);

  const fetchLive = async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/mikrotik/live-traffic`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setLiveTraffic(res.data);
    } catch (err) {
      console.error('Failed to fetch live traffic', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLive();
    const liveInterval = setInterval(fetchLive, 5000); // 5s Watchdog for mobile
    return () => clearInterval(liveInterval);
  }, []);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={[styles.header, {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'}]}>
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="pulse" size={26} color="#ffffff" />
            <Text style={styles.title}>Telemetry</Text>
          </View>
          <Text style={[styles.subtitle, { marginTop: 4 }]}>MikroTik Live Center</Text>
        </View>
      </View>

      {/* Quick Actions ScrollView */}
      <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
           <TouchableOpacity style={[styles.quickActionBtn, {borderColor: '#8b5cf6', backgroundColor: 'rgba(139, 92, 246, 0.2)'}]} onPress={() => router.push('/map')}>
             <Text style={[styles.quickActionText, {color: '#a78bfa'}]}>🗺️ NAP Map</Text>
           </TouchableOpacity>
           <TouchableOpacity style={[styles.quickActionBtn, {borderColor: '#eab308', backgroundColor: 'rgba(234, 179, 8, 0.2)'}]} onPress={() => router.push('/plans')}>
             <Text style={[styles.quickActionText, {color: '#facc15'}]}>⚡ Speed Plans</Text>
           </TouchableOpacity>
           <TouchableOpacity style={[styles.quickActionBtn, {borderColor: '#f59e0b', backgroundColor: 'rgba(245, 158, 11, 0.2)'}]} onPress={() => router.push('/record-isp')}>
             <Text style={[styles.quickActionText, {color: '#fcd34d'}]}>🔌 Record ISP</Text>
           </TouchableOpacity>
           <TouchableOpacity style={[styles.quickActionBtn, {borderColor: '#6366f1', backgroundColor: 'rgba(99, 102, 241, 0.2)'}]} onPress={() => router.push('/client-usage')}>
             <Text style={[styles.quickActionText, {color: '#818cf8'}]}>👥 Analytics</Text>
           </TouchableOpacity>
        </ScrollView>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {loading && !liveTraffic.resources ? (
           <ActivityIndicator size="large" color="#3b82f6" style={{ marginTop: 50 }} />
        ) : (
          <>
            {/* SYSTEM RESOURCES (LIVE TELEMETRY) */}
            {liveTraffic.resources && (
              <View style={styles.resourcesGrid}>
                <View style={styles.resourceCard}>
                  <Text style={styles.cardLabel}>Hardware</Text>
                  <Text style={styles.cardValue} numberOfLines={1}>{liveTraffic.resources.board}</Text>
                  <Text style={styles.cardSubValue}>v{liveTraffic.resources.version}</Text>
                </View>

                <View style={styles.resourceCard}>
                  <Text style={styles.cardLabel}>CPU Load</Text>
                  <Text style={[styles.cardValue, liveTraffic.resources.cpu > 80 ? { color: '#f87171' } : { color: '#34d399' }]}>
                    {liveTraffic.resources.cpu}%
                  </Text>
                </View>

                <View style={styles.resourceCard}>
                  <Text style={styles.cardLabel}>RAM Used</Text>
                  <Text style={[styles.cardValue, liveTraffic.resources.memoryPct > 85 ? { color: '#fb923c' } : { color: '#60a5fa' }]}>
                    {liveTraffic.resources.memoryPct}%
                  </Text>
                </View>

                <View style={styles.resourceCard}>
                  <Text style={styles.cardLabel}>Health</Text>
                  <Text style={styles.cardValue}>🌡️ {liveTraffic.resources.temp}</Text>
                  <Text style={styles.cardSubValue}>⚡ {liveTraffic.resources.voltage}</Text>
                </View>

                <View style={[styles.resourceCard, { flexBasis: '100%' }]}>
                  <Text style={styles.cardLabel}>Uptime</Text>
                  <Text style={styles.cardValue}>{liveTraffic.resources.uptime}</Text>
                </View>
              </View>
            )}

            <Text style={styles.sectionTitle}>📡 Live ISP Uplinks</Text>
            
            {!liveTraffic.isps || liveTraffic.isps.length === 0 ? (
              <Text style={{color: '#9ca3af', textAlign: 'center', marginTop: 20}}>No ISP interfaces detected.</Text>
            ) : (
              liveTraffic.isps.map(isp => {
                const liveRx = (isp.download_bps / 1000000).toFixed(2);
                const liveTx = (isp.upload_bps / 1000000).toFixed(2);

                return (
                  <View key={isp.name} style={styles.ispCard}>
                    <View style={styles.ispHeader}>
                      <Text style={styles.ispName}>{isp.name}</Text>
                      <View style={styles.onlineBadge}>
                         <View style={styles.dot} />
                         <Text style={styles.onlineText}>ACTIVE</Text>
                      </View>
                    </View>
                    
                    <View style={styles.trafficRow}>
                      <View style={styles.trafficCol}>
                        <Text style={[styles.trafficLabel, {color: '#34d399'}]}>⬇ DOWNLOAD</Text>
                        <Text style={styles.trafficValue}>{liveRx} <Text style={styles.trafficUnit}>Mbps</Text></Text>
                      </View>
                      <View style={[styles.trafficCol, { alignItems: 'flex-end' }]}>
                        <Text style={[styles.trafficLabel, {color: '#60a5fa'}]}>⬆ UPLOAD</Text>
                        <Text style={styles.trafficValue}>{liveTx} <Text style={styles.trafficUnit}>Mbps</Text></Text>
                      </View>
                    </View>
                  </View>
                );
              })
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111827' },
  header: { padding: 20, borderBottomWidth: 1, borderBottomColor: '#374151', backgroundColor: '#1f2937' },
  title: { fontSize: 24, fontWeight: 'bold', color: '#ffffff' },
  subtitle: { fontSize: 14, color: '#9ca3af', marginTop: 4 },
  content: { padding: 16 },
  resourcesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 24 },
  resourceCard: { flex: 1, minWidth: '45%', backgroundColor: '#1f2937', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#374151' },
  cardLabel: { fontSize: 10, color: '#9ca3af', fontWeight: 'bold', textTransform: 'uppercase', marginBottom: 4 },
  cardValue: { fontSize: 20, fontWeight: '900', color: '#ffffff' },
  cardSubValue: { fontSize: 12, color: '#60a5fa', marginTop: 4 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#ffffff', marginBottom: 16, marginTop: 8 },
  ispCard: { backgroundColor: '#1f2937', borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#374151' },
  ispHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#374151', paddingBottom: 12, marginBottom: 12 },
  ispName: { fontSize: 18, fontWeight: 'bold', color: '#ffffff' },
  onlineBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16, 185, 129, 0.1)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(16, 185, 129, 0.3)' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#10b981', marginRight: 4 },
  onlineText: { fontSize: 10, fontWeight: 'bold', color: '#34d399' },
  trafficRow: { flexDirection: 'row', justifyContent: 'space-between' },
  trafficCol: { flex: 1 },
  trafficLabel: { fontSize: 10, fontWeight: 'bold', letterSpacing: 1, marginBottom: 4 },
  trafficValue: { fontSize: 28, fontWeight: '900', color: '#ffffff', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  trafficUnit: { fontSize: 12, color: '#9ca3af', fontWeight: 'normal' },
  quickActionBtn: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, borderWidth: 1 },
  quickActionText: { fontWeight: 'bold', fontSize: 14 }
});
