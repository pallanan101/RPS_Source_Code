import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, TextInput, TouchableOpacity, Alert, KeyboardAvoidingView, Platform, FlatList, ActivityIndicator, ScrollView, Modal } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from 'expo-router';
import { registerForPushNotificationsAsync } from '../_layout';

const API_URL = 'https://www.rps-mgmtools.online:16908';

export default function ClientDashboardScreen() {
  const { user, logout } = useAuth();
  const router = useRouter();

  // Dashboard State
  const [clients, setClients] = useState<any[]>([]);
  const [loadingClients, setLoadingClients] = useState(false);

  // Added Dashboard Features State
  const [searchTerm, setSearchTerm] = useState('');
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [swapModal, setSwapModal] = useState({ 
    isOpen: false, 
    client: null as any, 
    pppoe_username: '', 
    pppoe_password: '', 
    router_model: '', 
    router_web_user: 'admin', 
    router_web_pass: '', 
    modem_mac_address: '', 
    modem_serial: '' 
  });
  const [activeGhosts, setActiveGhosts] = useState<any[]>([]);
  const [showGhosts, setShowGhosts] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [routerStatus, setRouterStatus] = useState(true);

  const fetchDashboard = async () => {
    setLoadingClients(true);
    try {
      const token = await AsyncStorage.getItem('token');
      const response = await axios.get(`${API_URL}/api/clients/dashboard`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setClients(response.data.clients || []);
      setRouterStatus(response.data.router_online);
    } catch (error) {
      setRouterStatus(false);
    } finally {
      setLoadingClients(false);
    }
  };

  // Fetch clients automatically when user logs in
  // (Moved below the functions so they are declared before they are called)
  useEffect(() => {
    fetchDashboard(); // Initial fetch
    const interval = setInterval(fetchDashboard, 30000);
    return () => clearInterval(interval);
  }, []);

  // --- HELPER: ROLE COLOR CODING ---
  const getRoleStyles = (role: string) => {
    switch (role?.toLowerCase()) {
      case 'admin':
        return { bg: 'rgba(127, 29, 29, 0.5)', text: '#fca5a5', border: '#b91c1c' };
      case 'tech':
        return { bg: '#22d3ee', text: '#000000', border: '#06b6d4' };
      case 'installer':
        return { bg: 'rgba(120, 53, 15, 0.5)', text: '#fcd34d', border: '#b45309' };
      case 'lineman':
        return { bg: 'rgba(6, 78, 59, 0.5)', text: '#6ee7b7', border: '#047857' };
      case 'repairman':
        return { bg: 'rgba(113, 63, 18, 0.5)', text: '#fde047', border: '#a16207' };
      default:
        return { bg: '#374151', text: '#d1d5db', border: '#4b5563' };
    }
  };

  // --- HELPER FUNCTIONS ---
  const currentDay = new Date().getDate();

  const isFirstMonth = (dateString: string) => {
    if (!dateString) return false;
    const isoDate = dateString.split('T')[0];
    const [year, month] = isoDate.split('-').map(Number);
    const now = new Date();
    return year === now.getFullYear() && month === now.getMonth() + 1;
  };

  const getLateDuration = (dateString: string) => {
    if (!dateString) return '';
    const due = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - due.getTime();
    if (diff < 0) return 'Late';
    const totalDays = Math.floor(diff / (1000 * 60 * 60 * 24));
    if (totalDays < 30) return `${totalDays} days late`;
    const months = Math.floor(totalDays / 30);
    const days = totalDays % 30;
    return `${months} mos ${days} days late`;
  };

  const isPastDue = (dateString: string) => {
    if (!dateString) return false;
    const isoDate = dateString.split('T')[0];
    const [y, m, d] = isoDate.split('-').map(Number);
    const dueMidnight = new Date(y, m - 1, d);
    const todayMidnight = new Date();
    todayMidnight.setHours(0, 0, 0, 0);
    return todayMidnight > dueMidnight;
  };

  // --- ACTION HANDLERS ---
  const handleArchive = async (subId: number) => {
    Alert.alert("Archive Client?", "This will hide client, free NAP port, reset modem, and disconnect session.", [
      { text: "Cancel", style: "cancel" },
      { text: "Archive", style: "destructive", onPress: async () => {
        try {
          const token = await AsyncStorage.getItem('token'); //
          await axios.put(`${API_URL}/api/clients/archive/${subId}`, {}, { headers: { Authorization: `Bearer ${token}` } }); //
          fetchDashboard(); 
        } catch (err: any) { Alert.alert('Error', err.response?.data?.error || 'Failed to archive.'); }
      }}
    ]);
  };

  const handleForceRestore = async (subId: number, pppoe: string) => {
    Alert.alert("Force Restore?", `Restore connection for ${pppoe}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Restore", onPress: async () => {
        try {
          const token = await AsyncStorage.getItem('token');
          await axios.put(`${API_URL}/api/clients/restore/${subId}`, {}, { headers: { Authorization: `Bearer ${token}` } });
          fetchDashboard();
        } catch (err: any) { Alert.alert('Error', err.response?.data?.error || 'Failed to restore.'); }
      }}
    ]);
  };

  const handleTerminate = async (subId: number, pppoe: string) => {
    Alert.alert("Cut Line?", `Terminate ${pppoe} and move to NON_PAYMENT?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Cut Line", style: "destructive", onPress: async () => {
        try {
          const token = await AsyncStorage.getItem('token');
          await axios.put(`${API_URL}/api/clients/terminate/${subId}`, {}, { headers: { Authorization: `Bearer ${token}` } });
          fetchDashboard();
        } catch (err: any) { Alert.alert('Error', err.response?.data?.error || 'Failed to terminate.'); }
      }}
    ]);
  };

  const handleOpenSwapModal = (client: any) => {
    setSwapModal({
      isOpen: true,
      client,
      pppoe_username: client.pppoe_username || '',
      pppoe_password: client.pppoe_password || '',
      router_model: client.router_model || '',
      router_web_user: client.router_web_user || 'admin',
      router_web_pass: client.router_web_pass || '',
      modem_mac_address: client.modem_mac_address || '',
      modem_serial: client.modem_serial || ''
    });
  };

  const handleGenerateSwapPPPoE = () => {
    if (!swapModal.client) return;
    const firstName = swapModal.client.first_name ? swapModal.client.first_name.trim().replace(/\s+/g, '') : 'User';
    const lastName = swapModal.client.last_name ? swapModal.client.last_name.trim().replace(/\s+/g, '') : 'Name';
    const randomHex = Math.floor(Math.random() * 65535).toString(16).padStart(4, '0');
    const pppoeUser = `${firstName}_${lastName}_${randomHex}`; // Append hex to ensure uniqueness during swap
    const pppoePass = Math.random().toString(36).slice(-8).padStart(8, '0');
    setSwapModal(prev => ({ ...prev, pppoe_username: pppoeUser, pppoe_password: pppoePass }));
  };

  const handleSwapSubmit = async () => {
    if (!swapModal.pppoe_username || !swapModal.pppoe_password) return Alert.alert("Error", "PPPoE Username and Password are required.");
    try {
      const token = await AsyncStorage.getItem('token');
      await axios.put(`${API_URL}/api/clients/update-pppoe/${swapModal.client.sub_id}`, swapModal, { headers: { Authorization: `Bearer ${token}` } });
      setSwapModal({ isOpen: false, client: null, pppoe_username: '', pppoe_password: '', router_model: '', router_web_user: 'admin', router_web_pass: '', modem_mac_address: '', modem_serial: '' });
      fetchDashboard();
      Alert.alert('Success', 'Hardware swapped successfully!');
    } catch (err) { Alert.alert('Error', 'Failed to swap modem.'); }
  };

  const fetchActiveGhosts = async () => {
    setIsScanning(true);
    try {
        const token = await AsyncStorage.getItem('token');
        const res = await axios.get(`${API_URL}/api/clients/active-ghosts`, { headers: { Authorization: `Bearer ${token}` } });
        setActiveGhosts(res.data);
        setShowGhosts(true);
    } catch (err) { Alert.alert("Error", "Failed to scan for active ghosts."); } 
    finally { setIsScanning(false); }
  };

  const handleKillGhost = async (mikrotikId: string, name: string) => {
    Alert.alert("Kill Session?", `Forcefully disconnect ${name}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Nuke Secret", style: "destructive", onPress: async () => {
        try {
            const token = await AsyncStorage.getItem('token');
            await axios.delete(`${API_URL}/api/network/rogue/${name}`, { headers: { Authorization: `Bearer ${token}` } });
            fetchActiveGhosts(); 
        } catch (err) { Alert.alert('Error', 'Failed to delete rogue secret from MikroTik.'); }
      }}
    ]);
  };

  const handleEnablePush = async () => {
    try {
      const token = await registerForPushNotificationsAsync();
      if (token) {
        const jwt = await AsyncStorage.getItem('token');
        await axios.post(`${API_URL}/api/auth/save-push-token`, 
          { push_token: token }, 
          { headers: { Authorization: `Bearer ${jwt}` } }
        );
        Alert.alert('Success', 'Push notifications enabled for this device!');
      } else {
        Alert.alert('Notice', 'Push notifications are not supported or permission was denied.');
      }
    } catch (err) {
      Alert.alert('Error', 'Failed to enable push notifications.');
    }
  };

  // --- FILTER & COUNTERS LOGIC ---
  const counts = clients.reduce((acc: any, client: any) => {
    acc.all++;
    if (client.sub_status !== 'Terminated' && !client.is_online && client.sub_status === 'active' && !isPastDue(client.oldest_unpaid_date)) acc.techIssues++;
    if (client.sub_status !== 'Terminated' && isPastDue(client.oldest_unpaid_date)) acc.late++;
    if (client.sub_status !== 'Terminated' && client.due_day === currentDay && client.sub_status === 'active' && !isFirstMonth(client.start_date)) acc.dueToday++;
    if (client.sub_status === 'Terminated') acc.terminated++;
    return acc;
  }, { all: 0, techIssues: 0, late: 0, dueToday: 0, terminated: 0 });
  
  const filteredClients = clients.filter((c: any) => {
    const searchStr = `${c.first_name} ${c.last_name} ${c.pppoe_username} ${c.nap_name || ''}`.toLowerCase();
    if (!searchStr.includes(searchTerm.toLowerCase())) return false;
    if (activeFilter === 'TECH_ISSUE') return !c.is_online && c.sub_status === 'active' && !isPastDue(c.oldest_unpaid_date);
    if (activeFilter === 'LATE') return isPastDue(c.oldest_unpaid_date) && c.sub_status !== 'Terminated';
    if (activeFilter === 'DUE_TODAY') return c.due_day === currentDay && c.sub_status === 'active' && !isFirstMonth(c.start_date);
    if (activeFilter === 'TERMINATED') return c.sub_status === 'Terminated';
    return true; 
  });

  const roleStyles = getRoleStyles(user?.role || '');
  // --- MOBILE DASHBOARD (CARD LAYOUT) ---
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        {/* Top App Bar */}
        <View style={styles.dashboardHeader}>
          <View>
            <Text style={styles.dashboardTitle}>Dashboard</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6, gap: 6 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#10b981' }} />
              <Text style={{ color: '#e5e7eb', fontWeight: 'bold', fontSize: 14 }}>{user?.username}</Text>
              <View style={{ backgroundColor: roleStyles.bg, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, borderWidth: 1, borderColor: roleStyles.border }}>
                <Text style={{ color: roleStyles.text, fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase' }}>
                  {user?.role === 'tech' ? '🛠️ ' : ''}{user?.role}
                </Text>
              </View>
            </View>
          </View>
          <TouchableOpacity style={styles.logoutButtonTop} onPress={logout}>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
        </View>

        {/* Quick Actions ScrollView */}
        <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
             <TouchableOpacity style={[styles.quickActionBtn, {borderColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.2)'}]} onPress={handleEnablePush}>
               <Text style={[styles.quickActionText, {color: '#34d399'}]}>🔔 Enable Alerts</Text>
             </TouchableOpacity>
             <TouchableOpacity style={[styles.quickActionBtn, {borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.2)'}]} onPress={() => router.push('/register')}>
               <Text style={[styles.quickActionText, {color: '#60a5fa'}]}>➕ Register Client</Text>
             </TouchableOpacity>
             <TouchableOpacity style={[styles.quickActionBtn, {borderColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.2)'}]} onPress={() => router.push('/staff')}>
               <Text style={[styles.quickActionText, {color: '#34d399'}]}>👷‍♂️ Staff Management</Text>
             </TouchableOpacity>
             <TouchableOpacity style={[styles.quickActionBtn, {borderColor: '#ea580c', backgroundColor: 'rgba(234, 88, 12, 0.2)'}]} onPress={fetchActiveGhosts}>
               <Text style={[styles.quickActionText, {color: '#fb923c'}]}>👻 Scan Ghosts</Text>
             </TouchableOpacity>
          </ScrollView>
        </View>

        {/* Search */}
        <View style={{ padding: 16, paddingBottom: 0 }}>
          <TextInput
            style={styles.searchInput}
            placeholder="Search name, PPPoE, or NAP..."
            placeholderTextColor="#6b7280"
            value={searchTerm}
            onChangeText={setSearchTerm}
          />
        </View>

        {/* Filters */}
        <View style={{ paddingVertical: 12 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}>
            <TouchableOpacity onPress={() => setActiveFilter('ALL')} style={[styles.filterChip, activeFilter === 'ALL' && styles.filterChipActive]}>
              <Text style={[styles.filterChipText, activeFilter === 'ALL' && styles.filterChipTextActive]}>All ({counts.all})</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setActiveFilter('TECH_ISSUE')} style={[styles.filterChip, activeFilter === 'TECH_ISSUE' && styles.filterChipActiveWarning]}>
              <Text style={[styles.filterChipText, activeFilter === 'TECH_ISSUE' && styles.filterChipTextActiveWarning]}>⚠️ Tech ({counts.techIssues})</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setActiveFilter('LATE')} style={[styles.filterChip, activeFilter === 'LATE' && styles.filterChipActiveDanger]}>
              <Text style={[styles.filterChipText, activeFilter === 'LATE' && styles.filterChipTextActiveDanger]}>🔴 Late ({counts.late})</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setActiveFilter('DUE_TODAY')} style={[styles.filterChip, activeFilter === 'DUE_TODAY' && styles.filterChipActiveSuccess]}>
              <Text style={[styles.filterChipText, activeFilter === 'DUE_TODAY' && styles.filterChipTextActiveSuccess]}>📅 Due ({counts.dueToday})</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setActiveFilter('TERMINATED')} style={[styles.filterChip, activeFilter === 'TERMINATED' && styles.filterChipActive]}>
              <Text style={[styles.filterChipText, activeFilter === 'TERMINATED' && styles.filterChipTextActive]}>🚫 Terminated ({counts.terminated})</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>

        {!routerStatus && (
          <View style={{backgroundColor: '#7f1d1d', padding: 8, alignItems: 'center'}}>
            <Text style={{color: '#fca5a5', fontSize: 12, fontWeight: 'bold'}}>⚠️ Router Offline. Showing cached data.</Text>
          </View>
        )}

        {/* Client List */}
        {loadingClients ? (
          <View style={styles.centerContent}>
            <ActivityIndicator size="large" color="#3b82f6" />
            <Text style={styles.loadingText}>Loading Clients...</Text>
          </View>
        ) : (
          <FlatList
            data={filteredClients}
            keyExtractor={(item) => item.sub_id?.toString() || item.client_id?.toString()}
            contentContainerStyle={styles.listContainer}
            renderItem={({ item }) => (
              <TouchableOpacity activeOpacity={0.8} style={styles.card} onPress={() => router.push(`/client/${item.client_id}`)}>
                {/* Header of the Card */}
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.clientName} numberOfLines={1}>{item.first_name} {item.last_name}</Text>
                    <Text style={styles.planBadge}>{item.plan_name || 'No Plan'} • ₱{item.plan_price || 0}</Text>
                  </View>
                  <View style={{alignItems: 'flex-end'}}>
                    <View style={[styles.statusBadge, item.sub_status === 'active' ? styles.badgeActive : styles.badgeInactive]}>
                      <Text style={[styles.statusText, item.sub_status === 'active' ? styles.statusTextActive : styles.statusTextInactive]}>
                        {item.sub_status?.toUpperCase()}
                      </Text>
                    </View>
                    {item.is_online ? (
                      <Text style={{color: '#34d399', fontSize: 10, marginTop: 4, fontWeight: 'bold'}}>🟢 ONLINE</Text>
                    ) : (
                      <Text style={{color: '#fb923c', fontSize: 10, marginTop: 4, fontWeight: 'bold'}}>🟠 OFFLINE</Text>
                    )}
                  </View>
                </View>

                {/* Body of the Card */}
                <View style={styles.cardBody} >
                 
                 <View style={{display:'flex', flexDirection:'row', justifyContent:'space-between'}}>
                  <Text style={styles.detailText}>📞 {item.phone}</Text>
                  <Text style={[styles.detailText]} numberOfLines={2}> {item.address} 📍</Text>
                  </View>
                 <View style={{display:'flex', flexDirection:'row', justifyContent:'space-between'}}>
                 
                  <Text style={styles.detailText}>📡 {item.nap_name || 'No NAP'} • Port {item.port_number}</Text>

                  {/* Billing Status */}
                  <View style={{ marginTop: 4, marginBottom: 8 }}>
                      {isPastDue(item.oldest_unpaid_date) ? (
                          activeFilter === 'LATE' ? (
                              <Text style={{color: '#f87171', fontSize: 12, fontWeight: 'bold'}}>⚠️ {getLateDuration(item.oldest_unpaid_date)}</Text>
                          ) : (
                              <Text style={{color: '#f87171', fontSize: 12, fontWeight: 'bold'}}>🔴 LATE PAYMENT</Text>
                          )
                      ) : item.due_day === currentDay ? (
                          <Text style={{color: '#34d399', fontSize: 12, fontWeight: 'bold'}}>🟢 DUE TODAY</Text>
                      ) : (
                          <Text style={{color: '#9ca3af', fontSize: 12}}>Due: Day {item.due_day}</Text>
                      )}
                  </View>
                  </View>
                  <View style={styles.credentialsBox}>
                    <View>
                    <Text style={styles.credentialsBoxTitle}>PPPoE Credentials</Text>
                    <Text style={styles.monoText}>U: {item.pppoe_username}</Text>
                    <Text style={[styles.monoText, {marginBottom: 8}]}>P: {item.pppoe_password}</Text>

                  </View>
                  <View>

                    <Text style={styles.credentialsBoxTitle}>Router Web UI</Text>
                    <Text style={styles.monoText}>U: {item.web_username || 'N/A'}</Text>
                    <Text style={styles.monoText}>P: {item.web_password || 'N/A'}</Text>
                    </View>
                  </View>

                  {/* Actions */}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                      {(item.sub_status !== 'Terminated' && (activeFilter === 'TECH_ISSUE' || (!item.is_online && item.sub_status === 'active'))) && (
                          <TouchableOpacity onPress={() => handleOpenSwapModal(item)} style={styles.actionBtnWarning}>
                              <Text style={styles.actionBtnWarningText}>🔄 Swap</Text>
                          </TouchableOpacity>
                      )}
                      {(!item.nap_name || !item.port_number) && item.sub_status !== 'Terminated' && (
                          <TouchableOpacity onPress={() => router.push({ pathname: '/assign-port' as any, params: { clientId: item.client_id, clientName: `${item.first_name} ${item.last_name}` } })} style={styles.actionBtnInfo}>
                              <Text style={styles.actionBtnInfoText}>📍 Assign NAP Box</Text>
                          </TouchableOpacity>
                      )}
                      {item.sub_status === 'active' && isPastDue(item.oldest_unpaid_date) && (
                          <TouchableOpacity onPress={() => handleTerminate(item.sub_id, item.pppoe_username)} style={styles.actionBtnDanger}>
                              <Text style={styles.actionBtnDangerText}>✂️ Cut Line</Text>
                          </TouchableOpacity>
                      )}
                      {item.sub_status === 'Terminated' && (
                          <>
                              <TouchableOpacity onPress={() => handleForceRestore(item.sub_id, item.pppoe_username)} style={styles.actionBtnSuccess}>
                                  <Text style={styles.actionBtnSuccessText}>🔌 Restore</Text>
                              </TouchableOpacity>
                              <TouchableOpacity onPress={() => handleArchive(item.sub_id)} style={styles.actionBtnSecondary}>
                                  <Text style={styles.actionBtnSecondaryText}>📦 Archive</Text>
                              </TouchableOpacity>
                          </>
                      )}
                  </View>
                </View>
              </TouchableOpacity>
            )}
          />
        )}

        {/* Swap Modem Modal */}
        <Modal visible={swapModal.isOpen} transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <ScrollView contentContainerStyle={styles.modalContent}>
              <View style={{flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16}}>
                <Text style={styles.modalTitle}>🔄 Replace Hardware</Text>
                <TouchableOpacity onPress={handleGenerateSwapPPPoE} style={{backgroundColor: '#3b82f6', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8}}>
                  <Text style={{color: '#fff', fontSize: 12, fontWeight: 'bold'}}>🎲 Auto-Gen PPPoE</Text>
                </TouchableOpacity>
              </View>
              {swapModal.client && (
                <Text style={styles.modalSubtitle}>Swapping modem for {swapModal.client.first_name} {swapModal.client.last_name}</Text>
              )}

              <View style={styles.group}>
                <Text style={styles.label}>PPPoE Username</Text>
                <TextInput style={styles.input} value={swapModal.pppoe_username} onChangeText={t => setSwapModal(prev => ({...prev, pppoe_username: t}))} />
              </View>
              <View style={styles.group}>
                <Text style={styles.label}>PPPoE Password</Text>
                <TextInput style={styles.input} value={swapModal.pppoe_password} onChangeText={t => setSwapModal(prev => ({...prev, pppoe_password: t}))} />
              </View>
              <View style={styles.group}>
                <Text style={styles.label}>Router Model</Text>
                <TextInput style={styles.input} value={swapModal.router_model} onChangeText={t => setSwapModal(prev => ({...prev, router_model: t}))} />
              </View>
              <View style={styles.group}>
                <Text style={styles.label}>Web UI User</Text>
                <TextInput style={styles.input} value={swapModal.router_web_user} onChangeText={t => setSwapModal(prev => ({...prev, router_web_user: t}))} />
              </View>
              <View style={styles.group}>
                <Text style={styles.label}>Web UI Pass</Text>
                <TextInput style={styles.input} value={swapModal.router_web_pass} onChangeText={t => setSwapModal(prev => ({...prev, router_web_pass: t}))} />
              </View>
              <View style={styles.group}>
                <Text style={styles.label}>MAC Address (Optional)</Text>
                <TextInput style={styles.input} value={swapModal.modem_mac_address} onChangeText={t => setSwapModal(prev => ({...prev, modem_mac_address: t}))} />
              </View>
              <View style={styles.group}>
                <Text style={styles.label}>Serial Number (Optional)</Text>
                <TextInput style={styles.input} value={swapModal.modem_serial} onChangeText={t => setSwapModal(prev => ({...prev, modem_serial: t}))} />
              </View>

              <View style={{flexDirection: 'row', gap: 10}}>
                <TouchableOpacity style={[styles.button, {flex: 1, backgroundColor: '#374151'}]} onPress={() => setSwapModal({isOpen: false, client: null, pppoe_username: '', pppoe_password: '', router_model: '', router_web_user: 'admin', router_web_pass: '', modem_mac_address: '', modem_serial: ''})}>
                   <Text style={styles.buttonText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.button, {flex: 1, backgroundColor: '#ea580c', opacity: (swapModal.pppoe_username && swapModal.pppoe_password) ? 1 : 0.5}]} disabled={!swapModal.pppoe_username || !swapModal.pppoe_password} onPress={handleSwapSubmit}>
                   <Text style={styles.buttonText}>Swap</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </Modal>

        {/* Ghosts Modal */}
        <Modal visible={showGhosts} transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={{flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16}}>
                 <Text style={[styles.modalTitle, {color: '#ea580c', marginBottom: 0}]}>Live Ghosts ({activeGhosts.length})</Text>
                 <TouchableOpacity onPress={() => setShowGhosts(false)}>
                   <Text style={{color: '#9ca3af', fontSize: 18, fontWeight: 'bold'}}>✕</Text>
                 </TouchableOpacity>
              </View>
              {activeGhosts.length === 0 ? (
                 <Text style={{color: '#34d399', textAlign: 'center', marginVertical: 20}}>All clear! No unknown sessions.</Text>
              ) : (
                 <FlatList 
                   data={activeGhosts}
                   keyExtractor={item => item.name}
                   style={{maxHeight: 350}}
                   renderItem={({item}) => (
                      <View style={{backgroundColor: '#111827', padding: 12, borderRadius: 8, marginBottom: 8, borderWidth: 1, borderColor: '#374151'}}>
                         <Text style={{color: '#fdba74', fontWeight: 'bold', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace'}}>{item.name}</Text>
                         <Text style={{color: '#9ca3af', fontSize: 12, marginTop: 4}}>{item.address} • MAC: {item.caller_id}</Text>
                         <Text style={{color: '#9ca3af', fontSize: 12}}>Uptime: {item.uptime}</Text>
                         <TouchableOpacity onPress={() => handleKillGhost(item.name, item.name)} style={[styles.actionBtnDanger, {marginTop: 8, alignItems: 'center'}]}>
                            <Text style={styles.actionBtnDangerText}>Terminate Session</Text>
                         </TouchableOpacity>
                      </View>
                   )}
                 />
              )}
            </View>
          </View>
        </Modal>

      </SafeAreaView>
    );
}

// React Native uses "StyleSheet" instead of CSS or Tailwind by default
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111827' },
  content: { flex: 1, justifyContent: 'center', padding: 24 },
  header: { alignItems: 'center', marginBottom: 48 },
  title: { fontSize: 36, fontWeight: '900', color: '#ffffff', marginBottom: 8 },
  subtitle: { fontSize: 16, color: '#9ca3af' },
  form: { width: '100%' },
  label: { color: '#d1d5db', fontSize: 14, fontWeight: '600', marginBottom: 8, marginLeft: 4, textTransform: 'uppercase' },
  input: { width: '100%', backgroundColor: '#1f2937', borderColor: '#374151', borderWidth: 1, color: '#ffffff', padding: 16, borderRadius: 12, marginBottom: 20, fontSize: 16 },
  button: { width: '100%', backgroundColor: '#2563eb', padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 10 },
  buttonText: { color: '#ffffff', fontWeight: 'bold', fontSize: 18 },
  
  // Dashboard Styles
  dashboardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: '#374151', backgroundColor: '#111827' },
  dashboardTitle: { fontSize: 24, fontWeight: 'bold', color: '#ffffff' },
  dashboardSubtitle: { fontSize: 14, color: '#9ca3af' },
  logoutButtonTop: { backgroundColor: '#ef4444', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  logoutText: { color: '#ffffff', fontWeight: 'bold', fontSize: 12 },
  centerContent: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { color: '#9ca3af', marginTop: 12 },
  listContainer: { padding: 16 },
  card: { backgroundColor: '#1f2937', borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: '#374151' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  clientName: { fontSize: 18, fontWeight: 'bold', color: '#ffffff', marginBottom: 4 },
  planBadge: { fontSize: 13, color: '#60a5fa', fontWeight: '600' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 1 },
  badgeActive: { backgroundColor: 'rgba(16, 185, 129, 0.1)', borderColor: 'rgba(16, 185, 129, 0.3)' },
  badgeInactive: { backgroundColor: 'rgba(239, 68, 68, 0.1)', borderColor: 'rgba(239, 68, 68, 0.3)' },
  statusText: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  statusTextActive: { color: '#34d399' },
  statusTextInactive: { color: '#f87171' },
  cardBody: { marginTop: 4 },
  detailText: { color: '#d1d5db', fontSize: 14, marginBottom: 6 },
  credentialsBox: {display:'flex', flexDirection:'row', justifyContent:'space-between',backgroundColor: '#111827', padding: 12, borderRadius: 8, marginTop: 8, borderWidth: 1, borderColor: '#374151' },
  monoText: { color: '#a78bfa', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 13, marginBottom: 4 },
  
  // New Dashboard Additions & Refinements
  credentialsBoxTitle: { color: '#9ca3af', fontSize: 10, fontWeight: 'bold', textTransform: 'uppercase', marginBottom: 4 },
  separator: { height: 1, backgroundColor: '#374151', marginVertical: 8 },
  searchInput: { backgroundColor: '#1f2937', color: '#ffffff', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: '#374151', fontSize: 16 },
  filterChip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: '#1f2937', borderWidth: 1, borderColor: '#374151' },
  filterChipActive: { backgroundColor: 'rgba(37, 99, 235, 0.2)', borderColor: '#3b82f6' },
  filterChipActiveWarning: { backgroundColor: 'rgba(234, 88, 12, 0.2)', borderColor: '#ea580c' },
  filterChipActiveDanger: { backgroundColor: 'rgba(220, 38, 38, 0.2)', borderColor: '#ef4444' },
  filterChipActiveSuccess: { backgroundColor: 'rgba(16, 185, 129, 0.2)', borderColor: '#10b981' },
  filterChipText: { color: '#9ca3af', fontWeight: '600', fontSize: 12, textTransform: 'uppercase' },
  filterChipTextActive: { color: '#60a5fa' },
  filterChipTextActiveWarning: { color: '#fb923c' },
  filterChipTextActiveDanger: { color: '#f87171' },
  filterChipTextActiveSuccess: { color: '#34d399' },
  ghostBtn: { backgroundColor: 'rgba(234, 88, 12, 0.2)', borderColor: '#ea580c', borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, justifyContent: 'center' },
  ghostBtnText: { color: '#fb923c', fontWeight: 'bold', fontSize: 12 },
  quickActionBtn: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, borderWidth: 1 },
  quickActionText: { fontWeight: 'bold', fontSize: 14 },
  actionBtnWarning: { backgroundColor: 'rgba(234, 88, 12, 0.2)', borderColor: '#ea580c', borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  actionBtnWarningText: { color: '#fb923c', fontWeight: 'bold', fontSize: 12 },
  actionBtnDanger: { backgroundColor: 'rgba(220, 38, 38, 0.2)', borderColor: '#ef4444', borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  actionBtnDangerText: { color: '#f87171', fontWeight: 'bold', fontSize: 12 },
  actionBtnSuccess: { backgroundColor: 'rgba(16, 185, 129, 0.2)', borderColor: '#10b981', borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  actionBtnSuccessText: { color: '#34d399', fontWeight: 'bold', fontSize: 12 },
  actionBtnInfo: { backgroundColor: 'rgba(59, 130, 246, 0.2)', borderColor: '#3b82f6', borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  actionBtnInfoText: { color: '#60a5fa', fontWeight: 'bold', fontSize: 12 },
  actionBtnSecondary: { backgroundColor: '#374151', borderColor: '#4b5563', borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  actionBtnSecondaryText: { color: '#9ca3af', fontWeight: 'bold', fontSize: 12 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 20 },
  modalContent: { backgroundColor: '#1f2937', borderRadius: 16, padding: 20, borderWidth: 1, borderColor: '#374151' },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#fff', marginBottom: 8 },
  modalSubtitle: { fontSize: 14, color: '#9ca3af', marginBottom: 16 },
  group: { marginBottom: 16 },
  selectBtn: { padding: 12, borderRadius: 8, backgroundColor: '#111827', borderWidth: 1, borderColor: '#374151', marginBottom: 8 },
  selectBtnActive: { borderColor: '#3b82f6', backgroundColor: 'rgba(37, 99, 235, 0.2)' }
});
