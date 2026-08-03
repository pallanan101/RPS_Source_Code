import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import axios from 'axios';
import CurrentUser from './CurrentUser';
import ChatBox from './ChatBox';
import { io } from 'socket.io-client';
import { jwtDecode } from 'jwt-decode';

export default function AdminLayout({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [socket, setSocket] = useState(null);
  const [alert, setAlert] = useState(null);

  // --- AUTO-ZOOM SCALING (1600px BASELINE - Zooms out slightly) ---
  useEffect(() => {
    const handleResize = () => {
      if (window.require) {
        try {
          const { webFrame } = window.require('electron');
          
          // 1. Get the current zoom to calculate "true" physical pixel size
          const currentZoom = webFrame.getZoomFactor();
          const physicalWidth = window.innerWidth * currentZoom;
          const physicalHeight = window.innerHeight * currentZoom;

          // 2. Calculate scale based on the limiting dimension (prevent cutoff)
          const scale = Math.min(
            physicalWidth / 1600,
            physicalHeight / 900
          );

          if (scale > 0.1) {
            webFrame.setZoomFactor(scale);
          }
        } catch (e) { console.error(e); }
      }
    };
    
    // 3. Use RequestAnimationFrame for smooth 60fps updates without thrashing
    let rafId;
    const onResize = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(handleResize);
    };

    window.addEventListener('resize', onResize);
    handleResize(); // Initial set

    return () => {
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(rafId);
    };
  }, []);

  // --- GLOBAL FOCUS GUARD (Fixes Electron Input Lockout) ---
  useEffect(() => {
    // When a modal closes, focus often drops to 'document.body'. 
    // In Electron, this can sometimes "lock" inputs until the window is re-focused.
    const handleGlobalMouseDown = () => {
      if (document.activeElement === document.body || !document.activeElement) {
        // Force the renderer to re-sync focus state
        window.focus();
      }
    };

    window.addEventListener('mousedown', handleGlobalMouseDown);
    return () => {
      window.removeEventListener('mousedown', handleGlobalMouseDown);
    };
  }, []);

  // --- GLOBAL SOCKET.IO & NOTIFICATION HANDLER ---
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) return;

    const newSocket = io('https://www.rps-mgmtools.online:16908', {
      auth: { token }
    });

    setSocket(newSocket);

    // 🚀 Application-Level Heartbeat (Every 2 mins)
    const heartbeatInterval = setInterval(() => {
      if (newSocket.connected) {
        let userId = null;
        let userRole = null;
        try {
          const currentToken = localStorage.getItem('token');
          if (currentToken) {
            const decoded = jwtDecode(currentToken);
            userId = decoded.user?.id || decoded.id;
            userRole = decoded.user?.role || decoded.role || localStorage.getItem('role');
          }
        } catch (e) {}
        if (userId) newSocket.emit('app-heartbeat', { userId, role: userRole });
      }
    }, 120000);

    // Listen for client disconnection alerts
    newSocket.on('client-disconnected', (client) => {
      // Play a different, more urgent sound for alerts
      setAlert({ type: 'error', message: `🚨 DISCONNECTED: ${client.pppoe_username}` });
      setTimeout(() => setAlert(null), 5000);
      
      const audio = new Audio('https://assets.mixkit.co/sfx/preview/mixkit-warning-alarm-buzzer-991.mp3');
      audio.play().catch(e => console.warn("Sound blocked", e));
    });

    // Listen for client connection alerts
    newSocket.on('client-connected', (client) => {
      // Play a pleasant, subtle success chime when they come back online
      setAlert({ type: 'success', message: `✅ BACK ONLINE: ${client.pppoe_username}` });
      setTimeout(() => setAlert(null), 5000);

      const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2018/2018-preview.mp3');
      audio.volume = 0.4;
      audio.play().catch(e => console.warn("Sound blocked", e));
    });

    return () => {
      clearInterval(heartbeatInterval);
      newSocket.disconnect();
    };
  }, [navigate]); // Re-run when navigation occurs (which happens after login/logout)

  // --- STRICT SESSION MANAGER ---
  useEffect(() => {
    // 1. Axios Interceptor: Catch 401/403 Backend Rejections Globally
    const interceptor = axios.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response && (error.response.status === 401 || error.response.status === 403)) {
          console.warn('Session expired or unauthorized. Logging out.');
          localStorage.removeItem('token');
          localStorage.removeItem('role');
          navigate('/'); // Kick them to the login screen
        }
        return Promise.reject(error);
      }
    );

    // 2. Idle Timeout Logic (Skip if "Stay Logged In" is active)
    const token = localStorage.getItem('token');
    // Check both the token's exp claim and the explicit user preference
    let isStayLoggedIn = localStorage.getItem('stayLoggedIn') === 'true';
    if (token) {
      try {
        const decoded = jwtDecode(token);
        if (!decoded.exp) isStayLoggedIn = true;
      } catch (e) { /* Invalid tokens handled by interceptor or other guards */ }
    }

    let cleanupIdleTimer = () => {};

    if (!isStayLoggedIn) {
      let idleTimer;
      const handleUserActivity = () => {
        clearTimeout(idleTimer);
        // Set timer for 30 minutes (30 * 60 * 1000 milliseconds)
        idleTimer = setTimeout(() => {
          localStorage.removeItem('token');
          localStorage.removeItem('role');
          navigate('/');
        }, 30 * 60 * 1000); 
      };

      // Listen for any interaction to reset the timer
      window.addEventListener('keydown', handleUserActivity);
      window.addEventListener('click', handleUserActivity);
      window.addEventListener('scroll', handleUserActivity);

      // Start the timer on first load
      handleUserActivity();

      cleanupIdleTimer = () => {
        clearTimeout(idleTimer);
        window.removeEventListener('keydown', handleUserActivity);
        window.removeEventListener('click', handleUserActivity);
        window.removeEventListener('scroll', handleUserActivity);
      };
    }

    // Cleanup function when component unmounts
    return () => {
      axios.interceptors.response.eject(interceptor);
      cleanupIdleTimer();
    };
  }, [navigate]);
  // --- END SESSION MANAGER ---

  // The menu items for your sidebar
  const menuItems = [
    { name: '👥 Client Dashboard', path: '/admin' },
    { name: '🖧 MikroTik Dashboard', path: '/admin/mikrotik' },
    { name: '🎧 Support & Diagnostics', path: '/admin/support' },
    { name: '📡 Router Sync & Audit', path: '/admin/network' },
    { name: '🗺️ NAP Boxes', path: '/admin/nap-boxes' },
    { name: '👷 Staff Management', path: '/admin/staff' },
    { name: '📝 Registration', path: '/admin/register' },
    { name: '⚡ Pricing Plans', path: '/admin/plans' },
  ];

  const handleLogout = () => {
    // Destroy the VIP passes and kick them to the login screen
    if (socket) {
      socket.disconnect();
      setSocket(null);
    }
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    navigate('/');
  };

  return (
    <div className="flex h-screen bg-gray-900 text-gray-100 font-sans overflow-hidden">
      
      {/* LEFT SIDEBAR */}
      <aside className="w-96 bg-gray-800 border-r border-gray-700 flex flex-col">
       {/* RPS Logo Area */}
        <div className="h-24 flex flex-col items-center justify-center border-b border-gray-700 p-4 text-center bg-gray-900 shadow-inner">
          <h1 className="text-2xl font-black text-blue-500 tracking-tight leading-tight">
            RPS <span className="text-white font-medium text-base block">Network & Data Solution</span>
          </h1>
          <p className="text-xs text-blue-300 italic mt-1 font-light tracking-wide">
            "Lightning speed internet technology"
          </p>
        </div>
        {/* Top Half: Scrollable Navigation Links */}
        <nav className="flex-1 p-4 space-y-2 overflow-y-auto min-h-0">
          {menuItems.map((item) => {
            // Check if this is the page we are currently looking at
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.name}
                to={item.path}
                className={`block px-4 py-3 rounded-lg transition-colors text-base font-medium ${
                  isActive 
                    ? 'bg-blue-600 text-white shadow-md' 
                    : 'text-gray-400 hover:bg-gray-700 hover:text-white'
                }`}
              >
                {item.name}
              </Link>
            );
          })}
        </nav>

        {/* Bottom Half: ChatBox */}
        <div className="h-2/5 border-t border-gray-700 flex flex-col">
          <ChatBox socket={socket} />
        </div>

        {/* User Info & Logout at the bottom */}
        <div className="p-4 border-t border-gray-700 shrink-0 flex justify-between items-center">
          <CurrentUser />
          <button
            onClick={handleLogout}
            className="px-3 py-2 text-sm font-medium text-red-400 bg-red-900/20 rounded-lg border border-red-800/50 hover:bg-red-600 hover:text-white transition-colors"
          >
            Log Out
          </button>
        </div>
      </aside>

      {/* RIGHT SIDE: MAIN CONTENT AREA */}
      <main 
        className="flex-1 flex flex-col overflow-hidden outline-none"
        tabIndex="-1" 
        onClick={() => { if(document.activeElement === document.body) window.focus(); }}
      >
        {/* GLOBAL ALERT TOAST */}
        {alert && (
          <div className={`fixed top-4 right-4 z-[5000] p-4 rounded-xl border shadow-2xl animate-bounce flex items-center gap-3 ${
            alert.type === 'error' ? 'bg-red-900 border-red-500 text-white' : 'bg-emerald-900 border-emerald-500 text-white'
          }`}>
            <span className="text-xl">{alert.type === 'error' ? '🔴' : '🟢'}</span>
            <span className="font-bold">{alert.message}</span>
          </div>
        )}

        {/* Top Header Bar */}
        <header className="h-16 bg-gray-800 border-b border-gray-700 flex items-center px-8 shadow-sm">
          <h2 className="text-xl font-medium text-gray-300">Control Center</h2>
        </header>

        {/* The actual page content gets injected here! */}
        <div className="flex-1 overflow-y-auto p-8 bg-gray-900">
          {children}
        </div>
      </main>

    </div>
  );
}