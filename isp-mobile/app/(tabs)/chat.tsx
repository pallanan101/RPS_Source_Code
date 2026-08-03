import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, TextInput, TouchableOpacity, FlatList, KeyboardAvoidingView, Platform, ScrollView, Modal, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { Ionicons } from '@expo/vector-icons';

const API_URL = 'https://www.rps-mgmtools.online:16908';

export default function ChatScreen() {
  const { user } = useAuth();
  const { socket } = useSocket();
  
  // Main Navigation State
  const [activeTab, setActiveTab] = useState<'team' | 'support'>('team');
  
  // Team Chat State
  const [messages, setMessages] = useState<any[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [onlineUsers, setOnlineUsers] = useState<any[]>([]);
  const [showOnlineList, setShowOnlineList] = useState(false);
  
  // Support Chat State
  const [clients, setClients] = useState<any[]>([]);
  const [activeChats, setActiveChats] = useState<any[]>([]);
  const [selectedClient, setSelectedClient] = useState<any>(null);
  const [supportMessages, setSupportMessages] = useState<any[]>([]);
  const [supportNewMessage, setSupportNewMessage] = useState('');

  // Logs State
  const [clientActiveTab, setClientActiveTab] = useState<'chat' | 'connection'>('chat');
  const [connectionLogs, setConnectionLogs] = useState<any[]>([]);
  const [systemLogs, setSystemLogs] = useState<any[]>([]);
  const [showSystemLogs, setShowSystemLogs] = useState(false);

  const teamListRef = useRef<FlatList>(null);
  const supportListRef = useRef<FlatList>(null);

  // 1. INITIAL LOAD: Fetch data
  useEffect(() => {
    const fetchData = async () => {
      try {
        const token = await AsyncStorage.getItem('token');
        const headers = { Authorization: `Bearer ${token}` };
        
        const [teamRes, clientsRes, supportRes] = await Promise.all([
          axios.get(`${API_URL}/api/chat/messages`, { headers }),
          axios.get(`${API_URL}/api/clients/dashboard`, { headers }),
          axios.get(`${API_URL}/api/support/active-chats`, { headers })
        ]);
        
        setMessages(teamRes.data);
        setClients(clientsRes.data.clients || []);
        
        const formattedChats = (supportRes.data || []).map((chat: any) => {
            const { client_id, ...rest } = chat;
            return { ...rest, room_user_id: client_id };
        });
        setActiveChats(formattedChats);
      } catch (err) { console.error('Failed to load initial chat data'); }
    };
    fetchData();
  }, []);

  // 2. GLOBAL SOCKET LISTENERS
  useEffect(() => {
    if (!socket) return;

    const handleTeamMessage = (msg: any) => setMessages(prev => [...prev, msg]);
    const handleOnlineUsers = (users: any) => setOnlineUsers(users);
    const handleAdminSupportMessage = (msg: any) => {
      setActiveChats(prev => {
        const exists = prev.find(c => c.room_user_id === msg.client_id);
        if (exists) {
          return prev.map(c => 
            c.room_user_id === msg.client_id ? { ...c, latest_message: msg.message, latest_time: msg.created_at, sender_id: msg.sender_id, is_read: false } : c
          ).sort((a,b) => new Date(b.latest_time).getTime() - new Date(a.latest_time).getTime());
        } else {
          return [{ room_user_id: msg.client_id, latest_message: msg.message, latest_time: msg.created_at, sender_id: msg.sender_id, is_read: false }, ...prev];
        }
      });
    };

    socket.on('new-message', handleTeamMessage);
    socket.on('online-users', handleOnlineUsers);
    socket.on('admin-support-message', handleAdminSupportMessage);

    return () => {
      socket.off('new-message', handleTeamMessage);
      socket.off('online-users', handleOnlineUsers);
      socket.off('admin-support-message', handleAdminSupportMessage);
    };
  }, [socket]);

  // 3. ACTIVE CLIENT ROOM LISTENER
  useEffect(() => {
    if (!selectedClient || !socket) return;

    const fetchSupportRoom = async () => {
      try {
        const token = await AsyncStorage.getItem('token');
        const headers = { Authorization: `Bearer ${token}` };
        
        // Fetch messages
        const res = await axios.get(`${API_URL}/api/support/${selectedClient.user_id}/messages`, { headers });
        setSupportMessages(res.data);
        
        // Clear unread dot locally and in DB
        setActiveChats(prev => prev.map(c => c.room_user_id === selectedClient.user_id ? { ...c, is_read: true } : c));
        axios.put(`${API_URL}/api/support/${selectedClient.user_id}/mark-read`, {}, { headers }).catch(e => {});
      } catch (err) { console.error('Failed to load support room'); }
    };
    fetchSupportRoom();

    const eventName = `support-message-${selectedClient.user_id}`;
    const handleSupportMsg = (msg: any) => setSupportMessages(prev => [...prev, msg]);
    
    socket.on(eventName, handleSupportMsg);
    return () => { socket.off(eventName, handleSupportMsg); };
  }, [selectedClient, socket]);

  // 4. FETCH LOGS
  useEffect(() => {
    if (!selectedClient || clientActiveTab !== 'connection') return;
    const fetchConnLogs = async () => {
      try {
        const token = await AsyncStorage.getItem('token');
        const res = await axios.get(`${API_URL}/api/mikrotik/connection-logs/${selectedClient.pppoe_username}`, { headers: { Authorization: `Bearer ${token}` } });
        setConnectionLogs(res.data);
      } catch (err) { console.error('Failed to load connection logs'); }
    };
    fetchConnLogs();
  }, [selectedClient, clientActiveTab]);

  const handleOpenSystemLogs = async () => {
    setShowSystemLogs(true);
    try {
      const token = await AsyncStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/mikrotik/system-logs`, { headers: { Authorization: `Bearer ${token}` } });
      setSystemLogs(res.data);
    } catch (err) { console.error('Failed to load system logs'); }
  };

  // --- ACTION HANDLERS ---
  const handleSend = async () => {
    if (!newMessage.trim()) return;
    const text = newMessage;
    setNewMessage('');
    try {
      const token = await AsyncStorage.getItem('token');
      await axios.post(`${API_URL}/api/chat/send`, { message: text }, { headers: { Authorization: `Bearer ${token}` } });
    } catch (err) { console.error('Failed to send message'); }
  };

  const handleSendSupport = async () => {
    if (!supportNewMessage.trim() || !selectedClient) return;
    const text = supportNewMessage;
    setSupportNewMessage('');
    try {
      const token = await AsyncStorage.getItem('token');
      await axios.post(`${API_URL}/api/support/${selectedClient.user_id}/send`, { message: text }, { headers: { Authorization: `Bearer ${token}` } });
    } catch (err) { console.error('Failed to send support message'); }
  };

  // --- RENDERERS ---
  const renderMessage = ({ item }: { item: any }) => {
    const isMe = item.sender_id === user?.id;
    return (
      <View style={[styles.msgWrapper, isMe ? styles.msgWrapperMe : styles.msgWrapperOther]}>
        {!isMe && (
          <View style={styles.senderInfo}>
            <Text style={styles.senderName}>{item.sender_name}</Text>
            {item.sender_role && (
              <View style={styles.roleBadge}>
                <Text style={styles.roleText}>{item.sender_role?.toUpperCase()}</Text>
              </View>
            )}
          </View>
        )}
        <View style={[styles.bubble, isMe ? styles.bubbleMe : styles.bubbleOther]}>
          <Text style={[styles.msgText, isMe ? styles.msgTextMe : styles.msgTextOther]}>{item.message}</Text>
        </View>
        <Text style={[styles.timestamp, isMe ? styles.timestampMe : styles.timestampOther]}>
          {new Date(item.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
        </Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 60 : 0} style={{flex: 1}}>
        
        {/* DYNAMIC HEADER */}
        {!selectedClient ? (
          <View style={{backgroundColor: '#1f2937', zIndex: 10}}>
            <View style={styles.header}>
              <View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="chatbubbles" size={26} color="#ffffff" />
                  <Text style={styles.title}>Communications</Text>
                </View>
                <Text style={[styles.subtitle, { marginTop: 4 }]}>Team & Client Support</Text>
              </View>
              <TouchableOpacity style={styles.onlineBadgeBtn} onPress={() => setShowOnlineList(!showOnlineList)}>
                <View style={styles.dot} />
                <Text style={styles.onlineText}>{onlineUsers.length} Online</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.tabContainer}>
              <TouchableOpacity style={[styles.tab, activeTab === 'team' && styles.activeTab]} onPress={() => setActiveTab('team')}>
                <Text style={[styles.tabText, activeTab === 'team' && styles.activeTabText]}>👷‍♂️ Team Chat</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.tab, activeTab === 'support' && styles.activeTab]} onPress={() => setActiveTab('support')}>
                <Text style={[styles.tabText, activeTab === 'support' && styles.activeTabText]}>
                  🎧 Support Desk 
                  {activeChats.some(c => c.is_read === false && c.sender_id !== user?.id) && <Text style={{color: '#f87171'}}> •</Text>}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={{backgroundColor: '#1f2937', zIndex: 10}}>
            <View style={styles.header}>
              <TouchableOpacity onPress={() => { setSelectedClient(null); setClientActiveTab('chat'); }} style={{marginRight: 12}}>
                <Ionicons name="arrow-back" size={24} color="#60a5fa" />
              </TouchableOpacity>
              <View style={{flex: 1}}>
                <Text style={styles.title} numberOfLines={1}>{selectedClient.first_name} {selectedClient.last_name}</Text>
                <Text style={styles.subtitle} numberOfLines={1}>{selectedClient.pppoe_username}</Text>
              </View>
              {selectedClient.is_online ? (
                 <View style={styles.onlineBadgeBtn}><View style={styles.dot} /><Text style={styles.onlineText}>Active</Text></View>
              ) : (
                 <View style={[styles.onlineBadgeBtn, {backgroundColor: '#374151', borderColor: '#4b5563'}]}><View style={[styles.dot, {backgroundColor: '#9ca3af', shadowOpacity: 0}]} /><Text style={[styles.onlineText, {color: '#d1d5db'}]}>Offline</Text></View>
              )}
            </View>
            <View style={styles.clientTabContainer}>
              <TouchableOpacity style={[styles.clientTab, clientActiveTab === 'chat' && styles.clientActiveTab]} onPress={() => setClientActiveTab('chat')}>
                <Text style={[styles.clientTabText, clientActiveTab === 'chat' && styles.clientActiveTabText]}>💬 Chat</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.clientTab, clientActiveTab === 'connection' && styles.clientActiveTab]} onPress={() => setClientActiveTab('connection')}>
                <Text style={[styles.clientTabText, clientActiveTab === 'connection' && styles.clientActiveTabText]}>📡 Diagnostics</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ONLINE USERS OVERLAY */}
        {showOnlineList && !selectedClient && (
          <View style={styles.onlineListOverlay}>
            <View style={styles.onlineListHeader}>
              <Text style={styles.onlineListTitle}>Online Now</Text>
              <TouchableOpacity onPress={() => setShowOnlineList(false)}>
                <Text style={styles.closeText}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.onlineListScroll}>
              {onlineUsers.map((u: any) => (
                <View key={u.id} style={styles.onlineUserRow}>
                  <View style={styles.dot} />
                  <Text style={styles.onlineUserName}>{u.name}</Text>
                  <View style={styles.roleBadge}>
                    <Text style={styles.roleText}>{u.role === 'tech' ? '🛠️ ' : ''}{u.role?.toUpperCase()}</Text>
                  </View>
                </View>
              ))}
            </ScrollView>
          </View>
        )}

        {/* MAIN CONTENT AREA */}
        {activeTab === 'team' && !selectedClient ? (
          <>
            <FlatList
              ref={teamListRef}
              data={messages}
              keyExtractor={item => item.id.toString()}
              renderItem={renderMessage}
              contentContainerStyle={{ padding: 16, paddingBottom: 24 }}
              onContentSizeChange={() => teamListRef.current?.scrollToEnd({animated: true})}
            />
            <View style={styles.inputArea}>
              <TextInput 
                style={styles.input} placeholder="Message Team..." placeholderTextColor="#9ca3af"
                value={newMessage} onChangeText={setNewMessage} multiline maxLength={500}
              />
              <TouchableOpacity style={[styles.sendBtn, !newMessage.trim() && { opacity: 0.6, backgroundColor: '#374151' }]} onPress={handleSend} disabled={!newMessage.trim()}>
                <Ionicons name="send" size={20} color={newMessage.trim() ? "#ffffff" : "#9ca3af"} style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            </View>
          </>
        ) : activeTab === 'support' && !selectedClient ? (
          <>
            <TouchableOpacity onPress={handleOpenSystemLogs} style={styles.systemLogsBtn}>
              <Text style={styles.systemLogsBtnText}>🖧 Global Router Terminal</Text>
            </TouchableOpacity>
            <FlatList
               data={activeChats.map(chat => ({ ...clients.find(c => c.user_id === chat.room_user_id), ...chat })).filter(c => c.first_name)}
               keyExtractor={item => item.room_user_id.toString()}
               contentContainerStyle={{ padding: 16 }}
               ListEmptyComponent={<Text style={{color: '#9ca3af', textAlign: 'center', marginTop: 40}}>No active support chats.</Text>}
               renderItem={({item}) => {
                 const isUnread = item.is_read === false && item.sender_id !== user?.id;
                 return (
                   <TouchableOpacity style={styles.supportCard} onPress={() => { setSelectedClient(item); setClientActiveTab('chat'); }}>
                     <View style={{flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4}}>
                       <View style={{flexDirection: 'row', alignItems: 'center', gap: 6}}>
                         {isUnread ? <View style={styles.unreadDot} /> : item.is_online ? <View style={[styles.unreadDot, {backgroundColor: '#10b981', shadowOpacity: 0}]} /> : <View style={[styles.unreadDot, {backgroundColor: '#4b5563', shadowOpacity: 0}]} />}
                         <Text style={[styles.supportName, isUnread && {color: '#fff'}]}>{item.first_name} {item.last_name}</Text>
                       </View>
                       <Text style={styles.supportTime}>{new Date(item.latest_time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</Text>
                     </View>
                     <Text style={[styles.supportMsg, isUnread && {color: '#e5e7eb', fontWeight: 'bold'}]} numberOfLines={1}>
                       {item.sender_id === user?.id ? "You: " : ""}{item.latest_message}
                     </Text>
                   </TouchableOpacity>
                 );
               }}
            />
          </>
        ) : (
          <>
            {clientActiveTab === 'chat' ? (
              <>
                <FlatList
                  ref={supportListRef}
                  data={supportMessages}
                  keyExtractor={item => item.id.toString()}
                  ListEmptyComponent={<Text style={{color: '#9ca3af', textAlign: 'center', marginTop: 40}}>No messages in this room yet.</Text>}
                  renderItem={renderMessage}
                  contentContainerStyle={{ padding: 16, paddingBottom: 24 }}
                  onContentSizeChange={() => supportListRef.current?.scrollToEnd({animated: true})}
                />
                <View style={styles.inputArea}>
                  <TextInput 
                    style={styles.input} placeholder={`Message ${selectedClient?.first_name}...`} placeholderTextColor="#9ca3af"
                    value={supportNewMessage} onChangeText={setSupportNewMessage} multiline maxLength={500}
                  />
                  <TouchableOpacity style={[styles.sendBtn, !supportNewMessage.trim() && { opacity: 0.6, backgroundColor: '#374151' }]} onPress={handleSendSupport} disabled={!supportNewMessage.trim()}>
                    <Ionicons name="send" size={20} color={supportNewMessage.trim() ? "#ffffff" : "#9ca3af"} style={{ marginLeft: 4 }} />
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <FlatList
                 data={connectionLogs}
                 keyExtractor={item => item.id.toString()}
                 contentContainerStyle={{ padding: 16 }}
                 ListEmptyComponent={<Text style={{color: '#9ca3af', textAlign: 'center', marginTop: 40}}>No connection drops logged recently.</Text>}
                 renderItem={({item}) => (
                   <View style={styles.connLogCard}>
                     <View>
                       <Text style={styles.connLogIp}>{item.ip_address || 'N/A'} • {item.mac_address || 'N/A'}</Text>
                       <Text style={styles.connLogTime}>{new Date(item.created_at).toLocaleString()}</Text>
                     </View>
                     <View style={[styles.connLogBadge, item.event_type === 'connected' ? styles.badgeSuccess : styles.badgeDanger]}>
                       <Text style={[styles.connLogBadgeText, item.event_type === 'connected' ? styles.textSuccess : styles.textDanger]}>{item.event_type.toUpperCase()}</Text>
                     </View>
                   </View>
                 )}
              />
            )}
          </>
        )}

      </KeyboardAvoidingView>

      {/* System Logs Modal */}
      <Modal visible={showSystemLogs} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { flex: 0.85, padding: 0, overflow: 'hidden' }]}>
            <View style={{flexDirection: 'row', justifyContent: 'space-between', padding: 16, backgroundColor: '#1f2937', borderBottomWidth: 1, borderBottomColor: '#374151'}}>
               <Text style={{fontSize: 16, fontWeight: 'bold', color: '#818cf8', textTransform: 'uppercase'}}>Raw Router Terminal</Text>
               <TouchableOpacity onPress={() => setShowSystemLogs(false)}>
                 <Text style={{color: '#9ca3af', fontSize: 18, fontWeight: 'bold'}}>✕</Text>
               </TouchableOpacity>
            </View>
            <ScrollView style={{ backgroundColor: '#000', padding: 12, flex: 1 }}>
               {systemLogs.length === 0 ? <ActivityIndicator color="#818cf8" style={{marginTop: 20}} /> : systemLogs.map((log, idx) => (
                 <View key={idx} style={{ flexDirection: 'row', marginBottom: 6 }}>
                   <Text style={{ color: '#6b7280', fontSize: 10, width: 70, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}>{log.time}</Text>
                   <Text style={{ color: '#3b82f6', fontSize: 10, width: 90, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }} numberOfLines={1}>[{log.topics}]</Text>
                   <Text style={{ color: '#34d399', fontSize: 10, flex: 1, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}>{log.message}</Text>
                 </View>
               ))}
               <View style={{height: 20}} />
            </ScrollView>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111827' },
  header: { padding: 20, backgroundColor: '#1f2937', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 24, fontWeight: 'bold', color: '#ffffff' },
  subtitle: { fontSize: 14, color: '#9ca3af' },
  tabContainer: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#374151' },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  activeTab: { borderBottomColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.1)' },
  tabText: { color: '#9ca3af', fontWeight: 'bold', fontSize: 14 },
  activeTabText: { color: '#60a5fa' },
  onlineBadgeBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16, 185, 129, 0.1)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(16, 185, 129, 0.3)' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#10b981', marginRight: 6, shadowColor: '#10b981', shadowOpacity: 0.8, shadowRadius: 4, shadowOffset: {width: 0, height: 0} },
  onlineText: { color: '#34d399', fontWeight: 'bold', fontSize: 12, letterSpacing: 0.5 },
  onlineListOverlay: { position: 'absolute', top: 90, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(17, 24, 39, 0.98)', zIndex: 20, padding: 16 },
  onlineListHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: '#374151' },
  onlineListTitle: { color: '#9ca3af', fontSize: 12, fontWeight: 'bold', textTransform: 'uppercase' },
  closeText: { color: '#9ca3af', fontSize: 18, fontWeight: 'bold' },
  onlineListScroll: { flex: 1 },
  onlineUserRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  onlineUserName: { color: '#e5e7eb', fontSize: 14, fontWeight: 'bold', marginRight: 8 },
  msgWrapper: { marginBottom: 16, maxWidth: '85%' },
  msgWrapperMe: { alignSelf: 'flex-end' },
  msgWrapperOther: { alignSelf: 'flex-start' },
  senderInfo: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4, marginLeft: 4 },
  senderName: { color: '#9ca3af', fontSize: 12, fontWeight: '700' },
  roleBadge: { backgroundColor: 'rgba(59, 130, 246, 0.15)', borderWidth: 1, borderColor: 'rgba(59, 130, 246, 0.3)', borderRadius: 4, paddingHorizontal: 4, paddingVertical: 2 },
  roleText: { color: '#60a5fa', fontSize: 8, fontWeight: '900' },
  bubble: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 20 },
  bubbleMe: { backgroundColor: '#2563eb', borderBottomRightRadius: 4 },
  bubbleOther: { backgroundColor: '#1f2937', borderBottomLeftRadius: 4, borderWidth: 1, borderColor: '#374151' },
  msgText: { fontSize: 15, lineHeight: 22 },
  msgTextMe: { color: '#ffffff' },
  msgTextOther: { color: '#e5e7eb' },
  timestamp: { fontSize: 10, marginTop: 4, color: '#6b7280' },
  timestampMe: { alignSelf: 'flex-end', marginRight: 4 },
  timestampOther: { alignSelf: 'flex-start', marginLeft: 4 },
  inputArea: { flexDirection: 'row', padding: 12, backgroundColor: '#1f2937', borderTopWidth: 1, borderTopColor: '#374151', alignItems: 'flex-end' },
  input: { flex: 1, backgroundColor: '#111827', color: '#fff', borderRadius: 24, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 14, fontSize: 15, borderWidth: 1, borderColor: '#374151', maxHeight: 120 },
  sendBtn: { backgroundColor: '#2563eb', width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center', marginLeft: 10, shadowColor: '#2563eb', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4, elevation: 3 },
  supportCard: { backgroundColor: '#1f2937', padding: 16, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: '#374151' },
  supportName: { color: '#d1d5db', fontSize: 16, fontWeight: 'bold' },
  supportTime: { color: '#6b7280', fontSize: 11 },
  supportMsg: { color: '#9ca3af', fontSize: 14, marginTop: 4 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#ef4444', shadowColor: '#ef4444', shadowOpacity: 0.8, shadowRadius: 4, shadowOffset: {width: 0, height: 0} },
  systemLogsBtn: { backgroundColor: 'rgba(99, 102, 241, 0.1)', borderColor: 'rgba(99, 102, 241, 0.3)', borderWidth: 1, padding: 16, margin: 16, marginBottom: 0, borderRadius: 12, alignItems: 'center' },
  systemLogsBtnText: { color: '#818cf8', fontWeight: 'bold', fontSize: 14, letterSpacing: 1 },
  clientTabContainer: { flexDirection: 'row', backgroundColor: '#1f2937', borderBottomWidth: 1, borderBottomColor: '#374151' },
  clientTab: { flex: 1, paddingVertical: 12, alignItems: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  clientActiveTab: { borderBottomColor: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.1)' },
  clientTabText: { color: '#9ca3af', fontWeight: 'bold', fontSize: 13 },
  clientActiveTabText: { color: '#34d399' },
  connLogCard: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#1f2937', padding: 16, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: '#374151' },
  connLogIp: { color: '#d1d5db', fontSize: 13, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', marginBottom: 4 },
  connLogTime: { color: '#6b7280', fontSize: 11 },
  connLogBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1 },
  badgeSuccess: { backgroundColor: 'rgba(16, 185, 129, 0.1)', borderColor: 'rgba(16, 185, 129, 0.3)' },
  badgeDanger: { backgroundColor: 'rgba(239, 68, 68, 0.1)', borderColor: 'rgba(239, 68, 68, 0.3)' },
  connLogBadgeText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  textSuccess: { color: '#34d399' },
  textDanger: { color: '#f87171' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', padding: 20 },
  modalContent: { backgroundColor: '#1f2937', borderRadius: 16, padding: 20, borderWidth: 1, borderColor: '#374151' },
});