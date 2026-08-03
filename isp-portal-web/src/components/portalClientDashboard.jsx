import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { io } from 'socket.io-client';
import { jwtDecode } from 'jwt-decode';

export default function ClientDashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState('dashboard');
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [isSaving, setIsSaving] = useState(false);

  // Support Chat State
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const chatEndRef = useRef(null);
  const socketRef = useRef(null);

  const getToken = () => localStorage.getItem('token');
  const getUserId = () => {
    const token = getToken();
    if (!token) return null;
    const decoded = jwtDecode(token);
    return decoded.user?.id || decoded.id;
  };

  // Fetch Profile & Connect Socket
  useEffect(() => {
    const token = getToken();
    if (!token) {
      navigate('/');
      return;
    }

    const userId = getUserId();
    const headers = { Authorization: `Bearer ${token}` };

    const fetchData = async () => {
      try {
        const [dashRes, chatRes] = await Promise.all([
          axios.get('https://www.rps-mgmtools.online:16908/api/clients/me/dashboard', { headers }),
          axios.get(`https://www.rps-mgmtools.online:16908/api/support/${userId}/messages`, { headers })
        ]);
        
        setData(dashRes.data);
        setMessages(chatRes.data);
        setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);

        // Mark messages as read on open
        axios.put(`https://www.rps-mgmtools.online:16908/api/support/${userId}/mark-read`, {}, { headers }).catch(() => {});
      } catch (err) {
        if (err.response?.status === 401 || err.response?.status === 403) {
          localStorage.clear();
          navigate('/');
        }
        console.error('Failed to load portal data');
      } finally {
        setLoading(false);
      }
    };

    fetchData();

    // Establish isolated chat socket
    socketRef.current = io('https://www.rps-mgmtools.online:16908', { auth: { token } });

    // 🚀 Application-Level Heartbeat (Every 2 mins)
    const heartbeatInterval = setInterval(() => {
      if (socketRef.current?.connected) {
        socketRef.current.emit('app-heartbeat', { userId, role: 'client' });
      }
    }, 120000);

    const eventName = `support-message-${userId}`;
    
    socketRef.current.on(eventName, (msg) => {
      setMessages(prev => [...prev, msg]);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
      
      // If we receive a message from tech, clear unread status on backend
      if (msg.sender_id !== userId) {
         // Play notification sound
         const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
         audio.volume = 0.5;
         audio.play().catch(e => console.warn("Sound blocked", e));

         // Trigger Native System Notification
         if (Notification.permission === 'granted' && navigator.serviceWorker) {
           navigator.serviceWorker.ready.then(reg => {
             reg.showNotification('🎧 RPS Support', { body: msg.message, icon: '/logo192.png' });
           });
         }

         axios.put(`https://www.rps-mgmtools.online:16908/api/support/${userId}/mark-read`, {}, { headers }).catch(() => {});
      }
    });

    return () => {
      clearInterval(heartbeatInterval);
      socketRef.current?.disconnect();
    };
  }, [navigate]);

  const handleLogout = () => {
    localStorage.clear();
    navigate('/');
  };

  const handleEditClick = () => {
    setEditForm({
      first_name: data.profile.first_name || '',
      last_name: data.profile.last_name || '',
      phone: data.profile.phone || '',
      address: data.profile.address || '',
      email: data.profile.email || '',
      fb_handle: data.profile.fb_handle || '',
      messenger_handle: data.profile.messenger_handle || '',
      gender: data.profile.gender || '',
      date_of_birth: data.profile.date_of_birth ? data.profile.date_of_birth.split('T')[0] : '',
      portal_password: ''
    });
    setIsEditing(true);
  };

  const handleSaveProfile = async () => {
    setIsSaving(true);
    try {
      const token = getToken();
      const res = await axios.put(`https://www.rps-mgmtools.online:16908/api/clients/me/profile`, editForm, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setData(prev => ({ ...prev, profile: { ...prev.profile, ...res.data.profile } }));
      setIsEditing(false);
    } catch (err) {
      alert('Failed to save profile updates.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim()) return;
    const text = newMessage;
    setNewMessage('');
    
    try {
      const userId = getUserId();
      await axios.post(`https://www.rps-mgmtools.online:16908/api/support/${userId}/send`, { message: text }, { 
        headers: { Authorization: `Bearer ${getToken()}` } 
      });
    } catch (err) { 
      alert('Failed to send message'); 
      setNewMessage(text); // Restore the text so the user doesn't lose it!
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

  if (loading) return <div className="min-h-screen bg-gray-900 flex items-center justify-center text-blue-500 font-bold animate-pulse">Loading Portal...</div>;
  if (!data) return <div className="min-h-screen bg-gray-900 text-red-500 p-10 text-center">Failed to load profile. Please contact support.</div>;

  const { profile, invoices, totalDue } = data;

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 flex flex-col font-sans">
      {/* Header */}
      <header className="bg-gray-800 border-b border-gray-700 px-4 md:px-6 py-4 flex justify-between items-center shadow-lg sticky top-0 z-50">
        <div className="flex items-center gap-3 md:gap-4">
          <div className="w-10 h-10 bg-linear-to-br from-blue-600 to-indigo-800 rounded-full flex items-center justify-center text-white font-black text-lg shadow-inner">
            {profile.first_name.charAt(0)}{profile.last_name.charAt(0)}
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">RPS Portal</h1>
            <p className="text-xs text-gray-400">Welcome back, {profile.first_name}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 md:gap-4">
          <button onClick={handleEnableNotifications} className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg font-bold transition-all text-sm shadow-md" title="Enable Notifications">
            🔔
          </button>
          <button onClick={handleLogout} className="px-4 py-2 bg-red-900/30 text-red-400 border border-red-500/50 hover:bg-red-600 hover:text-white rounded-lg font-bold transition-all text-sm">
            Log Out
          </button>
        </div>
      </header>

      {/* Tabs */}
      <div className="flex bg-gray-800 border-b border-gray-700 px-4 md:px-6 pt-4 gap-4 md:gap-6 overflow-x-auto whitespace-nowrap scrollbar-hide">
        <button onClick={() => setActiveTab('dashboard')} className={`pb-3 font-bold text-sm uppercase tracking-widest transition-all ${activeTab === 'dashboard' ? 'text-blue-400 border-b-2 border-blue-500' : 'text-gray-500 hover:text-gray-300'}`}>📊 Dashboard</button>
        <button onClick={() => setActiveTab('profile')} className={`pb-3 font-bold text-sm uppercase tracking-widest transition-all ${activeTab === 'profile' ? 'text-emerald-400 border-b-2 border-emerald-500' : 'text-gray-500 hover:text-gray-300'}`}>👤 My Profile</button>
      </div>

      {activeTab === 'dashboard' ? (
        <div className="flex-1 max-w-screen-2xl w-full mx-auto p-4 md:p-8 grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <div className="lg:col-span-2 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-gray-800 p-6 rounded-2xl border border-gray-700 shadow-xl relative overflow-hidden">
                <div className="absolute top-0 right-0 p-4 opacity-10 text-6xl">📡</div>
                <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest mb-4">Router Status</h3>
                {profile.sub_status === 'Terminated' ? (
                   <div className="text-red-400 text-2xl font-black">🚫 SUSPENDED</div>
                ) : profile.is_online ? (
                   <div className="text-emerald-400 text-2xl font-black flex items-center gap-3">
                      <span className="w-4 h-4 rounded-full bg-emerald-500 animate-pulse shadow-[0_0_10px_rgba(16,185,129,0.8)]"></span>
                      ONLINE
                   </div>
                ) : (
                   <div className="text-orange-400 text-2xl font-black flex items-center gap-3">
                      <span className="w-4 h-4 rounded-full bg-orange-500"></span>
                      OFFLINE
                   </div>
                )}
                <p className="text-gray-400 mt-2 text-sm">Plan: <span className="text-blue-400 font-bold">{profile.plan_name || 'N/A'}</span></p>
              </div>
              <div className={`p-6 rounded-2xl border shadow-xl relative overflow-hidden ${totalDue > 0 ? 'bg-red-900/10 border-red-500/50' : 'bg-gray-800 border-gray-700'}`}>
                <div className="absolute top-0 right-0 p-4 opacity-10 text-6xl">💸</div>
                <h3 className="text-sm font-bold text-gray-400 uppercase tracking-widest mb-4">Current Balance</h3>
                <div className={`text-4xl font-mono font-black ${totalDue > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                  ₱{totalDue.toLocaleString()}
                </div>
                <p className="text-gray-400 mt-2 text-sm">Bills drop on the <span className="font-bold text-white">{profile.due_day}</span> of every month.</p>
              </div>
            </div>
            <div className="bg-gray-800 border border-gray-700 rounded-2xl shadow-xl overflow-hidden">
              <h3 className="p-5 text-lg font-bold text-white border-b border-gray-700">🧾 Invoice History</h3>
              <div className="overflow-x-auto max-h-100 overflow-y-auto">
                <table className="w-full text-left text-sm text-gray-300">
                  <thead className="bg-gray-900/80 text-gray-400 uppercase text-xs sticky top-0">
                    <tr><th className="p-4">Invoice #</th><th className="p-4">Due Date</th><th className="p-4">Amount</th><th className="p-4">Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-gray-700/50">
                    {invoices.length === 0 ? <tr><td colSpan="4" className="p-8 text-center text-gray-500 italic">No invoices found.</td></tr> : invoices.map(inv => (
                      <tr key={inv.id} className="hover:bg-gray-700/30 transition-colors">
                        <td className="p-4 font-mono">INV-{inv.id}</td>
                        <td className="p-4">{new Date(inv.due_date).toLocaleDateString()}</td>
                        <td className="p-4 font-bold text-white">₱{parseFloat(inv.amount_due).toLocaleString()}</td>
                        <td className="p-4"><span className={`px-3 py-1 rounded text-[10px] font-black uppercase ${inv.status === 'paid' ? 'bg-emerald-900/30 text-emerald-400 border border-emerald-800' : 'bg-red-900/30 text-red-400 border border-red-800'}`}>{inv.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <div className="lg:col-span-1 bg-gray-800 border border-gray-700 rounded-2xl shadow-xl flex flex-col h-125 md:h-162.5 lg:h-full">
            <div className="p-4 bg-gray-900/50 border-b border-gray-700 shrink-0">
              <h2 className="text-lg font-black text-white flex items-center gap-2">🎧 Live HQ Support</h2>
              <p className="text-xs text-gray-400 mt-1">Message our team for instant help.</p>
            </div>
            <div className="flex-1 p-4 overflow-y-auto space-y-4">
               {messages.length === 0 ? <div className="text-center text-gray-500 mt-10 italic">How can we help you today? Send a message to get started!</div> : messages.map(msg => {
                 const isMe = msg.sender_id === getUserId();
                 return (
                   <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                     <div className={`w-3/4 p-3 rounded-2xl ${isMe ? 'bg-blue-600 text-white rounded-br-sm' : 'bg-gray-700 text-gray-200 border border-gray-600 rounded-bl-sm'}`}>
                       {!isMe && <div className="flex items-center gap-2 mb-1"><span className="text-xs font-bold text-blue-300">{msg.sender_name}</span><span className="text-xs uppercase bg-gray-900/50 px-1.5 py-0.5 rounded text-gray-400">{msg.sender_role}</span></div>}
                       <p className="text-sm">{msg.message}</p>
                     </div>
                     <span className="text-xs text-gray-500 mt-1">{new Date(msg.created_at).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                   </div>
                 );
               })}
               <div ref={chatEndRef} />
            </div>
            <form onSubmit={handleSendMessage} className="p-3 bg-gray-900 border-t border-gray-700 shrink-0 flex gap-2">
              <input type="text" value={newMessage} onChange={e => setNewMessage(e.target.value)} placeholder="Type a message..." className="flex-1 bg-gray-800 border border-gray-600 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500" />
              <button type="submit" disabled={!newMessage.trim()} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 font-bold rounded-xl transition-all">Send</button>
            </form>
          </div>
        </div>
      ) : (
        <div className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-8">
          <div className="bg-gray-800 border border-gray-700 rounded-2xl p-6 shadow-xl">
            <div className="flex justify-between items-center mb-6 border-b border-gray-700 pb-4">
              <h2 className="text-2xl font-black text-white">My Profile Details</h2>
              {!isEditing && (
                <button onClick={handleEditClick} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-bold transition-all shadow-md">
                  ✏️ Edit Profile
                </button>
              )}
            </div>
            {isEditing ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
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
                  <div className="md:col-span-2 lg:col-span-3">
                    <label className="block text-gray-400 text-xs uppercase mb-1">Address</label>
                    <input type="text" value={editForm.address} onChange={e => setEditForm({...editForm, address: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded-xl p-3 text-white outline-none focus:border-blue-500" />
                  </div>
                  <div>
                    <label className="block text-gray-400 text-xs uppercase mb-1">Email</label>
                    <input type="email" value={editForm.email} onChange={e => setEditForm({...editForm, email: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded-xl p-3 text-white outline-none focus:border-blue-500" />
                  </div>
                  <div>
                    <label className="block text-gray-400 text-xs uppercase mb-1">Facebook Handle</label>
                    <input type="text" value={editForm.fb_handle} onChange={e => setEditForm({...editForm, fb_handle: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded-xl p-3 text-white outline-none focus:border-blue-500" />
                  </div>
                  <div>
                    <label className="block text-gray-400 text-xs uppercase mb-1">Messenger Handle</label>
                    <input type="text" value={editForm.messenger_handle} onChange={e => setEditForm({...editForm, messenger_handle: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded-xl p-3 text-white outline-none focus:border-blue-500" />
                  </div>
                  <div>
                    <label className="block text-gray-400 text-xs uppercase mb-1">Gender</label>
                    <select value={editForm.gender} onChange={e => setEditForm({...editForm, gender: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded-xl p-3 text-white outline-none focus:border-blue-500">
                      <option value="">Select...</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-gray-400 text-xs uppercase mb-1">Date of Birth</label>
                    <input type="date" value={editForm.date_of_birth} onChange={e => setEditForm({...editForm, date_of_birth: e.target.value})} className="w-full bg-gray-900 border border-gray-600 rounded-xl p-3 text-white outline-none focus:border-blue-500" />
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
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                <div className="bg-gray-900/50 p-4 rounded-xl border border-gray-700/50">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">Full Name</p>
                  <p className="text-lg font-medium text-white">{profile.first_name} {profile.last_name}</p>
                </div>
                <div className="bg-gray-900/50 p-4 rounded-xl border border-gray-700/50">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">Phone Number</p>
                  <p className="text-lg font-medium text-white">{profile.phone}</p>
                </div>
                <div className="bg-gray-900/50 p-4 rounded-xl border border-gray-700/50">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">Email Address</p>
                  <p className="text-lg font-medium text-white">{profile.email || <span className="text-gray-600 italic">Not provided</span>}</p>
                </div>
                <div className="bg-gray-900/50 p-4 rounded-xl border border-gray-700/50 md:col-span-2 lg:col-span-3">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">Installation Address</p>
                  <p className="text-lg font-medium text-white">{profile.address}</p>
                </div>
                <div className="bg-gray-900/50 p-4 rounded-xl border border-gray-700/50">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">Facebook Handle</p>
                  <p className="text-lg font-medium text-blue-400">{profile.fb_handle || <span className="text-gray-600 italic">Not provided</span>}</p>
                </div>
                <div className="bg-gray-900/50 p-4 rounded-xl border border-gray-700/50">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">Messenger Handle</p>
                  <p className="text-lg font-medium text-blue-400">{profile.messenger_handle || <span className="text-gray-600 italic">Not provided</span>}</p>
                </div>
                <div className="bg-gray-900/50 p-4 rounded-xl border border-gray-700/50">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">Date of Birth & Gender</p>
                  <p className="text-lg font-medium text-white">
                    {profile.date_of_birth ? new Date(profile.date_of_birth).toLocaleDateString() : 'N/A'} • {profile.gender || 'N/A'}
                  </p>
                </div>
                <div className="bg-gray-900/50 p-4 rounded-xl border border-gray-700/50 lg:col-span-3">
                  <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">PPPoE Details</p>
                  <div className="flex items-center gap-6 mt-1">
                    <p className="text-sm font-medium text-gray-400">Username: <span className="text-white font-mono">{profile.pppoe_username}</span></p>
                    <p className="text-sm font-medium text-gray-400">Plan: <span className="text-emerald-400 font-bold">{profile.plan_name}</span></p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}