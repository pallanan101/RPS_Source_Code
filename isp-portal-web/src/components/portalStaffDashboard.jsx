import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { io } from 'socket.io-client';
import { jwtDecode } from 'jwt-decode';

export default function StaffDashboard() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('overview'); // 'overview', 'team', 'support'
  
  const [profile, setProfile] = useState(null);
  const [commissions, setCommissions] = useState([]);
  const [loading, setLoading] = useState(true);

  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [isSaving, setIsSaving] = useState(false);

  // Team Chat State
  const [teamMessages, setTeamMessages] = useState([]);
  const [newTeamMessage, setNewTeamMessage] = useState('');
  const [onlineUsers, setOnlineUsers] = useState([]);
  const teamChatEndRef = useRef(null);

  // Support Chat State
  const [activeChats, setActiveChats] = useState([]);
  const [selectedClient, setSelectedClient] = useState(null);
  const [supportMessages, setSupportMessages] = useState([]);
  const [newSupportMessage, setNewSupportMessage] = useState('');
  const supportChatEndRef = useRef(null);

  const socketRef = useRef(null);

  const getToken = () => localStorage.getItem('token');
  const getUserId = () => {
    const token = getToken();
    if (!token) return null;
    const decoded = jwtDecode(token);
    return decoded.user?.id || decoded.id;
  };

  // 1. Initial Load
  useEffect(() => {
    const token = getToken();
    if (!token) return navigate('/');
    const headers = { Authorization: `Bearer ${token}` };

    const loadData = async () => {
      try {
        const [dashRes, teamRes, chatsRes] = await Promise.all([
          axios.get('https://www.rps-mgmtools.online:16908/api/staff/me/dashboard', { headers }),
          axios.get('https://www.rps-mgmtools.online:16908/api/chat/messages', { headers }),
          axios.get('https://www.rps-mgmtools.online:16908/api/support/active-chats', { headers })
        ]);
        
        setProfile(dashRes.data.profile);
        setCommissions(dashRes.data.commissions);
        setTeamMessages(teamRes.data);
        
        const formattedChats = (chatsRes.data || []).map(chat => {
            const { client_id, ...rest } = chat;
            return { ...rest, room_user_id: client_id };
        });
        setActiveChats(formattedChats);
      } catch (err) {
        if (err.response?.status === 401 || err.response?.status === 403) {
          localStorage.clear();
          navigate('/');
        }
      } finally {
        setLoading(false);
      }
    };

    loadData();

    // 2. Connect Global Socket
    socketRef.current = io('https://www.rps-mgmtools.online:16908', { auth: { token } });

    socketRef.current.on('new-message', (msg) => {
      setTeamMessages(prev => [...prev, msg]);
      setTimeout(() => teamChatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
      
      if (msg.sender_id !== getUserId()) {
        const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
        audio.volume = 0.5;
        audio.play().catch(e => console.warn("Sound blocked", e));

        if (Notification.permission === 'granted' && navigator.serviceWorker) {
          navigator.serviceWorker.ready.then(reg => {
            reg.showNotification('👷‍♂️ Team Chat', { body: `${msg.sender_name}: ${msg.message}`, icon: '/logo192.png' });
          });
        }
      }
    });

    socketRef.current.on('online-users', (users) => setOnlineUsers(users));

    socketRef.current.on('admin-support-message', (msg) => {
      setActiveChats(prev => {
        const exists = prev.find(c => c.room_user_id === msg.client_id);
        if (exists) {
          return prev.map(c => 
            c.room_user_id === msg.client_id ? { ...c, latest_message: msg.message, latest_time: msg.created_at, sender_id: msg.sender_id, is_read: false } : c
          ).sort((a,b) => new Date(b.latest_time) - new Date(a.latest_time));
        } else {
          return [{ room_user_id: msg.client_id, first_name: 'New', last_name: 'Ticket', latest_message: msg.message, latest_time: msg.created_at, sender_id: msg.sender_id, is_read: false }, ...prev];
        }
      });

      if (msg.sender_id !== getUserId()) {
        const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
        audio.volume = 0.5;
        audio.play().catch(e => console.warn("Sound blocked", e));

        if (Notification.permission === 'granted' && navigator.serviceWorker) {
          navigator.serviceWorker.ready.then(reg => {
            reg.showNotification('🎧 Support Ticket', { body: `Client: ${msg.message}`, icon: '/logo192.png' });
          });
        }
      }
    });

    return () => socketRef.current?.disconnect();
  }, [navigate]);

  // Handle Specific Client Support Room Selection
  useEffect(() => {
    if (!selectedClient) return;
    const headers = { Authorization: `Bearer ${getToken()}` };
    
    axios.get(`https://www.rps-mgmtools.online:16908/api/support/${selectedClient.room_user_id}/messages`, { headers }).then(res => {
        setSupportMessages(res.data);
        setTimeout(() => supportChatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
        setActiveChats(prev => prev.map(c => c.room_user_id === selectedClient.room_user_id ? { ...c, is_read: true } : c));
        axios.put(`https://www.rps-mgmtools.online:16908/api/support/${selectedClient.room_user_id}/mark-read`, {}, { headers }).catch(()=>{});
    });

    const eventName = `support-message-${selectedClient.room_user_id}`;
    const handleNewSupportMsg = (msg) => {
        setSupportMessages(prev => [...prev, msg]);
        setTimeout(() => supportChatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    };

    socketRef.current?.on(eventName, handleNewSupportMsg);
    return () => socketRef.current?.off(eventName, handleNewSupportMsg);
  }, [selectedClient]);

  const sendTeamMessage = async (e) => {
    e.preventDefault();
    if (!newTeamMessage.trim()) return;
    const text = newTeamMessage;
    setNewTeamMessage('');
    try { await axios.post(`https://www.rps-mgmtools.online:16908/api/chat/send`, { message: text }, { headers: { Authorization: `Bearer ${getToken()}` } }); } 
    catch (err) { 
      alert('Failed to send team message'); 
      setNewTeamMessage(text); // Restore the text
    }
  };

  const sendSupportMessage = async (e) => {
    e.preventDefault();
    if (!newSupportMessage.trim() || !selectedClient) return;
    const text = newSupportMessage;
    setNewSupportMessage('');
    try { await axios.post(`https://www.rps-mgmtools.online:16908/api/support/${selectedClient.room_user_id}/send`, { message: text }, { headers: { Authorization: `Bearer ${getToken()}` } }); } 
    catch (err) { 
      alert('Failed to send support message'); 
      setNewSupportMessage(text); // Restore the text
    }
  };

  const getRoleStyles = (role) => {
    const r = role?.toLowerCase();
    if (r === 'admin') return 'text-red-400';
    if (r === 'tech') return 'text-cyan-400';
    return 'text-emerald-400';
  };

  const handleEditClick = () => {
    setEditForm({
      first_name: profile?.first_name || '',
      last_name: profile?.last_name || '',
      phone: profile?.phone || '',
      staff_type: profile?.staff_type || 'Lineman',
      email: profile?.email || '',
      address: profile?.address || '',
      date_of_birth: profile?.date_of_birth ? profile.date_of_birth.split('T')[0] : '',
      username: profile?.username || '',
      portal_password: ''
    });
    setIsEditing(true);
  };

  const handleSaveProfile = async () => {
    setIsSaving(true);
    try {
      const token = getToken();
      const res = await axios.put(`https://www.rps-mgmtools.online:16908/api/staff/me/profile`, editForm, { headers: { Authorization: `Bearer ${token}` } });
      setProfile(prev => ({ ...prev, ...res.data.profile, username: editForm.username })); // Update profile with saved data
      setIsEditing(false);
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to save profile updates.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleEnableNotifications = async () => {
    if (!('Notification' in window)) {
      alert('This browser does not support notifications.');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      alert('✅ Notifications enabled successfully!');
    } else {
      alert('❌ Notifications denied. Please enable them in your browser settings.');
    }
  };

  if (loading) return <div className="min-h-screen bg-gray-900 flex items-center justify-center text-blue-500 font-bold animate-pulse">Loading Field Portal...</div>;

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 flex flex-col font-sans">
      
      {/* Header */}
      <header className="bg-gray-800 border-b border-gray-700 px-4 md:px-6 py-4 flex justify-between items-center shadow-lg sticky top-0 z-50">
        <div className="flex items-center gap-3 md:gap-4">
         <div className="w-12 h-12 bg-linear-to-br from-orange-600 to-red-800 rounded-full flex items-center justify-center text-white font-black text-xl shadow-inner">
            {profile?.first_name?.charAt(0)}{profile?.last_name?.charAt(0)}
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">RPS Field Staff</h1>
            <p className="text-xs text-orange-400 uppercase font-bold tracking-widest">{profile?.staff_type} • {profile?.status}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 md:gap-4">
          <button onClick={handleEnableNotifications} className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg font-bold transition-all text-sm shadow-md" title="Enable Notifications">
            🔔
          </button>
          <button onClick={() => navigate('/staff-register')} className="hidden md:block px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold transition-all shadow-lg text-sm">
            ➕ Register Client
          </button>
          <button onClick={() => { localStorage.clear(); navigate('/'); }} className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg font-bold transition-all text-sm">
            Log Out
          </button>
        </div>
      </header>

      {/* Tabs */}
      <div className="flex bg-gray-800 border-b border-gray-700 px-4 md:px-6 pt-4 gap-4 md:gap-6 overflow-x-auto whitespace-nowrap scrollbar-hide">
        <button onClick={() => setActiveTab('overview')} className={`pb-3 font-bold text-sm uppercase tracking-widest transition-all ${activeTab === 'overview' ? 'text-orange-400 border-b-2 border-orange-500' : 'text-gray-500 hover:text-gray-300'}`}>💰 Overview & Salary</button>
        <button onClick={() => setActiveTab('team')} className={`pb-3 font-bold text-sm uppercase tracking-widest transition-all ${activeTab === 'team' ? 'text-blue-400 border-b-2 border-blue-500' : 'text-gray-500 hover:text-gray-300'}`}>👷‍♂️ Team Chat</button>
        <button onClick={() => setActiveTab('support')} className={`pb-3 font-bold text-sm uppercase tracking-widest transition-all flex items-center gap-2 ${activeTab === 'support' ? 'text-emerald-400 border-b-2 border-emerald-500' : 'text-gray-500 hover:text-gray-300'}`}>
          🎧 Client Support {activeChats.some(c => c.is_read === false && c.sender_id !== getUserId()) && <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>}
        </button>
      </div>

      <div className="flex-1 max-w-screen-2xl w-full mx-auto p-4 md:p-8">
        
        {/* TAB 1: OVERVIEW & SALARY */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Unpaid Commissions */}
              <div className="bg-gray-800 p-6 rounded-2xl border border-gray-700 shadow-xl relative overflow-hidden">
                <div className="absolute top-0 right-0 p-4 opacity-10 text-6xl">💸</div>
                <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest mb-2">Unpaid Commissions</h3>
                <div className="text-5xl font-mono font-black text-emerald-400">₱{parseFloat(profile?.unpaid_commissions || 0).toLocaleString()}</div>
                <p className="text-xs text-gray-500 mt-2">Will be processed by HQ Admin</p>
              </div>
              
              {/* My Profile Data */}
              <div className="bg-gray-800 p-6 rounded-2xl border border-gray-700 shadow-xl relative overflow-hidden">
                <div className="absolute top-0 right-0 p-4 opacity-10 text-6xl">👤</div>
                <div className="flex justify-between items-center mb-6 border-b border-gray-700 pb-4 relative z-10">
                  <h3 className="text-2xl font-black text-white">My Profile Details</h3>
                  {!isEditing && (
                    <button onClick={handleEditClick} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-bold transition-all shadow-md">
                      ✏️ Edit Profile
                    </button>
                  )}
                </div>
                {isEditing ? (
                  <div className="space-y-4 relative z-10">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                      <div>
                        <label className="block text-gray-400 text-xs uppercase mb-1">First Name</label>
                        <input type="text" value={editForm.first_name} onChange={e => setEditForm({...editForm, first_name: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded-xl p-3 text-white outline-none focus:border-blue-500" />
                      </div>
                      <div>
                        <label className="block text-gray-400 text-xs uppercase mb-1">Last Name</label>
                        <input type="text" value={editForm.last_name} onChange={e => setEditForm({...editForm, last_name: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded-xl p-3 text-white outline-none focus:border-blue-500" />
                      </div>
                      <div>
                        <label className="block text-gray-400 text-xs uppercase mb-1">Phone</label>
                        <input type="text" value={editForm.phone} onChange={e => setEditForm({...editForm, phone: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded-xl p-3 text-white outline-none focus:border-blue-500" />
                      </div>
                      <div>
                        <label className="block text-gray-400 text-xs uppercase mb-1">Assigned Role</label>
                        <select disabled value={editForm.staff_type} onChange={e => setEditForm({...editForm, staff_type: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded-xl p-3 text-white outline-none focus:border-blue-500 opacity-50 cursor-not-allowed">
                          <option value="Lineman">Lineman</option>
                          <option value="Repairman">Repairman</option>
                          <option value="Installer">Installer</option>
                          <option value="Staff">Staff</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-gray-400 text-xs uppercase mb-1">Email</label>
                        <input type="email" value={editForm.email} onChange={e => setEditForm({...editForm, email: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded-xl p-3 text-white outline-none focus:border-blue-500" />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-gray-400 text-xs uppercase mb-1">Address</label>
                        <input type="text" value={editForm.address} onChange={e => setEditForm({...editForm, address: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded-xl p-3 text-white outline-none focus:border-blue-500" />
                      </div>
                      <div>
                        <label className="block text-gray-400 text-xs uppercase mb-1">Date of Birth</label>
                        <input type="date" value={editForm.date_of_birth} onChange={e => setEditForm({...editForm, date_of_birth: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded-xl p-3 text-white outline-none focus:border-blue-500" />
                      </div>
                      <div>
                        <label className="block text-gray-400 text-xs uppercase mb-1">Portal Username</label>
                        <input type="text" value={editForm.username} onChange={e => setEditForm({...editForm, username: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded-xl p-3 text-white outline-none focus:border-blue-500" />
                      </div>
                      <div>
                        <label className="block text-orange-400 text-xs uppercase mb-1">New Portal Password</label>
                        <input type="text" placeholder="Leave blank to keep current" value={editForm.portal_password} onChange={e => setEditForm({...editForm, portal_password: e.target.value})} className="w-full bg-gray-900 border border-orange-500/50 rounded-xl p-3 text-white outline-none focus:border-orange-500 placeholder-gray-600" />
                      </div>
                    </div>
                    <div className="flex justify-end gap-3 pt-4 border-t border-gray-700 mt-6">
                      <button onClick={() => setIsEditing(false)} className="px-6 py-3 bg-gray-700 hover:bg-gray-600 text-white rounded-xl font-bold transition-colors">Cancel</button>
                      <button onClick={handleSaveProfile} disabled={isSaving} className="px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold transition-colors disabled:opacity-50 shadow-lg">
                        {isSaving ? 'Saving...' : '💾 Save Changes'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 relative z-10">
                     <p className="text-sm text-gray-300"><span className="font-bold text-gray-500 mr-2">Full Name:</span> {profile?.first_name} {profile?.last_name}</p>
                     <p className="text-sm text-gray-300"><span className="font-bold text-gray-500 mr-2">Assigned Role:</span> <span className="text-orange-400 font-bold">{profile?.staff_type}</span></p>
                     <p className="text-sm text-gray-300"><span className="font-bold text-gray-500 mr-2">Phone Number:</span> {profile?.phone}</p>
                     <p className="text-sm text-gray-300"><span className="font-bold text-gray-500 mr-2">Portal Username:</span> <span className="font-mono text-blue-400">{profile?.username}</span></p>
                     {profile?.email && <p className="text-sm text-gray-300"><span className="font-bold text-gray-500 mr-2">Email:</span> {profile.email}</p>}
                     {profile?.address && <p className="text-sm text-gray-300"><span className="font-bold text-gray-500 mr-2">Address:</span> {profile.address}</p>}
                  </div>
                )}
              </div>
            </div>
            
            <div className="bg-gray-800 border border-gray-700 rounded-2xl shadow-xl overflow-hidden">
              <h3 className="p-5 text-lg font-bold text-white border-b border-gray-700">📋 Installation History</h3>
              <div className="overflow-x-auto max-h-125 overflow-y-auto">
                <table className="w-full text-left text-sm text-gray-300">
                  <thead className="bg-gray-900/80 text-gray-400 uppercase text-xs sticky top-0">
                    <tr><th className="p-4">Date</th><th className="p-4">Client</th><th className="p-4">Location</th><th className="p-4 text-right">Your Cut</th><th className="p-4 text-center">Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-gray-700/50">
                    {commissions.length === 0 ? <tr><td colSpan="5" className="p-8 text-center text-gray-500 italic">No installations recorded yet.</td></tr> : commissions.map(comm => (
                      <tr key={comm.id} className="hover:bg-gray-700/30 transition-colors">
                        <td className="p-4 font-mono">{new Date(comm.install_date).toLocaleDateString()}</td>
                        <td className="p-4 font-bold text-white">{comm.first_name} {comm.last_name}</td>
                        <td className="p-4 text-xs">{comm.address}</td>
                        <td className="p-4 text-right font-bold text-emerald-400">₱{parseFloat(comm.commission_amount).toLocaleString()}</td>
                        <td className="p-4 text-center"><span className={`px-2 py-1 rounded text-[10px] font-black uppercase ${comm.is_paid ? 'bg-emerald-900/30 text-emerald-400 border border-emerald-800' : 'bg-orange-900/30 text-orange-400 border border-orange-800'}`}>{comm.is_paid ? 'Paid' : 'Pending'}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: TEAM CHAT */}
        {activeTab === 'team' && (
          <div className="bg-gray-800 border border-gray-700 rounded-2xl shadow-xl flex flex-col h-screen max-h-[80vh]">
            <div className="p-4 bg-gray-900/50 border-b border-gray-700 flex justify-between items-center">
              <h2 className="text-lg font-black text-white">👷‍♂️ Team Communication</h2>
              <span className="text-xs text-emerald-400 bg-emerald-900/30 px-2 py-1 rounded border border-emerald-800">{onlineUsers.length} Online</span>
            </div>
            <div className="flex-1 p-6 overflow-y-auto space-y-4">
               {teamMessages.map(msg => {
                 const isMe = msg.sender_id === getUserId();
                 return (
                   <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                   <div className={`w-3/4 p-3 rounded-2xl ${isMe ? 'bg-blue-600 text-white rounded-br-sm' : 'bg-gray-700 text-gray-200 border border-gray-600 rounded-bl-sm'}`}>
                     {!isMe && <div className="flex items-center gap-2 mb-1"><span className={`text-xs font-bold ${getRoleStyles(msg.sender_role)}`}>{msg.sender_name}</span><span className="text-xs uppercase bg-gray-900/50 px-1.5 py-0.5 rounded text-gray-400">{msg.sender_role}</span></div>}
                       <p className="text-sm">{msg.message}</p>
                     </div>
                   <span className="text-xs text-gray-500 mt-1">{new Date(msg.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                   </div>
                 );
               })}
               <div ref={teamChatEndRef} />
            </div>
            <form onSubmit={sendTeamMessage} className="p-4 bg-gray-900 border-t border-gray-700 flex gap-2">
              <input type="text" value={newTeamMessage} onChange={e => setNewTeamMessage(e.target.value)} placeholder="Message HQ and Field Team..." className="flex-1 bg-gray-800 border border-gray-600 rounded-xl px-4 py-3 text-white outline-none focus:border-blue-500" />
              <button type="submit" disabled={!newTeamMessage.trim()} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-6 font-bold rounded-xl transition-all">Send</button>
            </form>
          </div>
        )}

        {/* TAB 3: CLIENT SUPPORT (SPLIT VIEW) */}
        {activeTab === 'support' && (
          <div className="flex flex-col md:flex-row h-[85vh] md:max-h-[80vh] gap-4 md:gap-6">
            {/* Left: Client List */}
            <div className="w-full md:w-1/3 h-[35%] md:h-auto bg-gray-800 border border-gray-700 rounded-2xl shadow-xl flex flex-col overflow-hidden">
              <div className="p-4 bg-gray-900/50 border-b border-gray-700"><h2 className="text-lg font-black text-white">Active Tickets</h2></div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {activeChats.length === 0 ? <div className="p-4 text-center text-gray-500 text-sm">No active tickets.</div> : activeChats.map(client => (
                  <button key={client.room_user_id} onClick={() => setSelectedClient(client)} className={`w-full text-left p-3 rounded-lg border transition-all ${selectedClient?.room_user_id === client.room_user_id ? 'bg-emerald-900/20 border-emerald-500' : 'border-transparent hover:bg-gray-700 hover:border-gray-600'}`}>
                    <div className="flex justify-between items-center mb-1">
                      <span className="font-bold text-gray-100 truncate">{client.first_name} {client.last_name}</span>
                  {client.is_read === false && client.sender_id !== getUserId() && <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shadow-md shadow-red-500/50"></span>}
                    </div>
                    <div className="text-xs text-gray-500 truncate">{client.latest_message}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Right: Chat Window */}
            <div className="w-full md:w-2/3 h-[65%] md:h-auto bg-gray-800 border border-gray-700 rounded-2xl shadow-xl flex flex-col overflow-hidden">
              {selectedClient ? (
                <>
                  <div className="p-4 bg-gray-900/50 border-b border-gray-700"><h2 className="text-lg font-bold text-white">{selectedClient.first_name} {selectedClient.last_name}</h2><p className="text-xs text-gray-400 font-mono mt-1">{selectedClient.pppoe_username}</p></div>
                  <div className="flex-1 overflow-y-auto p-6 space-y-4">
                    {supportMessages.map(msg => {
                       const isMe = msg.sender_id === getUserId();
                       return (
                         <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                         <div className={`w-3/4 p-3 rounded-2xl ${isMe ? 'bg-emerald-600 text-white rounded-br-sm' : 'bg-gray-700 text-gray-200 border border-gray-600 rounded-bl-sm'}`}>
                           {!isMe && <div className="flex items-center gap-2 mb-1"><span className="text-xs font-bold text-blue-300">{msg.sender_name}</span><span className="text-xs uppercase bg-gray-900/50 px-1.5 py-0.5 rounded text-gray-400">{msg.sender_role}</span></div>}
                             <p className="text-sm">{msg.message}</p>
                           </div>
                         <span className="text-xs text-gray-500 mt-1">{new Date(msg.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                         </div>
                       );
                    })}
                    <div ref={supportChatEndRef} />
                  </div>
                  <form onSubmit={sendSupportMessage} className="p-4 bg-gray-900 border-t border-gray-700 flex gap-2">
                    <input type="text" value={newSupportMessage} onChange={e => setNewSupportMessage(e.target.value)} placeholder={`Reply to ${selectedClient.first_name}...`} className="flex-1 bg-gray-800 border border-gray-600 rounded-xl px-4 py-3 text-white outline-none focus:border-emerald-500" />
                    <button type="submit" disabled={!newSupportMessage.trim()} className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-6 font-bold rounded-xl transition-all">Send</button>
                  </form>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-gray-500"><span className="text-6xl mb-4 opacity-20">🎧</span><p>Select a ticket to view conversation.</p></div>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}