import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';

export default function ChatBox({ socket }) {
  const { user } = useAuth();
  const userRef = useRef(user); // Keep track of current user for socket callbacks
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [showOnlineList, setShowOnlineList] = useState(false);
  const chatContainerRef = useRef(null);

  const getToken = () => localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${getToken()}` };

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const fetchMessages = async (isLoadMore = false) => {
    if (isLoadMore) setIsLoadingMore(true);
    try {
      const currentOffset = isLoadMore ? offset : 0;
      const res = await axios.get(`https://www.rps-mgmtools.online:16908/api/chat/messages?limit=30&offset=${currentOffset}`, { headers });
      
      const newMessages = res.data;
      if (newMessages.length < 30) setHasMore(false);

      if (isLoadMore) {
        const container = chatContainerRef.current;
        const prevScrollHeight = container?.scrollHeight || 0;

        setMessages(prev => [...newMessages, ...prev]);
        setOffset(prev => prev + newMessages.length);

        // Preserve scroll position so it doesn't snap to the top
        setTimeout(() => {
          if (container) container.scrollTop = container.scrollHeight - prevScrollHeight;
        }, 0);
      } else {
        setMessages(newMessages);
        setOffset(newMessages.length);
        // Instantly force to bottom on first load without smooth animation
        setTimeout(() => scrollToBottom(false), 100);
      }
    } catch (err) {
      console.error('Failed to load chat history');
    } finally {
      if (isLoadMore) setIsLoadingMore(false);
    }
  };

  const scrollToBottom = (smooth = false) => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTo({
        top: chatContainerRef.current.scrollHeight,
        behavior: smooth ? "smooth" : "auto"
      });
    }
  };

  useEffect(() => {
    // 1. Initial Load via REST
    fetchMessages(); // Initial fetch
  }, []);

  const handleScroll = (e) => {
    if (e.target.scrollTop === 0 && hasMore && !isLoadingMore) {
      fetchMessages(true);
    }
  };

  // This effect now handles all socket event listening
  useEffect(() => {
    if (!socket) {
      return; // Do nothing if the socket isn't passed down yet
    }

    const handleNewMessage = (msg) => {
      setMessages(prev => [...prev, msg]);
      // Keep the offset in sync with the database shift so pagination doesn't skip messages!
      setOffset(prev => prev + 1);
      setTimeout(() => scrollToBottom(true), 100); // Smooth scroll for incoming live messages

      // --- PUSH NOTIFICATION LOGIC ---
      // Check against userRef to ensure we don't notify for our own messages
      if (msg.sender_id !== userRef.current?.id) {
        // 1. Play chat sound
        const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
        audio.volume = 0.5;
        audio.play().catch(e => console.warn("Sound blocked", e));
      }
    };

    const handleOnlineUsers = (users) => setOnlineUsers(users);

    socket.on('online-users', handleOnlineUsers);
    socket.on('new-message', handleNewMessage);

    return () => {
      socket.off('online-users', handleOnlineUsers);
      socket.off('new-message', handleNewMessage);
    };
  }, [socket]); // Rerun when the socket prop is ready

  const handleSend = async (e) => {
    e.preventDefault();
    if (!newMessage.trim()) return;

    try {
      await axios.post('https://www.rps-mgmtools.online:16908/api/chat/send', { message: newMessage }, { headers });
      setNewMessage('');
    } catch (err) {
      console.error('Failed to send message');
    }
  };

  const getRoleStyles = (role) => {
    const r = role?.toLowerCase();
    switch (r) {
      case 'admin':
        return { name: 'text-red-400', badge: 'bg-red-900/50 text-red-300 border-red-700' };
      case 'tech':
        return { name: 'text-cyan-400', badge: 'bg-cyan-400 text-black border-cyan-500 shadow-[0_0_5px_rgba(34,211,238,0.5)]' };
      case 'installer':
        return { name: 'text-amber-400', badge: 'bg-amber-900/50 text-amber-300 border-amber-700' };
      case 'lineman':
        return { name: 'text-emerald-400', badge: 'bg-emerald-900/50 text-emerald-300 border-emerald-700' };
      case 'repairman':
        return { name: 'text-yellow-400', badge: 'bg-yellow-900/50 text-yellow-300 border-yellow-700' };
      case 'staff':
        return { name: 'text-cyan-400', badge: 'bg-cyan-900/50 text-cyan-300 border-cyan-700' };
      default:
        return { name: 'text-gray-400', badge: 'bg-gray-700 text-gray-300 border-gray-600' };
    }
  };

  return (
    <div className="bg-gray-800 h-full flex flex-col">
      {/* Header */}
      <div className="bg-gray-900/50 p-3 border-b border-gray-700 flex justify-between items-center">
        <h3 className="text-white font-bold text-sm flex items-center gap-2">
          💬 Team Chat
        </h3>
        <button 
          onClick={() => setShowOnlineList(!showOnlineList)}
          className="text-[10px] bg-gray-700 hover:bg-gray-600 text-emerald-400 px-2 py-1 rounded flex items-center gap-1 transition-colors"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
          {onlineUsers.length} Online
        </button>
      </div>

      {/* Messages Area / Online List Container */}
      <div className="flex-1 overflow-hidden relative">
        
        {/* ONLINE USERS OVERLAY */}
        {showOnlineList && (
          <div className="absolute inset-0 bg-gray-800/95 backdrop-blur-sm z-10 p-4 overflow-y-auto animate-fadeIn">
            <h4 className="text-sm font-bold text-gray-400 uppercase mb-3">Online Now</h4>
            <div className="space-y-2">
              {onlineUsers.map(u => {
                const styles = getRoleStyles(u.role);
                return (
                  <div key={u.id} className="flex items-center gap-2 text-sm text-gray-200">
                    <span className={`w-2 h-2 rounded-full bg-emerald-500`}></span>
                    <span className={`font-bold ${styles.name}`}>{u.name}</span>
                    <span className={`px-1.5 py-0.5 rounded border text-[8px] font-bold uppercase tracking-wider ${styles.badge}`}>
                      {u.role === 'tech' && '🛠️ '}
                      {u.role}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div 
          ref={chatContainerRef}
          onScroll={handleScroll}
          className="h-full overflow-y-auto p-3 space-y-3 custom-scrollbar"
        >
          {isLoadingMore && <div className="text-center text-xs text-gray-500 py-2 animate-pulse">Loading older messages...</div>}
          {messages.map((msg) => {
          const isMe = msg.sender_id === user?.id;
          const displayName = msg.sender_name || 'User';
          const styles = getRoleStyles(msg.sender_role);
          
          return (
            <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
              <div className={`max-w-[85%] p-3 rounded-lg text-sm ${
                isMe ? 'bg-linear-to-br from-blue-700 to-indigo-800 text-white rounded-br-none' : 'bg-gray-700 text-gray-200 rounded-bl-none'
              }`}>
                <div className="flex items-center gap-2 mb-1">
                  <span className={`font-bold text-xs tracking-wider ${styles.name}`}>{displayName}</span>
                  <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase tracking-wider ${styles.badge}`}>
                    {msg.sender_role === 'tech' && '🛠️ '}
                    {msg.sender_role}
                  </span>
                </div>
                {msg.message}
              </div>
              <span className="text-[11px] text-gray-500 mt-1">
                {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          );
        })}
        </div>
      </div>

      {/* Input Area */}
      <form onSubmit={handleSend} className="p-3 bg-gray-900 border-t border-gray-700 flex gap-2">
        <input 
          type="text" 
          className="flex-1 bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
          placeholder="Type a message..."
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
        />
        <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white p-2 rounded-lg transition-colors">
          ➤
        </button>
      </form>
    </div>
  );
}
