import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';
import { useAuth } from '../context/AuthContext';

let cachedSystemLogs = null; // Store logs outside component to persist during navigation

export default function SupportDesk() {
  const { user } = useAuth();
  const [clients, setClients] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  
  const [activeChats, setActiveChats] = useState([]);
  const [showNewChatList, setShowNewChatList] = useState(false);

  // Selection State
  const [selectedClient, setSelectedClient] = useState(null);
  const [activeTab, setActiveTab] = useState('chat'); // 'chat', 'connection', 'system'
  
  // Data State
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [connectionLogs, setConnectionLogs] = useState([]);
  const [systemLogs, setSystemLogs] = useState([]);
  const [loading, setLoading] = useState(false);

  const socketRef = useRef(null);
  const chatEndRef = useRef(null);

  const getToken = () => localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${getToken()}` };

  // 1. Initial Load: Fetch Clients & Connect Socket
  useEffect(() => {
    const fetchClientsAndChats = async () => {
      try {
        const [clientsRes, chatsRes] = await Promise.all([
          axios.get('https://www.rps-mgmtools.online:16908/api/clients/dashboard', { headers }),
          axios.get('https://www.rps-mgmtools.online:16908/api/support/active-chats', { headers })
        ]);
        setClients(clientsRes.data.clients || []);
        
        // Remap DB client_id (which is user_id) to room_user_id to prevent overwriting the profile ID later
        const formattedChats = (chatsRes.data || []).map(chat => {
            const { client_id, ...rest } = chat;
            return { ...rest, room_user_id: client_id };
        });
        setActiveChats(formattedChats);
      } catch (err) { console.error('Failed to load clients or chats'); }
    };
    fetchClientsAndChats();

    // Establish global socket connection for this component
    socketRef.current = io('https://www.rps-mgmtools.online:16908', { auth: { token: getToken() } });
    
    // Listen for any support message to update the active chats list
    socketRef.current.on('admin-support-message', (msg) => {
      setActiveChats(prev => {
        const exists = prev.find(c => c.room_user_id === msg.client_id);
        if (exists) {
          return prev.map(c => 
            c.room_user_id === msg.client_id 
              ? { ...c, latest_message: msg.message, latest_time: msg.created_at, sender_id: msg.sender_id } 
              : c
          ).sort((a,b) => new Date(b.latest_time) - new Date(a.latest_time));
        } else {
          return [{ room_user_id: msg.client_id, latest_message: msg.message, latest_time: msg.created_at, sender_id: msg.sender_id }, ...prev];
        }
      });
    });

    return () => {
      if (socketRef.current) {
        socketRef.current.off('admin-support-message');
        socketRef.current.disconnect();
      }
    };
  }, []);

  const scrollToBottom = () => {
    setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
  };

  // 2. Fetch Data when Client or Tab changes
  useEffect(() => {
    if (activeTab === 'system') {
      fetchSystemLogs();
      return;
    }

    if (!selectedClient) return;

    if (activeTab === 'chat') {
      fetchChatHistory();
      
      // Setup specific socket listener for this client's room
      const eventName = `support-message-${selectedClient.user_id}`;
      const handleNewMessage = (msg) => {
        setMessages(prev => [...prev, msg]);
        scrollToBottom();
      };
      
      socketRef.current.on(eventName, handleNewMessage);
      return () => socketRef.current.off(eventName, handleNewMessage);
      
    } else if (activeTab === 'connection') {
      fetchConnectionLogs();
    }
  }, [selectedClient, activeTab]);

  // --- FETCHERS ---
  const fetchChatHistory = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`https://www.rps-mgmtools.online:16908/api/support/${selectedClient.user_id}/messages`, { headers });
      setMessages(res.data);
      scrollToBottom();
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const fetchConnectionLogs = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`https://www.rps-mgmtools.online:16908/api/mikrotik/connection-logs/${selectedClient.pppoe_username}`, { headers });
      setConnectionLogs(res.data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const fetchSystemLogs = async (force = false) => {
    if (!force && cachedSystemLogs) {
      setSystemLogs(cachedSystemLogs);
      return;
    }
    setLoading(true);
    try {
      const res = await axios.get(`https://www.rps-mgmtools.online:16908/api/mikrotik/system-logs`, { headers });
      cachedSystemLogs = res.data;
      setSystemLogs(res.data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  // --- ACTIONS ---
  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim() || !selectedClient) return;
    const text = newMessage;
    setNewMessage('');
    try {
      await axios.post(`https://www.rps-mgmtools.online:16908/api/support/${selectedClient.user_id}/send`, { message: text }, { headers });
    } catch (err) { alert('Failed to send message'); }
  };

  const handleSelectClient = (client) => {
    setSelectedClient(client);
    setActiveTab('chat');
    setShowNewChatList(false);
    // Optimistically add to active list if starting a brand new conversation
    if (!activeChats.find(c => c.room_user_id === client.user_id)) {
        setActiveChats([{ room_user_id: client.user_id, latest_message: '', latest_time: new Date().toISOString() }, ...activeChats]);
    } else {
        // Clear unread indicator locally when opened
        setActiveChats(prev => prev.map(c => 
            c.room_user_id === client.user_id ? { ...c, is_read: true } : c
        ));
        // Update Database silently
        axios.put(`https://www.rps-mgmtools.online:16908/api/support/${client.user_id}/mark-read`, {}, { headers }).catch(e => console.warn(e));
    }
  };

  const getActiveClientData = () => {
    const activeList = activeChats.map(chat => {
        const client = clients.find(c => c.user_id === chat.room_user_id) || {};
        return { ...client, ...chat };
    }).filter(c => c.first_name); // Only return matched profiles

    return activeList.filter(c => 
        `${c.first_name} ${c.last_name} ${c.pppoe_username}`.toLowerCase().includes(searchTerm.toLowerCase())
    );
  };

  const getNewClientData = () => clients.filter(c => `${c.first_name} ${c.last_name} ${c.pppoe_username}`.toLowerCase().includes(searchTerm.toLowerCase()));
  const displayClients = showNewChatList ? getNewClientData() : getActiveClientData();

  return (
    <div className="max-w-400 mx-auto h-[85vh] flex gap-6 pb-8">
      
      {/* LEFT SIDEBAR: Navigation & Client List */}
      <div className="w-1/3 bg-gray-800 border border-gray-700 rounded-2xl shadow-xl flex flex-col overflow-hidden">
        <div className="p-4 border-b border-gray-700 bg-gray-900/50">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-black text-white">🎧 Support Desk</h2>
            <button 
                onClick={() => setShowNewChatList(!showNewChatList)}
                className={`w-8 h-8 rounded-full flex items-center justify-center text-white font-bold transition-all shadow-lg ${showNewChatList ? 'bg-red-600 hover:bg-red-500' : 'bg-blue-600 hover:bg-blue-500'}`}
                title={showNewChatList ? "Cancel" : "New Chat"}
            >
                {showNewChatList ? '✕' : '➕'}
            </button>
          </div>
          <button 
            onClick={() => { setSelectedClient(null); setActiveTab('system'); }}
            className={`w-full py-3 px-4 rounded-xl font-bold flex items-center justify-between transition-all ${!selectedClient && activeTab === 'system' ? 'bg-indigo-600 text-white shadow-lg' : 'bg-gray-800 border border-gray-600 text-gray-300 hover:border-indigo-500'}`}
          >
            <span>🖧 Global Router Logs</span>
            <span>➡️</span>
          </button>
        </div>
        
        <div className="p-4 border-b border-gray-700">
          <input type="text" placeholder="Search clients..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="w-full bg-gray-900 border border-gray-600 rounded-lg p-3 text-sm text-white outline-none focus:border-blue-500" />
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1 custom-scrollbar">
          {showNewChatList && <div className="px-3 py-2 text-[10px] font-bold text-gray-500 uppercase tracking-widest">Select a Client to Chat</div>}
          {displayClients.length === 0 ? (
            <div className="text-center text-gray-500 mt-6 text-sm">{showNewChatList ? "No clients found." : "No active chats."}</div>
          ) : (
          displayClients.map(client => (
            <div 
              key={client.client_id} 
              onClick={() => handleSelectClient(client)}
              className={`p-3 rounded-lg cursor-pointer transition-colors border ${selectedClient?.client_id === client.client_id ? 'bg-blue-600/20 border-blue-500' : 'border-transparent hover:bg-gray-700 hover:border-gray-600'}`}
            >
              <div className="font-bold text-gray-100 flex justify-between items-center">
                <span>{client.first_name} {client.last_name}</span>
                {!showNewChatList && client.latest_message && client.is_read === false && client.sender_id !== user?.id ? (
                  <span className="w-3 h-3 rounded-full bg-red-500 animate-pulse shadow-[0_0_8px_rgba(239,68,68,0.8)]" title="Unread Message"></span>
                ) : client.is_online ? (
                  <span className="w-2 h-2 rounded-full bg-emerald-500" title="Router Online"></span>
                ) : (
                  <span className="w-2 h-2 rounded-full bg-gray-500" title="Offline"></span>
                )}
              </div>
              <div className="flex justify-between items-center mt-1">
                 <div className="text-xs text-gray-400 font-mono">{client.pppoe_username}</div>
                 {!showNewChatList && client.latest_time && (
                     <div className="text-[10px] text-gray-500">{new Date(client.latest_time).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</div>
                 )}
              </div>
              {!showNewChatList && client.latest_message && (
                  <div className="text-xs text-gray-500 mt-1 truncate">
                     <span className={client.sender_id === user?.id ? "text-blue-400" : "text-gray-300"}>{client.sender_id === user?.id ? "You: " : ""}</span>
                     {client.latest_message}
                  </div>
              )}
            </div>
          )))}
        </div>
      </div>

      {/* RIGHT SIDE: Main Content Area */}
      <div className="w-2/3 bg-gray-800 border border-gray-700 rounded-2xl shadow-xl flex flex-col overflow-hidden">
        
        {/* DYNAMIC HEADER */}
        <div className="bg-gray-900 p-4 border-b border-gray-700 flex justify-between items-center">
          {selectedClient ? (
            <div className="flex gap-4">
              <button onClick={() => setActiveTab('chat')} className={`px-4 py-2 rounded-lg font-bold text-sm transition-colors ${activeTab === 'chat' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:bg-gray-800'}`}>💬 Support Chat</button>
              <button onClick={() => setActiveTab('connection')} className={`px-4 py-2 rounded-lg font-bold text-sm transition-colors ${activeTab === 'connection' ? 'bg-emerald-600 text-white' : 'text-gray-400 hover:bg-gray-800'}`}>📡 Connection Diagnostics</button>
            </div>
          ) : (
            <div className="flex justify-between w-full items-center">
              <span className="font-bold text-indigo-400 uppercase tracking-widest text-sm">Raw Router Terminal</span>
              <button onClick={() => fetchSystemLogs(true)} className="bg-gray-800 hover:bg-gray-700 border border-gray-600 px-3 py-1 rounded text-xs text-white transition-all">🔄 Refresh Logs</button>
            </div>
          )}
        </div>

        {/* DYNAMIC CONTENT */}
        <div className="flex-1 overflow-hidden flex flex-col relative">
          {loading && <div className="absolute inset-0 bg-gray-900/50 z-10 flex items-center justify-center text-blue-400 font-bold animate-pulse">Loading Data...</div>}

          {/* 1. CHAT TAB */}
          {selectedClient && activeTab === 'chat' && (
             <div className="flex flex-col h-full">
               <div className="flex-1 overflow-y-auto p-6 space-y-4">
                 {messages.length === 0 ? <div className="text-center text-gray-500 mt-10 italic">No messages in this room yet. Send a greeting!</div> : messages.map(msg => {
                   const isMe = msg.sender_id === user?.id;
                   return (
                     <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                       <div className={`max-w-[75%] p-3 rounded-2xl ${isMe ? 'bg-blue-600 text-white rounded-br-sm' : 'bg-gray-700 text-gray-200 border border-gray-600 rounded-bl-sm'}`}>
                         {!isMe && <div className="flex items-center gap-2 mb-1"><span className="text-xs font-bold text-blue-300">{msg.sender_name}</span><span className="text-[9px] uppercase bg-gray-900/50 px-1.5 py-0.5 rounded text-gray-400">{msg.sender_role}</span></div>}
                         <p className="text-sm">{msg.message}</p>
                       </div>
                       <span className="text-[10px] text-gray-500 mt-1">{new Date(msg.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                     </div>
                   )
                 })}
                 <div ref={chatEndRef} />
               </div>
               <form onSubmit={handleSendMessage} className="p-4 bg-gray-900 border-t border-gray-700 flex gap-2">
                 <input type="text" value={newMessage} onChange={e => setNewMessage(e.target.value)} placeholder={`Message ${selectedClient.first_name}...`} className="flex-1 bg-gray-800 border border-gray-600 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500" />
                 <button type="submit" disabled={!newMessage.trim()} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-6 font-bold rounded-xl transition-all">Send</button>
               </form>
             </div>
          )}

          {/* 2. CONNECTION LOGS TAB */}
          {selectedClient && activeTab === 'connection' && (
             <div className="flex-1 overflow-y-auto bg-gray-900 p-4">
               {connectionLogs.length === 0 ? <div className="text-center text-gray-500 mt-10">No connection drops logged recently.</div> : connectionLogs.map(log => (
                 <div key={log.id} className="flex justify-between items-center p-4 mb-2 bg-gray-800 border border-gray-700 rounded-xl hover:border-gray-500 transition-colors">
                   <div><div className="text-sm text-gray-300 font-mono mb-1">{log.ip_address || 'N/A'} • {log.mac_address || 'N/A'}</div><div className="text-xs text-gray-500">{new Date(log.created_at).toLocaleString()}</div></div>
                   <span className={`px-3 py-1 rounded text-xs font-bold uppercase border ${log.event_type === 'connected' ? 'bg-emerald-900/30 text-emerald-400 border-emerald-800' : 'bg-red-900/30 text-red-400 border-red-800'}`}>{log.event_type}</span>
                 </div>
               ))}
             </div>
          )}

          {/* 3. GLOBAL ROUTER TERMINAL TAB */}
          {!selectedClient && activeTab === 'system' && (
             <div className="flex-1 bg-black p-4 overflow-y-auto font-mono text-[11px] text-green-400 leading-relaxed custom-scrollbar">
               <div className="text-gray-500 mb-4 border-b border-gray-800 pb-2">=== MIKROTIK LIVE SYSTEM LOGS ===</div>
               {systemLogs.map((log, idx) => (
                 <div key={idx} className="flex gap-4 hover:bg-gray-900/50 py-0.5"><span className="text-gray-600 w-24 shrink-0">{log.time}</span><span className="text-blue-500 w-32 shrink-0 truncate" title={log.topics}>[{log.topics}]</span><span className="text-green-300 wrap-break-word flex-1">{log.message}</span></div>
               ))}
             </div>
          )}

        </div>
      </div>
    </div>
  );
}