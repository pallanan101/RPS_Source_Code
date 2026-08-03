import { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import axios from 'axios';
import { MapContainer, TileLayer, Marker, Popup, Polyline } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

// --- LEAFLET ICON FIX ---
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

const getIcon = (type) => {
  let color = 'blue'; // Default NAP
  if (type === 'SPLITTER') color = 'violet';
  if (type === 'OLT') color = 'gold';

  return new L.Icon({
    iconUrl: `https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-${color}.png`,
    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowSize: [41, 41]
  });
};

const defaultCenter = [15.36073, 120.9015];

// --- GENERIC TRACE SCRIPT (Scrapes Globe WiFi 6 instantly) ---
const getTraceScript = (model, user, pass, speed) => `
  (function() {
     var proceedLink = document.getElementById('proceed-link');
     if (proceedLink) { proceedLink.click(); return; }
     
     var isFast = '${speed}' === 'fast';
     var dbUser = '${user || ''}';
     var dbPass = '${pass || ''}';

     var attempts = 0;
     var checkSignal = setInterval(function() {
         attempts++;
         if (attempts > (isFast ? 4 : 30)) { clearInterval(checkSignal); return; }

         // =====================================================================
         // STATE 1: DIRECT SIGNAL EXTRACTION (TEXT SCANNER)
         // =====================================================================
         // Recursively scans the DOM for the signal value. If the router exposes 
         // the signal on the login screen (like Globe WiFi 6), we grab it instantly.
         function findSignal(doc) {
             if (!doc) return null;
             var lbls = doc.querySelectorAll('label, td, span, div, font, li');
             for (var j = 0; j < lbls.length; j++) {
                 var el = lbls[j];
                 if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
                 
                 var text = (el.innerText || '').trim();
                 var cleanText = text.replace(/:$/, '').trim().toLowerCase();
                 
                 var isLabel = cleanText === 'rx power' || 
                               cleanText === 'optical module input power(dbm)' || 
                               cleanText === 'rx optical power' || 
                               cleanText === 'received optical power';
                               
                 if (isLabel) {
                     var valNode = el.nextElementSibling || el.parentElement.nextElementSibling;
                     while (valNode && (valNode.tagName === 'SCRIPT' || valNode.tagName === 'STYLE')) {
                         valNode = valNode.nextElementSibling;
                     }
                     if (valNode) {
                         var valText = valNode.innerText || valNode.textContent;
                         var match = valText.match(/(-?\\d+(\\.\\d+)?)/);
                         if (match && match[1]) return match[1];
                     }
                 } else if (text.length > 0 && text.length < 200) {
                     var lowerText = text.toLowerCase();
                     if (lowerText.includes('rx power') || lowerText.includes('input power') || lowerText.includes('received optical') || lowerText.includes('rx optical')) {
                         // Strictly lock onto the number that comes AFTER our specific keyword
                         var fallbackMatch = text.match(/(?:rx power|input power|received optical|rx optical)[^\\d-]*(-?\\d+(\\.\\d+)?)/i);
                         if (fallbackMatch && fallbackMatch[1]) return fallbackMatch[1];
                     }
                 }
             }
             return null;
         }

         var rxVal = findSignal(document);
         if (!rxVal) {
             var mainFrame = document.getElementById('mainFrame') || document.getElementById('menuIframe');
             if (mainFrame) {
                 try { rxVal = findSignal(mainFrame.contentDocument || mainFrame.contentWindow.document); } catch(e) {}
             }
         }

         if (rxVal) {
             clearInterval(checkSignal);
             console.log("TRACE_RESULT:" + rxVal);
             return;
         }

         if (isFast) return; // Fast Track stops here

         // WAIT 3 TICKS (~1.5s): Give Vue/React apps time to load async PON data on the login screen before we force a login
         if (attempts < 3) return;

         // =====================================================================
         // STATE 2: ERROR/TOAST DETECTION (DATABASE CREDENTIALS FALLBACK)
         // =====================================================================
         // If the default password fails, the router usually shows an error message.
         // This detects that error and switches 'window.hasFallenBack' to true,
         // which forces the script to use the specific credentials from the RPS database.
         if (window.hasLogged && !window.hasFallenBack) {
             var errorToast = document.querySelector('.el-message__content, #errmsg, #errnote, #error, .notecontent, .error');
             var errorText = errorToast ? (errorToast.innerText || errorToast.textContent || '').toLowerCase() : '';
             
             if (errorText.includes('fail') || errorText.includes('incorrect') || errorText.includes('wrong') || errorText.includes('error') || errorText.includes('invalid') || errorText.includes('retry')) {
                 console.log("TRACE_FALLBACK: Router rejected default credentials. Trying DB credentials...");
                 window.hasLogged = false; 
                 window.hasFallenBack = true;
             }
         }

         // =====================================================================
         // STATE 3: LOGIN INJECTION (ROUTER FINGERPRINTING & CREDENTIALS)
         // =====================================================================
         // HOW TO ADD A NEW ROUTER'S LOGIN:
         // 1. Inspect the router's login page. Find the unique ID/class of the Username input.
         // 2. Add a variable here: var uMyNewRouter = document.querySelector('#UniqueUserField');
         // 3. Add it to the 'isLoginPage' OR condition below.
         // 4. Create an 'else if (uMyNewRouter)' block to assign targetU, targetP, and targetB.
         // 5. Assign defUser and defPass (the factory default credentials for this model).
         // =====================================================================
         var uGlobe = document.querySelector('[data-id="index-username"]');
         var uHuawei = document.querySelector('#txt_Username');
         var uZTE1 = document.querySelector('#username'); // ZTE F660 / HKZ28A
         var uZTE2 = document.querySelector('#Frm_Username');
         var uGen = document.querySelector('#Username');

         var isLoginPage = uGlobe || uHuawei || uZTE1 || uZTE2 || uGen;

         if (isLoginPage) {
             if (window.hasLogged) return;
             
             var targetU = null, targetP = null, targetB = null;
             var defUser = '', defPass = '';

             if (uGlobe) {
                 targetU = uGlobe; targetP = document.querySelector('[data-id="index-password"]'); targetB = document.querySelector('[data-id="index-btn-login.loginWaitTime"]');
                 defUser = 'admin'; defPass = '';
             } else if (uHuawei) {
                 targetU = uHuawei; targetP = document.querySelector('#txt_Password'); targetB = document.querySelector('#loginbutton');
                 defUser = 'telecomadmin'; defPass = 'admintelecom';
             } else if (uZTE2) {
                 targetU = uZTE2; targetP = document.querySelector('#Frm_Password'); targetB = document.querySelector('#LoginId');
                 defUser = 'admin'; defPass = 'admin';
             } else if (uZTE1) {
                 // Fixed ZTE 1 selector and relaxed visibility constraints to prevent 'wrong input' errors
                 targetU = uZTE1; targetP = document.querySelector('#password'); targetB = document.querySelector('#LoginId') || document.querySelector('.submitBtn');
                 defUser = 'admin'; defPass = 'RRsantos08';
             } else if (uGen) {
                 targetU = uGen; targetP = document.querySelector('#Password'); targetB = document.querySelector('#btnSubmit');
                 defUser = 'admin'; defPass = 'admin';
             }

             if (targetU && targetP && targetB) {
                 window.hasLogged = true;
                 
                 // Fallback to database credentials if default fails
                 var finalUser = window.hasFallenBack && dbUser ? dbUser : defUser;
                 var finalPass = window.hasFallenBack && dbPass ? dbPass : defPass;

                 var nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
                 if (nativeSetter) {
                     try { nativeSetter.call(targetU, finalUser); } catch(e) { targetU.value = finalUser; }
                     try { nativeSetter.call(targetP, finalPass); } catch(e) { targetP.value = finalPass; }
                 } else {
                     targetU.value = finalUser; targetP.value = finalPass;
                 }
                 
                 targetU.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
                 targetP.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
                 // Force trigger change and blur for strict routers (like ZTE)
                 targetU.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
                 targetP.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
                 try { targetU.blur(); targetP.blur(); } catch(e) {}

                 setTimeout(function() {
                     if (uGlobe) { targetB.removeAttribute('disabled'); targetB.classList.remove('is-disabled'); }
                     if (typeof window.LoginSubmit === 'function') window.LoginSubmit(targetB.id || 'loginbutton');
                     else if (typeof window.dosubmit === 'function') window.dosubmit();
                     else if (typeof window.SubmitForm === 'function') window.SubmitForm();
                     else targetB.click();
                 }, 1000);
             }
             return;
         }

         // =====================================================================
         // STATE 4: POST-LOGIN NAVIGATOR (DOM-AWARE)
         // =====================================================================
         // HOW TO ADD A NEW ROUTER'S NAVIGATION:
         // 1. Inspect the router's dashboard after logging in.
         // 2. Find the ID of the menu button that leads to "Network" or "System Info".
         // 3. Find the ID of the submenu button that leads to "Optical Info" or "PON".
         // 4. Create a new block below (e.g., // 4. My New Router Navigation)
         // 5. Use window.clicked flags to ensure you only click each button once.
         // 6. Use setTimeout for the submenu click to give the page time to render.
         // =====================================================================
         
         // 1. Huawei EG8145V5 & HG8145V5 Navigation
         var sysInfo = document.getElementById('Systeminfo') || document.getElementById('name_Systeminfo');
         var opticInfo = document.getElementById('opticinfo') || document.getElementById('name_opticinfo');
         if (sysInfo || opticInfo) {
             var isOptActive = document.querySelector('.SecondMenuTitleActive') && document.querySelector('.SecondMenuTitleActive').innerText.includes('Optical');
             if (!isOptActive) {
                 if (sysInfo && !sysInfo.classList.contains('menuContentActive') && !window.clickedSys) {
                     window.clickedSys = true;
                     sysInfo.click();
                 }
                 if (opticInfo && !window.clickedOpt) {
                     window.clickedOpt = true;
                     setTimeout(function() { opticInfo.click(); }, 1000);
                 }
             }
             return;
         }

         // 2. ZTE HKZ28A & F670L Navigation
         var smWanStatu = document.getElementById('smWanStatu');
         var ssmGemStat = document.getElementById('ssmGemStat');
         if (smWanStatu || ssmGemStat) {
             var isGemActive = ssmGemStat && ssmGemStat.parentElement && ssmGemStat.parentElement.classList.contains('class3li_selected');
             if (!isGemActive) {
                 if (ssmGemStat && !window.clickedGem) {
                     window.clickedGem = true;
                     ssmGemStat.click();
                 } else if (smWanStatu && !window.clickedWan) {
                     window.clickedWan = true;
                     smWanStatu.click();
                 }
             }
             return;
         }
         
         // 3. FiberHome PT939 Navigation
         var pT939Nav = document.querySelector('a[onclick*="LoadPage(\\'2\\')"]'); 
         var pT939Pon = document.getElementById('V_PON链路连接信息');
         if (pT939Nav || pT939Pon) {
             if (pT939Pon && !window.clickedPon) {
                 window.clickedPon = true;
                 pT939Pon.click();
             } else if (pT939Nav && !window.clickedNav2) {
                 window.clickedNav2 = true;
                 pT939Nav.click();
             }
             return;
         }
     }, 500);
  })();
`;

export default function ClientDashboard() {
  const [clients, setClients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [routerStatus, setRouterStatus] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeFilter, setActiveFilter] = useState('ALL'); // Filters: ALL, TECH_ISSUE, LATE, DUE_TODAY, TERMINATED
  const [sortConfig, setSortConfig] = useState({ key: 'client_id', direction: 'desc' });
  
  const [swapModal, setSwapModal] = useState({ isOpen: false, client: null });
  const [swapFormData, setSwapFormData] = useState({
    pppoe_username: '', pppoe_password: '', router_model: '', router_web_user: 'admin', router_web_pass: '', router_lan_ip: '', modem_mac_address: '', modem_serial: ''
  });

  // --- PROVISIONING / AUTOMATION STATES ---
  const [swapSuccessData, setSwapSuccessData] = useState(null);
  const [automation, setAutomation] = useState({
    isOpen: false, gatewayInput: '192.168.254.254', selectedGateway: '', status: 'Idle', logs: []
  });
  const automationWebviewRef = useRef(null);
  
  const [availableSecrets, setAvailableSecrets] = useState([]);
  const [isScanningSecrets, setIsScanningSecrets] = useState(false);
  const [selectedSecretIndex, setSelectedSecretIndex] = useState('-1');
  const [assignModal, setAssignModal] = useState({ isOpen: false, client: null });
  const [assignFormData, setAssignFormData] = useState({ nap_id: '', port_number: '' });
  const [naps, setNaps] = useState([]);
  const [portData, setPortData] = useState([]);
  const [assigning, setAssigning] = useState(false);
  const navigate = useNavigate();
  const getToken = () => localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${getToken()}` };

const [activeGhosts, setActiveGhosts] = useState([]);
const [showGhosts, setShowGhosts] = useState(false);
const [isScanning, setIsScanning] = useState(false);

// --- OPTICAL SIGNAL TRACING & AUTO-LOGIN ---
const [signalData, setSignalData] = useState({}); // { [client_id]: { loading: false, rx: '-23.5' } }
const [fastQueue, setFastQueue] = useState([]);
const [slowQueue, setSlowQueue] = useState([]);
const [activeFast, setActiveFast] = useState([null, null, null, null]); // 4 Fast Workers
const [activeSlow, setActiveSlow] = useState([null, null, null, null]); // 4 Slow Workers
const [autoLoginClient, setAutoLoginClient] = useState(null);
const autoLoginRef = useRef(null);

const [editingWeb, setEditingWeb] = useState(null);
const [webForm, setWebForm] = useState({ user: '', pass: '' });

// --- PAYMENT MODAL STATES ---
const [paymentModal, setPaymentModal] = useState({ isOpen: false, data: null });
const [paymentForm, setPaymentForm] = useState({ payment_method: 'Cash', reference_number: '' });
const [selectedInvoiceIds, setSelectedInvoiceIds] = useState(new Set());
const [shouldRestore, setShouldRestore] = useState(false);
const [fetchingInvoicesId, setFetchingInvoicesId] = useState(null);

const fetchActiveGhosts = async () => {
    setIsScanning(true);
    try {
        const res = await axios.get('https://www.rps-mgmtools.online:16908/api/clients/active-ghosts', { headers });
        setActiveGhosts(res.data);
        setShowGhosts(true);
    } catch (err) {
        alert("Failed to scan for active ghosts.");
    } finally {
        setIsScanning(false);
    }
};

  const handleKillGhost = async (username) => {
    if (!window.confirm(`⚠️ Are you sure you want to permanently nuke the rogue secret: ${username}?`)) return;
    try {
        await axios.delete(`https://www.rps-mgmtools.online:16908/api/network/rogue/${username}`, { headers });
        // Immediately rescan to verify they are gone
        fetchActiveGhosts(); 
    } catch (err) {
        alert('Failed to delete rogue secret from MikroTik.');
    }
};
  // Current Day in Jaen (1-31)
  const currentDay = new Date().getDate(); 

  // Helper: Calculate smart late duration (e.g., "4 months and 2 days")
  const getLateDuration = (dateString) => {
    if (!dateString) return '';
    const due = new Date(dateString);
    const now = new Date();
    const diff = now - due;
    
    // If negative or invalid, ignore
    if (diff < 0) return 'Late';

    const totalDays = Math.floor(diff / (1000 * 60 * 60 * 24));
    if (totalDays < 30) return `${totalDays} days late`;

    const months = Math.floor(totalDays / 30);
    const days = totalDays % 30;
    return `${months} months and ${days} days late`;
  };

  // Helper: Check if client is strictly late (at least 1 day past due date)
  const isPastDue = (dateString) => {
    if (!dateString) return false;
    // Handles both "YYYY-MM-DD" and "YYYY-MM-DDTHH:mm:ss.sssZ"
    const isoDate = dateString.split('T')[0];
    const [y, m, d] = isoDate.split('-').map(Number);
    const dueMidnight = new Date(y, m - 1, d);
    dueMidnight.setDate(dueMidnight.getDate() + 16); // 16 Days Grace Period
    const todayMidnight = new Date();
    todayMidnight.setHours(0, 0, 0, 0);
    return todayMidnight > dueMidnight;
  };

  // Helper: Get exact days pending for grace period
  const getDaysPending = (dateString) => {
    if (!dateString) return -1;
    const isoDate = dateString.split('T')[0];
    const [y, m, d] = isoDate.split('-').map(Number);
    const dueMidnight = new Date(y, m - 1, d);
    const todayMidnight = new Date();
    todayMidnight.setHours(0, 0, 0, 0);
    return Math.round((todayMidnight.getTime() - dueMidnight.getTime()) / (1000 * 60 * 60 * 24));
  };

  // --- SIGNAL TRACING SCRIPTS & LOGIC ---
  const handleQueueTrace = (client) => {
    setSignalData(prev => ({ ...prev, [client.client_id]: { loading: true, rx: null } }));
    setFastQueue(prev => [...prev, client]);
  };

  const handleTraceAll = () => {
    const onlineClients = clients.filter(c => c.is_online && c.ip_address);
    const newQueue = [];
    const newSignalData = { ...signalData };
    
    onlineClients.forEach(c => {
      const inFastQ = fastQueue.some(q => q.client_id === c.client_id);
      const inSlowQ = slowQueue.some(q => q.client_id === c.client_id);
      const inFastA = activeFast.some(a => a?.client_id === c.client_id);
      const inSlowA = activeSlow.some(a => a?.client_id === c.client_id);

      if (!inFastQ && !inSlowQ && !inFastA && !inSlowA) {
        newQueue.push(c);
        newSignalData[c.client_id] = { loading: true, rx: null };
      }
    });
    
    setSignalData(newSignalData);
    setFastQueue(prev => [...prev, ...newQueue]);
  };

  // --- DUAL-QUEUE DISPATCHERS ---
  // Fast Track Dispatcher
  useEffect(() => {
    if (fastQueue.length > 0) {
      const freeIndex = activeFast.findIndex(t => t === null);
      if (freeIndex !== -1) {
        const nextItem = fastQueue[0];
        setActiveFast(prev => { const n = [...prev]; n[freeIndex] = nextItem; return n; });
        setFastQueue(prev => prev.slice(1));
      }
    }
  }, [fastQueue, activeFast]);

  // Slow Track Dispatcher
  useEffect(() => {
    if (slowQueue.length > 0) {
      const freeIndex = activeSlow.findIndex(t => t === null);
      if (freeIndex !== -1) {
        const nextItem = slowQueue[0];
        setActiveSlow(prev => { const n = [...prev]; n[freeIndex] = nextItem; return n; });
        setSlowQueue(prev => prev.slice(1));
      }
    }
  }, [slowQueue, activeSlow]);

  // Worker Completion Handler
  const handleTraceComplete = (client, speed, index, result) => {
    if (result === 'ERR' && speed === 'fast') {
      // Fast Track Failed (Timeout or Error) -> Pass to Slow Queue
      setSlowQueue(prev => [...prev, client]);
    } else {
      // Final Success OR Slow Track Failed
      setSignalData(prev => ({ ...prev, [client.client_id]: { loading: false, rx: result } }));
    }
    
    // Free up the worker slot
    if (speed === 'fast') {
      setActiveFast(prev => { const n = [...prev]; n[index] = null; return n; });
    } else {
      setActiveSlow(prev => { const n = [...prev]; n[index] = null; return n; });
    }
  };

  const fetchDashboard = async () => {
    setLoading(true);
    try {
      const { data } = await axios.get('https://www.rps-mgmtools.online:16908/api/clients/dashboard', { headers });
      setClients(data.clients || []);
      setRouterStatus(data.router_online);
    } catch (err) {
      setRouterStatus(false);
      console.error('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    
    fetchDashboard();
    const interval = setInterval(fetchDashboard, 30000);
    return () => clearInterval(interval);
  }, []);

const handleArchive = async (subId) => {
    if (!window.confirm("📦 ARCHIVE CLIENT?\n\nThis will:\n1. Hide client from dashboard\n2. FREE up the NAP Port\n3. Disconnect any active session")) return;
    try {
      await axios.put(`https://www.rps-mgmtools.online:16908/api/clients/archive/${subId}`, {}, { headers });
      fetchDashboard();
      alert('Client archived and port freed.');
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to archive client.');
    }
  };
    

  const handleForceRestore = async (subId, pppoe) => {
    if (!window.confirm(`Are you sure you want to FORCE RESTORE connection for ${pppoe}? This will bypass billing checks and set the subscription to active.`)) return;
    try {
      await axios.put(`https://www.rps-mgmtools.online:16908/api/clients/restore/${subId}`, {}, { headers });
      fetchDashboard(); // Refresh table
      alert('Connection restored successfully!');
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to restore connection.');
    }
  };




  const handleTerminate = async (subId, pppoe) => {
    if (!window.confirm(`Are you sure you want to terminate ${pppoe} and move them to NON_PAYMENT?`)) return;
    try {
      await axios.put(`https://www.rps-mgmtools.online:16908/api/clients/terminate/${subId}`, {}, { headers });
      fetchDashboard(); // Refresh table
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to terminate client.');
    }
  };

  const handleScanSecrets = async () => {
    setIsScanningSecrets(true);
    try {
      const res = await axios.get('https://www.rps-mgmtools.online:16908/api/network/client-sync', { headers });
      setAvailableSecrets(res.data.rogue || []);
      if (res.data.rogue?.length === 0) alert('No available ghost secrets found on the router.');
    } catch (err) {
      alert('Failed to scan for available secrets.');
    } finally {
      setIsScanningSecrets(false);
    }
  };

  // --- Replace Router LOGIC ---
  const handleOpenSwap = (client) => {
    setAvailableSecrets([]);
    setSelectedSecretIndex('-1');
    const genLan = `192.168.${Math.floor(Math.random() * (250 - 13 + 1)) + 13}.1`;
    setSwapFormData({
      pppoe_username: client.pppoe_username || '',
      pppoe_password: client.pppoe_password || '',
      router_model: client.router_model || '',
      router_web_user: client.web_username || 'admin',
      router_web_pass: client.web_password || '',
      router_lan_ip: client.router_lan_ip && client.router_lan_ip !== '192.168.254.254' ? client.router_lan_ip : genLan,
      modem_mac_address: client.modem_mac_address || '',
      modem_serial: client.modem_serial || ''
    });
    setSwapModal({ isOpen: true, client });
  };

  const handleGenerateSwapPPPoE = () => {
    if (!swapModal.client) return;
    setSelectedSecretIndex('-1');
    const firstName = swapModal.client.first_name ? swapModal.client.first_name.trim().replace(/\s+/g, '') : 'User';
    const lastName = swapModal.client.last_name ? swapModal.client.last_name.trim().replace(/\s+/g, '') : 'Name';
    const randomHex = Math.floor(Math.random() * 65535).toString(16).padStart(4, '0');
    const pppoeUser = `${firstName}_${lastName}_${randomHex}`; // Append hex to ensure uniqueness during swap
    const pppoePass = Math.random().toString(36).slice(-8).padStart(8, '0');
    setSwapFormData(prev => ({ ...prev, pppoe_username: pppoeUser, pppoe_password: pppoePass }));
  };

  // --- AUTOMATION INJECTION SCRIPTS ---
  const addAutoLog = (msg) => {
    setAutomation(prev => ({ ...prev, logs: [...prev.logs, `[${new Date().toLocaleTimeString()}] ${msg}`] }));
  };

  const handleStartAutomation = () => {
    const target = automation.gatewayInput || '192.168.254.254';
    addAutoLog(`🚀 Initiating injection to gateway: ${target}`);
    setAutomation(prev => ({ 
      ...prev, 
      selectedGateway: target, 
      status: 'Running', 
      isOpen: true,
      logs: [] 
    }));
  };

  const getInjectionScript = () => {
    if (!swapSuccessData) return "";
    const webUser = swapSuccessData.router_web_user || 'tech';
    const webPass = swapSuccessData.router_web_pass || '';
    const webPassLower = webPass.toLowerCase();

    const pppoeUser = swapSuccessData.provision_pppoe_user;
    const pppoePass = swapSuccessData.provision_pppoe_pass;
    const lastName = swapSuccessData.last_name ? swapSuccessData.last_name.trim().replace(/\s+/g, '') : 'User';
    
    const lanIp = swapSuccessData.router_lan_ip || '192.168.254.1';
    const ipParts = lanIp.split('.');
    const subnetBase = ipParts.length === 4 ? ipParts.slice(0, 3).join('.') : '192.168.254';

    return `
      (function() {
        if (window.injectionStarted) return;
        window.injectionStarted = true;
        console.log('DEBUG: Virtual Technician Loaded.');

        var setVal = function(selector, val) {
            var el = document.querySelector(selector);
            if(!el) return false;
            el.focus();
            if (typeof el.select === 'function') el.select();
            var success = false;
            try { success = document.execCommand('insertText', false, val); } catch(e) {}
            if (!success) {
                var nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
                if (nativeSetter) nativeSetter.call(el, val);
                else el.value = val;
            }
            if (el._value !== undefined) el._value = val;
            el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
            el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
            el.blur();
            return true;
        };

        var tick = 0;
        window.passToUse = window.passToUse || '${webPass}';
        var interval = setInterval(function() {
            try {
                tick++;
                var toast = document.querySelector('.el-message__content');
                if (toast && toast.innerText && toast.innerText !== window.lastT) {
                    window.lastT = toast.innerText;
                    console.log('ROUTER_TOAST: ' + toast.innerText);
                    if (toast.innerText.toLowerCase().includes('fail') || toast.innerText.toLowerCase().includes('incorrect')) {
                        if (window.passToUse === '${webPass}') {
                            window.passToUse = '${webPassLower}';
                            window.isLoggingInFlag = false; window.loginClicked = false; window.hasTyped = false;
                        }
                    }
                }
                var loginBtn = document.querySelector('[data-id="index-btn-login.loginWaitTime"]');
                if (document.querySelector('.login-main') || loginBtn) {
                    if (loginBtn && loginBtn.classList.contains('is-loading')) return;
                    if (!window.isLoggingInFlag) { console.log('LOGGING_IN'); window.isLoggingInFlag = true; }
                    if (!window.hasTyped) {
                        setVal('[data-id="index-username"]', '${webUser}');
                        setVal('[data-id="index-password"]', window.passToUse);
                        var passField = document.querySelector('[data-id="index-password"]');
                        if (passField) passField.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
                        window.hasTyped = true; return;
                    }
                    if (window.loginClicked) return;
                    if (loginBtn) {
                        loginBtn.removeAttribute('disabled'); loginBtn.classList.remove('is-disabled');
                        loginBtn.click(); window.loginClicked = true;
                        setTimeout(function() { window.loginClicked = false; window.hasTyped = false; }, 3000);
                    }
                    return;
                }
                if (!window.hasWAN && !window.location.hash.includes('internet')) {
                    if (!document.querySelector('.login-main')) {
                        if (!window.navWAN) { window.navWAN = true; setTimeout(function() { window.location.hash = '/network/internet'; }, 1500); }
                    }
                    return;
                }
                if (window.location.hash.includes('internet') && !window.hasWAN) {
                    var pppoeRadio = document.querySelector('input[value="PPPoE"]');
                    if (pppoeRadio && !pppoeRadio.checked) { pppoeRadio.click(); return; }
                     
                    var ipv6Switch = document.querySelector('[data-id="internet-ipv6Enabled"]');
                    if (ipv6Switch && ipv6Switch.classList.contains('is-checked')) {
                        ipv6Switch.click(); return; 
                    }
                    var saveBtn = document.querySelector('[data-id="internet-btn-tips.save"]');
                    var userField = document.querySelector('[data-id="internet-UserName"]');
                    if (userField) {
                        if (!window.injectWAN) { console.log('INJECTING_PPPOE'); window.injectWAN = true; }
                        setVal('[data-id="internet-UserName"]', '${pppoeUser}');
                        setVal('[data-id="internet-PassWord"]', '${pppoePass}');
                        setVal('[data-id="internet-VLANID"]', '1030');
                        if (saveBtn && userField.value === '${pppoeUser}') { saveBtn.click(); window.hasWAN = true; setTimeout(function() { window.location.hash = '/accessControl'; }, 3000); }
                    }
                    return;
                }
                if (window.location.hash.includes('accessControl') && !window.hasAccess) {
                    if (!window.injectAccess) { console.log('ENABLING_REMOTE_ACCESS'); window.injectAccess = true; }
                    var dialog = document.querySelector('.el-dialog__wrapper');
                    var statusSwitch = document.querySelector('[data-id="accessControl-status"]');
                    var okBtn = document.querySelector('[data-id="accessControl-btn-tips.ok"]');
                    var saveBtn = document.querySelector('[data-id="accessControl-btn-tips.save"]');
                    if (window.accessRulesEdited === undefined) window.accessRulesEdited = 0;
                    if (window.accessRulesEdited < 2) {
                        var targetProtocol = window.accessRulesEdited === 0 ? 'HTTP/HTTPS' : 'ICMP';
                        if (!window.isEditingAccess) {
                            var rows = document.querySelectorAll('.el-table__row');
                            for(var i=0; i<rows.length; i++) {
                                if(rows[i].innerHTML.includes('WAN') && rows[i].innerHTML.includes(targetProtocol)) {
                                    if (rows[i].innerHTML.includes('OFF')) {
                                        var btn = rows[i].querySelector('.el-icon-edit');
                                        if (btn) { btn.click(); window.isEditingAccess = true; }
                                    } else {
                                        window.accessRulesEdited++;
                                    }
                                    break;
                                }
                            }
                        } else if (dialog && dialog.style.display !== 'none') {
                            if (statusSwitch) {
                                var checkbox = statusSwitch.querySelector('input[type="checkbox"]');
                                if (checkbox && !checkbox.checked) statusSwitch.click();
                            }
                            if (okBtn) {
                                okBtn.click();
                                window.isEditingAccess = false;
                                window.accessRulesEdited++;
                            }
                        }
                    } else {
                        if (saveBtn) saveBtn.click();
                        window.hasAccess = true;
                        setTimeout(function() { window.location.hash = '/basicIndex/basic2'; }, 1500);
                    }
                    return;
                }
                if ((window.location.hash.includes('wifi') || window.location.hash.includes('wlan') || window.location.hash.includes('basic1') || window.location.hash.includes('basic2')) && !window.hasWIFI) {
                    if (!window.wifiPageTime) window.wifiPageTime = Date.now();
                    if (Date.now() - window.wifiPageTime < 2000) return; 

                    var unifiedTabInput = document.querySelector('input[value="BASIC2"]');
                    var splitTabInput = document.querySelector('input[value="BASIC1"]');
                    var unifiedLabel = unifiedTabInput ? unifiedTabInput.closest('label') : null;
                    var splitLabel = splitTabInput ? splitTabInput.closest('label') : null;

                    // 1. Try to activate Unified tab first to check the switch
                    if (unifiedLabel && !window.checkedUnifiedStatus) {
                        if (!unifiedLabel.classList.contains('is-active')) {
                            if (!window.clickedUnifiedTab) {
                                console.log('SWITCHING_TO_UNIFIED_WIFI');
                                unifiedLabel.click();
                                window.clickedUnifiedTab = true;
                                window.wifiPageTime = Date.now(); // Reset timer to allow content to load
                                return;
                            }
                        }
                        // Once active, wait a moment then check switch
                        if (Date.now() - window.wifiPageTime > 500) {
                            var bandSteerSwitch = document.querySelector('[data-id="basic2-bandsteerEnable"]');
                            window.isBandSteerOn = bandSteerSwitch && bandSteerSwitch.classList.contains('is-checked');
                            window.checkedUnifiedStatus = true;
                        }
                        return;
                    }

                    // 2. Route based on switch status
                    if (window.checkedUnifiedStatus && window.isBandSteerOn) {
                        if (!window.injectWIFI) { 
                            console.log('CONFIGURING_WIFI_UNIFIED'); 
                            window.injectWIFI = true; 
                            setVal('[data-id="basic2-ssid"]', '${lastName}');
                            setVal('[data-id="basic2-wpapsk"]', '12345678RR');
                            window.wifiFilledTime = Date.now(); 
                        }
                        if (window.injectWIFI && !window.wifiSaveClicked && Date.now() - window.wifiFilledTime >= 2000) {
                            var saveBtn2 = document.querySelector('[data-id="basic2-btn-tips.save"]');
                            if (saveBtn2) { saveBtn2.click(); window.wifiSaveClicked = true; window.wifiSaveTime = Date.now(); }
                        }
                    } else if ((window.checkedUnifiedStatus && !window.isBandSteerOn) || (!unifiedLabel && splitLabel)) {
                        if (splitLabel && !splitLabel.classList.contains('is-active')) {
                            if (!window.clickedSplitTab) {
                                console.log('SWITCHING_TO_SPLIT_WIFI');
                                splitLabel.click();
                                window.clickedSplitTab = true;
                                window.wifiPageTime = Date.now();
                                return;
                            }
                        }
                        
                        if (!window.injectWIFI) { 
                            console.log('CONFIGURING_WIFI_SPLIT'); 
                            window.injectWIFI = true; 
                            setVal('[data-id="basic1-ssid_24g"]', '${lastName}_2.4G');
                            setVal('[data-id="basic1-password_24g"]', '12345678RR');
                            setVal('[data-id="basic1-ssid_5g"]', '${lastName}_5G');
                            setVal('[data-id="basic1-password_5g"]', '12345678RR');
                            window.wifiFilledTime = Date.now(); 
                        }
                        if (window.injectWIFI && !window.wifiSaveClicked && Date.now() - window.wifiFilledTime >= 2000) {
                            var saveBtn1 = document.querySelector('[data-id="basic1-btn-tips.save"]');
                            if (saveBtn1) { saveBtn1.click(); window.wifiSaveClicked = true; window.wifiSaveTime = Date.now(); }
                        }
                    }

                    if (window.wifiSaveClicked && !window.hasWIFI) {
                        var swalConfirm = document.querySelector('.swal2-confirm');
                        if (swalConfirm && swalConfirm.style.display !== 'none' && swalConfirm.offsetParent !== null) {
                            console.log('CONFIRMING_WIFI_POPUP');
                            swalConfirm.click();
                            window.hasWIFI = true;
                            setTimeout(function() { window.location.hash = '/dhcpv4'; }, 2000);
                        } else if (Date.now() - window.wifiSaveTime > 4000) {
                            window.hasWIFI = true;
                            setTimeout(function() { window.location.hash = '/dhcpv4'; }, 1000);
                        }
                    }
                    return;
                }
                if (window.location.hash.includes('dhcpv4') && !window.hasLAN) {
                    if (!window.lanPageTime) window.lanPageTime = Date.now();
                    if (Date.now() - window.lanPageTime < 2000) return; 

                    var saveL = document.querySelector('[data-id="dhcpv4-btn-tips.save"]');
                    var ipF = document.querySelector('[data-id="dhcpv4-IP"]');

                    if (ipF && !window.injectLAN) {
                        if (!window.logLan) { console.log('CHANGING_LAN_IP'); window.logLan = true; }
                        setVal('[data-id="dhcpv4-IP"]', '${lanIp}');
                        setVal('[data-id="dhcpv4-ipBegin"]', '${subnetBase}.10');
                        setVal('[data-id="dhcpv4-ipEnd"]', '${subnetBase}.240');
                        setVal('[data-id="dhcpv4-firstDNS"]', '${lanIp}');
                        setVal('[data-id="dhcpv4-secDNS"]', '8.8.8.8');
                        window.injectLAN = true;
                        window.lanFilledTime = Date.now();
                        return;
                    }

                    if (window.injectLAN && Date.now() - window.lanFilledTime >= 2000) {
                        if (window.lanSaveCount === undefined) window.lanSaveCount = 0;
                        if (window.lanSaveCount < 2) {
                            if (saveL) { saveL.click(); window.lanSaveCount++; }
                        } else {
                            window.hasLAN = true; clearInterval(interval);
                            console.log('SUCCESS');
                        }
                    }
                }
            } catch(e) { console.log('ERROR: ' + e.message); }
        }, 1500);
      })();
    `;
  };

  const handleSwapSubmit = async (e) => {
    e.preventDefault();
    if (!window.confirm(`Update hardware and PPPoE credentials for ${swapModal.client.first_name}?`)) return;
    try {
      await axios.put(`https://www.rps-mgmtools.online:16908/api/clients/update-pppoe/${swapModal.client.sub_id}`, swapFormData, { headers });
      
      setSwapSuccessData({
          client_id: swapModal.client.client_id,
          sub_id: swapModal.client.sub_id,
          first_name: swapModal.client.first_name,
          last_name: swapModal.client.last_name,
          router_lan_ip: swapFormData.router_lan_ip || '192.168.254.254',
          router_web_user: swapFormData.router_web_user,
          router_web_pass: swapFormData.router_web_pass,
          provision_pppoe_user: swapFormData.pppoe_username,
          provision_pppoe_pass: swapFormData.pppoe_password
      });

      setSwapModal({ isOpen: false, client: null });
      fetchDashboard();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to update credentials.');
    }
  };

  // --- ASSIGN PORT LOGIC ---
  const handleOpenAssignPort = async (client) => {
    setAssignModal({ isOpen: true, client });
    setAssignFormData({ nap_id: '', port_number: '' });
    setPortData([]);
    try {
      const res = await axios.get('https://www.rps-mgmtools.online:16908/api/network/naps', { headers });
      setNaps(res.data);
    } catch (err) { console.error('Failed to load NAPs'); }
  };

  useEffect(() => {
    if (!assignFormData.nap_id) { setPortData([]); return; }
    const fetchPorts = async () => {
      try {
        const res = await axios.get(`https://www.rps-mgmtools.online:16908/api/network/naps/${assignFormData.nap_id}/ports`, { headers });
        setPortData(res.data);
      } catch (err) { console.error('Failed to load ports'); }
    };
    fetchPorts();
  }, [assignFormData.nap_id]);

  const saveWebCredentials = async (subId) => {
    try {
      await axios.put(`https://www.rps-mgmtools.online:16908/api/clients/update-web-credentials/${subId}`, {
        router_web_user: webForm.user,
        router_web_pass: webForm.pass
      }, { headers });
      setEditingWeb(null);
      fetchDashboard();
    } catch (err) {
      alert('Failed to update web credentials');
    }
  };

  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    if (!assignFormData.nap_id || !assignFormData.port_number) return alert('Select both NAP and Port.');
    setAssigning(true);
    try {
      await axios.put(`https://www.rps-mgmtools.online:16908/api/clients/${assignModal.client.client_id}/assign-port`, { nap_id: assignFormData.nap_id, port_number: assignFormData.port_number }, { headers });
      alert('Port assigned successfully!');
      setAssignModal({ isOpen: false, client: null });
      fetchDashboard();
    } catch (err) { alert('Failed to assign port.'); } 
    finally { setAssigning(false); }
  };

  // --- PAYMENT HANDLERS ---
  const handleOpenPayment = async (client) => {
    setFetchingInvoicesId(client.client_id);
    try {
      const res = await axios.get(`https://www.rps-mgmtools.online:16908/api/clients/${client.client_id}/full-profile`, { headers });
      const unpaid = (res.data.invoices || []).filter(i => i.status === 'unpaid');
      
      if (unpaid.length === 0) {
        alert("No unpaid invoices found for this client.");
        return;
      }
      
      const items = unpaid.map(inv => ({
          invoice_id: inv.id,
          due_date: inv.due_date,
          amount_due: inv.amount_due
      }));
      
      const group = {
          client_id: client.client_id,
          first_name: client.first_name,
          last_name: client.last_name,
          items: items
      };
      
      const allIds = items.map(i => i.invoice_id);
      setSelectedInvoiceIds(new Set(allIds));
      setPaymentModal({ isOpen: true, data: group });
      setShouldRestore(true);
    } catch (err) {
      console.error(err);
      alert("Failed to fetch client's invoices.");
    } finally {
      setFetchingInvoicesId(null);
    }
  };

  const toggleInvoiceSelection = (id) => {
    const newSet = new Set(selectedInvoiceIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedInvoiceIds(newSet);

    if (paymentModal.data) {
      const isFullPayment = newSet.size === paymentModal.data.items.length;
      setShouldRestore(isFullPayment);
    }
  };

  const handleProcessPayment = async (e) => {
    e.preventDefault();
    if (selectedInvoiceIds.size === 0) return alert("Please select at least one month to pay.");

    const confirmMessage = `Processing payment for ${selectedInvoiceIds.size} invoice(s).\n\nConnection Status: ${shouldRestore ? "WILL BE RESTORED ✅" : "WILL REMAIN AS IS 🚫"}\n\nProceed?`;
    
    if (!window.confirm(confirmMessage)) return;

    try {
      await axios.post('https://www.rps-mgmtools.online:16908/api/billing/pay-bulk', {
        invoice_ids: Array.from(selectedInvoiceIds),
        payment_method: paymentForm.payment_method,
        reference_number: paymentForm.reference_number,
        should_restore: shouldRestore
      }, { headers });
      
      alert(`Successfully processed ${selectedInvoiceIds.size} payment(s)!`);
      setPaymentModal({ isOpen: false, data: null });
      fetchDashboard(); 
    } catch (err) {
      alert("Payment processing failed. Some items might not have been updated.");
      fetchDashboard();
    }
  };

  // --- SORT LOGIC ---
  const handleSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  // --- FILTER LOGIC ---
  const filteredClients = clients.filter(c => {
    // 1. Text Search
    const matchSearch = `${c.first_name} ${c.last_name} ${c.pppoe_username} ${c.nap_name}`.toLowerCase().includes(searchTerm.toLowerCase());
    if (!matchSearch) return false;

    // 2. Tab Filters
    if (activeFilter === 'TECH_ISSUE') {
      // Offline AND Active Status (Late clients can also have tech issues)
      return !c.is_online && c.sub_status?.toLowerCase() === 'active';
    }
    if (activeFilter === 'LATE') return isPastDue(c.oldest_unpaid_date) && c.sub_status !== 'Terminated';
    if (activeFilter === 'DUE_TODAY') return getDaysPending(c.oldest_unpaid_date) >= 0 && !isPastDue(c.oldest_unpaid_date) && c.sub_status?.toLowerCase() === 'active';
    if (activeFilter === 'TERMINATED') return c.sub_status === 'Terminated';
    
    return true; // 'ALL'
  });

  const sortedClients = [...filteredClients].sort((a, b) => {
    let aValue = a[sortConfig.key] ?? '';
    let bValue = b[sortConfig.key] ?? '';
    
    if (typeof aValue === 'string') aValue = aValue.toLowerCase();
    if (typeof bValue === 'string') bValue = bValue.toLowerCase();

    if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
    if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
    return 0;
  });

  // --- COUNTERS FOR TABS ---
  const counts = clients.reduce((acc, client) => {
    acc.all++;
    // Tech Issues
    if (!client.is_online && client.sub_status?.toLowerCase() === 'active') {
        acc.techIssues++;
    }
    // Late Bills
    if (isPastDue(client.oldest_unpaid_date) && client.sub_status !== 'Terminated') {
        acc.late++;
    }
    // Pending Dues
    const pendingDays = getDaysPending(client.oldest_unpaid_date);
    if (pendingDays >= 0 && !isPastDue(client.oldest_unpaid_date) && client.sub_status?.toLowerCase() === 'active') {
        acc.dueToday++;
    }
    // Terminated
    if (client.sub_status === 'Terminated') {
        acc.terminated++;
    }
    return acc;
  }, { all: 0, techIssues: 0, late: 0, dueToday: 0, terminated: 0 });

  return (
    <div className="max-w-400 mx-auto space-y-8 p-4">
      
      {/* TOP BAR: SEARCH & BILLING LINK */}
      <div className="flex flex-col md:flex-row justify-between items-center gap-4 bg-gray-800 p-6 rounded-2xl border border-gray-700 shadow-xl">
        <div className="flex-1 w-full relative">
          <input type="text" placeholder="Search name, PPPoE, or NAP box..." className="w-full md:w-120 p-4 pl-12 bg-gray-900 border border-gray-600 rounded-xl text-white text-lg outline-none focus:border-blue-500 shadow-inner" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
          <span className="absolute left-4 top-5 text-gray-500 text-lg">🔍</span>
        </div>
        <div className="flex gap-4 w-full md:w-auto">
          <button onClick={handleTraceAll} className="flex-1 md:flex-none px-6 py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-lg transition-all flex justify-center items-center gap-2 text-lg whitespace-nowrap">
            📡 Sync All Signals
          </button>
          <button onClick={() => navigate('/admin/billing')} className="flex-1 md:flex-none px-6 py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-[0_0_15px_rgba(79,70,229,0.4)] transition-all flex justify-center items-center gap-2 text-lg whitespace-nowrap">
            💸 Billing ➡️
          </button>
        </div>
      </div>

      {/* METRIC TABS */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div onClick={() => setActiveFilter('ALL')} className={`p-6 rounded-2xl border cursor-pointer transition-all ${activeFilter === 'ALL' ? 'bg-blue-600/20 border-blue-500' : 'bg-gray-800 border-gray-700 hover:border-gray-500'}`}>
          <div className="text-gray-400 text-sm font-bold uppercase mb-1">All Clients</div>
          <div className="text-4xl font-black text-white">{counts.all}</div>
        </div>
        <div onClick={() => setActiveFilter('TECH_ISSUE')} className={`p-6 rounded-2xl border cursor-pointer transition-all ${activeFilter === 'TECH_ISSUE' ? 'bg-orange-600/20 border-orange-500' : 'bg-gray-800 border-gray-700 hover:border-gray-500'}`}>
          <div className="text-orange-400 text-sm font-bold uppercase mb-1">⚠️ Offline Clients</div>
          <div className="text-4xl font-black text-white">{counts.techIssues}</div>
        </div>
        <div onClick={() => setActiveFilter('LATE')} className={`p-6 rounded-2xl border cursor-pointer transition-all ${activeFilter === 'LATE' ? 'bg-red-600/20 border-red-500' : 'bg-gray-800 border-gray-700 hover:border-gray-500'}`}>
          <div className="text-red-400 text-sm font-bold uppercase mb-1">🔴 Late Bills</div>
          <div className="text-4xl font-black text-white">{counts.late}</div>
        </div>
        <div onClick={() => setActiveFilter('DUE_TODAY')} className={`p-6 rounded-2xl border cursor-pointer transition-all ${activeFilter === 'DUE_TODAY' ? 'bg-yellow-600/20 border-yellow-500' : 'bg-gray-800 border-gray-700 hover:border-gray-500'}`}>
          <div className="text-yellow-400 text-sm font-bold uppercase mb-1">📅 Pending Dues</div>
          <div className="text-4xl font-black text-white">{counts.dueToday}</div>
        </div>
        <div onClick={() => setActiveFilter('TERMINATED')} className={`p-6 rounded-2xl border cursor-pointer transition-all ${activeFilter === 'TERMINATED' ? 'bg-gray-900 border-gray-500' : 'bg-gray-800 border-gray-700 hover:border-gray-500'}`}>
          <div className="text-gray-500 text-sm font-bold uppercase mb-1">🚫 Terminated</div>
          <div className="text-4xl font-black text-white">{counts.terminated}</div>
        </div>
      </div>

      {/* MASTER DATA TABLE */}
      <div className="bg-gray-800 border border-gray-700 rounded-2xl shadow-2xl overflow-hidden min-h-100">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-base text-gray-300">
            <thead className="bg-gray-900/80 text-gray-400 uppercase text-sm tracking-wider border-b border-gray-700">
              <tr>
                <th className="p-6 font-bold cursor-pointer hover:text-white select-none" onClick={() => handleSort('first_name')}>
                  Client & PPPoE {sortConfig.key === 'first_name' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : '↕'}
                </th>
                <th className="p-6 font-bold cursor-pointer hover:text-white select-none" onClick={() => handleSort('web_username')}>
                  Router Web UI {sortConfig.key === 'web_username' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : '↕'}
                </th>
                <th className="p-6 font-bold cursor-pointer hover:text-white select-none" onClick={() => handleSort('due_day')}>
                  Plan & Billing {sortConfig.key === 'due_day' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : '↕'}
                </th>
                <th className="p-6 font-bold cursor-pointer hover:text-white select-none" onClick={() => handleSort('is_online')}>
                  Live Status {sortConfig.key === 'is_online' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : '↕'}
                </th>
                <th className="p-6 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700/50">
              {loading && clients.length === 0 ? (
                <tr><td colSpan="5" className="p-10 text-center text-gray-500 font-medium animate-pulse">
                  {!routerStatus
                    ? <span className="text-red-400">⚠️ Router connection failed. Displaying cached data.</span>
                    : 'Scanning Network...'}
                </td></tr>
              ) : filteredClients.length === 0 ? (
                <tr><td colSpan="5" className="p-10 text-center text-gray-500 border-2 border-dashed border-gray-700 rounded-xl m-4">No clients match this filter.</td></tr>
              ) : (
                sortedClients.map(client => (
                  <tr key={client.client_id} className="hover:bg-gray-750 transition-colors bg-gray-800">
                    
                    {/* CLIENT INFO */}
                    <td className="p-6">
                      <Link 
                        to={`/admin/client/${client.client_id}`} 
                        className="font-bold text-blue-400 hover:text-blue-300 hover:underline transition-all text-lg block mb-2"
                      >
                        {client.first_name} {client.last_name}
                      </Link>
                      <div className="bg-gray-900/50 p-2 rounded border border-gray-700/50 inline-block min-w-[140px]">
                        <div className="flex justify-between gap-3 text-xs font-mono text-gray-500 mb-1">
                          <span>PPPoE:</span> <span className="text-gray-300 select-all">{client.pppoe_username}</span>
                        </div>
                        <div className="flex justify-between gap-3 text-xs font-mono text-gray-500">
                          <span>Pass:</span> <span className="text-yellow-500/80 select-all">{client.pppoe_password}</span>
                        </div>
                      </div>
                    </td>

                    {/* CREDENTIALS */}
                    <td className="p-6 relative group">
                      {/* NEW: MikroTik Profile Display */}
                      <div className="mb-3">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-500 font-bold uppercase">MikroTik Profile:</span>
                          {!routerStatus ? (
                            <span className="text-gray-500 text-sm font-bold">Unknown (Router Offline)</span>
                          ) : client.mikrotik_secret_exists ? (
                            <span className="text-blue-400 font-mono text-sm">{client.mikrotik_profile_actual || 'Default'}</span>
                          ) : (
                            <span className="text-red-400 text-sm font-bold flex items-center gap-1">
                              <span className="text-lg" title="No secret found in MikroTik">⚠️</span> Missing Secret
                            </span>
                          )}
                        </div>
                      </div>

                      {editingWeb === client.sub_id ? (
                        <div className="space-y-2">
                          <input type="text" value={webForm.user} onChange={e => setWebForm({...webForm, user: e.target.value})} className="w-full text-xs p-1.5 bg-gray-900 border border-gray-600 rounded text-white outline-none focus:border-blue-500" placeholder="Web User" />
                          <input type="text" value={webForm.pass} onChange={e => setWebForm({...webForm, pass: e.target.value})} className="w-full text-xs p-1.5 bg-gray-900 border border-gray-600 rounded text-white outline-none focus:border-blue-500" placeholder="Web Pass" />
                          <div className="flex gap-2">
                             <button onClick={() => saveWebCredentials(client.sub_id)} className="flex-1 bg-emerald-600 hover:bg-emerald-700 py-1 rounded text-xs text-white font-bold transition-colors">Save</button>
                             <button onClick={() => setEditingWeb(null)} className="flex-1 bg-gray-600 hover:bg-gray-500 py-1 rounded text-xs text-white font-bold transition-colors">Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <div className="bg-gray-900/50 p-2 rounded border border-gray-700/50 relative">
                          <div className="flex justify-between gap-2 mb-2 text-xs font-mono text-gray-500">
                             <span>User:</span> <span className="text-blue-300 select-all">{client.web_username || 'N/A'}</span>
                          </div>
                          <div className="flex justify-between gap-2 text-xs font-mono text-gray-500">
                             <span>Pass:</span> <span className="text-blue-300 select-all">{client.web_password || 'N/A'}</span>
                          </div>
                          <button 
                            onClick={() => { setEditingWeb(client.sub_id); setWebForm({ user: client.web_username || '', pass: client.web_password || '' }); }} 
                            className="absolute -top-3 -right-3 opacity-0 group-hover:opacity-100 bg-gray-700 hover:bg-blue-600 w-6 h-6 rounded-full flex items-center justify-center text-xs text-white transition-all shadow-lg"
                            title="Edit Web Credentials"
                          >
                            ✏️
                          </button>
                        </div>
                      )}
                    </td>

                    {/* PLAN & BILLING */}
                    <td className="p-6">
                      <div className="font-bold text-emerald-400 bg-emerald-900/10 inline-block px-3 py-1 rounded border border-emerald-500/20 mb-1">{client.plan_name}</div>
                      <div className="text-xs uppercase font-bold mt-1">
                        {(() => {
                          if (isPastDue(client.oldest_unpaid_date)) {
                            return activeFilter === 'LATE' ? (
                              <span className="text-red-400 font-mono text-sm border-b border-red-500/50 pb-0.5">⚠️ {getLateDuration(client.oldest_unpaid_date)}</span>
                            ) : (
                              <span className="text-red-400">🔴 LATE PAYMENT</span>
                            );
                          }
                          const pendingDays = getDaysPending(client.oldest_unpaid_date);
                          if (pendingDays === 0) return <span className="text-emerald-400">🟢 DUE TODAY</span>;
                          if (pendingDays === 1) return <span className="text-yellow-400">🟡 DUE YESTERDAY</span>;
                          if (pendingDays > 1) return <span className="text-yellow-400">🟡 DUE {pendingDays} DAYS AGO</span>;
                          
                          return <span className="text-gray-400">Due: Day {client.due_day}</span>;
                        })()}
                      </div>
                      <div className="text-xs text-gray-500 mt-1 font-mono">
                        {client.last_payment_date ? `Last Paid: ${new Date(client.last_payment_date).toLocaleDateString()}` : 'No history'}
                      </div>
                    </td>

                   {/* LIVE STATUS */}
                    <td className="p-6">
                      <div className="flex flex-col gap-2 items-start">
                        {client.sub_status === 'Terminated' ? (
                           <span className="text-gray-400 bg-gray-900 px-4 py-1.5 rounded-full text-sm font-bold border border-gray-700">🚫 TERMINATED</span>
                        ) : client.is_online ? (                          
                          <div className="flex flex-col gap-1 items-start">
                            <div className="flex items-center gap-2">
                              <span className="text-emerald-400 bg-emerald-900/30 px-4 py-1.5 rounded-full text-sm font-bold flex items-center gap-2 border border-emerald-500/30 font-mono">
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span> 
                                {client.ip_address ? (
                                  <button onClick={() => setAutoLoginClient(client)} className="hover:underline hover:text-white transition-colors" title="Open Auto-Login Browser">
                                    {client.ip_address}
                                  </button>
                                ) : (
                                  'ONLINE'
                                )}
                              </span>
                              {client.ip_address && (
                                <button onClick={() => handleQueueTrace(client)} disabled={signalData[client.client_id]?.loading} className="p-1.5 bg-gray-800 hover:bg-gray-700 border border-gray-600 rounded text-sm disabled:opacity-50 transition-colors" title="Trace Optical Signal">
                                  {signalData[client.client_id]?.loading ? '⏳' : '📡'}
                                </button>
                              )}
                            </div>
                            {signalData[client.client_id]?.rx && (
                              <div className={`text-xs font-bold font-mono ml-4 ${signalData[client.client_id].rx === 'ERR' ? 'text-red-400' : 'text-emerald-400'}`}>
                                ↳ {signalData[client.client_id].rx === 'ERR' ? 'Failed' : `${signalData[client.client_id].rx} dBm`}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-orange-400 bg-orange-900/30 px-4 py-1.5 rounded-full text-sm font-bold flex items-center gap-2 border border-orange-500/30">
                            <span className="w-2 h-2 rounded-full bg-orange-500"></span> OFFLINE
                          </span>
                        )}
                        <span className="text-xs text-gray-500">{client.nap_name || 'No NAP'} • P{client.port_number}</span>
                      </div>
                    </td>

                    {/* ACTIONS */}
                                        {/* CONTEXTUAL ACTIONS */}
                    <td className="p-6 text-right space-x-2">

                      {/* ALL: Change NAP / Assign Port & Replace Router */}
                      {activeFilter === 'ALL' && client.sub_status !== 'Terminated' && (
                        <>
                          <button 
                            onClick={() => handleOpenAssignPort(client)}
                            className="px-4 py-2 bg-blue-900/20 text-blue-400 border border-blue-500/50 rounded-lg text-sm font-bold hover:bg-blue-600 hover:text-white transition-colors"
                          >
                            📍 Change NAP
                          </button>
                          <button 
                            onClick={() => handleOpenSwap(client)}
                            className="px-4 py-2 bg-orange-900/20 text-orange-400 border border-orange-500/50 rounded-lg text-sm font-bold hover:bg-orange-600 hover:text-white transition-colors ml-2"
                          >
                            🔄 Replace Router
                          </button>
                        </>
                      )}

                      {/* TECH_ISSUE: Replace Router */}
                      {activeFilter === 'TECH_ISSUE' && client.sub_status !== 'Terminated' && (
                        <button 
                          onClick={() => handleOpenSwap(client)}
                          className="px-4 py-2 bg-orange-900/20 text-orange-400 border border-orange-500/50 rounded-lg text-sm font-bold hover:bg-orange-600 hover:text-white transition-colors"
                        >
                          🔄 Replace Router
                        </button>
                      )}

                      {/* LATE: Pay and Cut Line */}
                      {activeFilter === 'LATE' && client.sub_status === 'active' && (
                        <>
                          <button 
                            onClick={() => handleOpenPayment(client)}
                            disabled={fetchingInvoicesId === client.client_id}
                            className="px-4 py-2 bg-emerald-900/20 text-emerald-400 border border-emerald-500/50 rounded-lg text-sm font-bold hover:bg-emerald-600 hover:text-white transition-colors disabled:opacity-50"
                          >
                            {fetchingInvoicesId === client.client_id ? '⏳...' : '💸 Pay Bill'}
                          </button>
                          <button 
                            onClick={() => handleTerminate(client.sub_id, client.pppoe_username)}
                            className="px-4 py-2 bg-red-900/20 text-red-400 border border-red-500/50 rounded-lg text-sm font-bold hover:bg-red-600 hover:text-white transition-colors ml-2"
                          >
                            ✂️ Cut Line
                          </button>
                        </>
                      )}

                      {/* DUE_TODAY: Pay */}
                      {activeFilter === 'DUE_TODAY' && client.sub_status === 'active' && (
                        <button 
                          onClick={() => handleOpenPayment(client)}
                          disabled={fetchingInvoicesId === client.client_id}
                          className="px-4 py-2 bg-emerald-900/20 text-emerald-400 border border-emerald-500/50 rounded-lg text-sm font-bold hover:bg-emerald-600 hover:text-white transition-colors disabled:opacity-50"
                        >
                          {fetchingInvoicesId === client.client_id ? '⏳...' : '💸 Pay Bill'}
                        </button>
                      )}

                      {/* TERMINATED: Restore & Archive */}
                      {client.sub_status === 'Terminated' && (
                        <>
                        <button 
                          onClick={() => handleForceRestore(client.sub_id, client.pppoe_username)}
                          className="px-4 py-2 bg-emerald-900/20 text-emerald-400 border border-emerald-500/50 rounded-lg text-sm font-bold hover:bg-emerald-600 hover:text-white transition-colors"
                        >
                          🔌 Force Restore
                        </button>
                        <button 
                          onClick={() => handleArchive(client.sub_id)}
                          className="px-4 py-2 bg-gray-700/50 text-gray-400 border border-gray-600 rounded-lg text-sm font-bold hover:bg-gray-600 hover:text-white transition-colors ml-2"
                        >
                          📦 Archive & Free Port
                        </button>
                        </>
                      )}

                    </td>

                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ACTIVE GHOST HUNTER SECTION */}
<div className="mb-6">
  <button 
    onClick={fetchActiveGhosts}
    disabled={isScanning}
    className="bg-orange-900/40 border border-orange-500 text-orange-400 hover:bg-orange-600 hover:text-white px-4 py-2 rounded-lg font-bold flex items-center gap-2 transition-all shadow-lg disabled:opacity-50"
  >
    <span>👀</span> {isScanning ? 'Scanning Network...' : 'Scan for Active Ghost Users'}
  </button>

  {showGhosts && (
    <div className="mt-4 bg-gray-900 border border-orange-500/50 rounded-xl p-4 shadow-2xl animate-fadeIn">
      <div className="flex justify-between items-center mb-4 border-b border-gray-700 pb-2">
        <h3 className="text-lg font-black text-orange-400">Live Unregistered Connections ({activeGhosts.length})</h3>
        <button onClick={() => setShowGhosts(false)} className="text-gray-500 hover:text-white font-bold">Close X</button>
      </div>
      
      {activeGhosts.length === 0 ? (
        <p className="text-emerald-400 font-bold p-4 text-center">All clear! No unknown active sessions detected.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-300">
            <thead className="bg-gray-800 text-gray-400 uppercase text-xs">
              <tr>
                <th className="p-3 rounded-tl-lg">PPPoE Username</th>
                <th className="p-3">Assigned IP</th>
                <th className="p-3">MAC Address</th>
                <th className="p-3">Session Uptime</th>
                <th className="p-3 rounded-tr-lg">Action</th>
              </tr>
            </thead>
            <tbody>
              {activeGhosts.map(ghost => (
                <tr key={ghost.name} className="border-b border-gray-800 hover:bg-gray-800">
                  <td className="p-3 font-mono font-bold text-orange-300">{ghost.name}</td>
                  <td className="p-3 font-mono text-xs">
                    <a href={`http://${ghost.address}`} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 hover:underline transition-colors" title="Open Router Web Interface">
                      {ghost.address}
                    </a>
                  </td>
                  <td className="p-3 font-mono text-xs text-gray-500">{ghost.caller_id}</td>
                  <td className="p-3">{ghost.uptime}</td>
                  <td className="p-3">
                    <button 
                      onClick={() => handleKillGhost(ghost.name)}
                      className="bg-red-600 hover:bg-red-700 text-white px-3 py-1 rounded font-bold text-xs shadow transition-colors"
                    >
                      Nuke Secret
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )}
</div>

      {/* Replace Router MODAL */}
      {swapModal.isOpen && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-1000 p-4 backdrop-blur-sm">
          <div className="bg-gray-800 p-8 rounded-3xl border border-gray-700 max-w-lg w-full shadow-2xl">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold text-white">🔄 Replace Router</h2>
              <div className="flex gap-2">
                 <button type="button" onClick={handleScanSecrets} disabled={isScanningSecrets} className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1 rounded shadow transition-colors disabled:opacity-50">
                   {isScanningSecrets ? 'Scanning...' : '📡 Scan Available Secrets'}
                 </button>
                 <button type="button" onClick={handleGenerateSwapPPPoE} className="text-xs bg-blue-600 hover:bg-blue-500 text-white px-3 py-1 rounded shadow transition-colors">🎲 Auto-Gen PPPoE</button>
              </div>
            </div>
            <p className="text-gray-400 text-sm mb-6">
              Updating hardware details for <strong className="text-white">{swapModal.client.first_name} {swapModal.client.last_name}</strong>.
            </p>
            
            <form onSubmit={handleSwapSubmit} className="space-y-4">
              {availableSecrets.length > 0 && (
                <div className="mb-4 bg-emerald-900/20 p-3 rounded-xl border border-emerald-500/30">
                  <label className="block text-xs text-emerald-400 uppercase font-bold mb-1">Pick from Ghost Clients</label>
                  <select 
                    className="w-full p-2 bg-gray-900 border border-emerald-600/50 rounded text-white text-sm outline-none focus:border-emerald-500"
                    value={selectedSecretIndex}
                    onChange={(e) => {
                      const idx = e.target.value;
                      setSelectedSecretIndex(idx);
                      if (idx === '-1') {
                        setSwapFormData(prev => ({ ...prev, pppoe_username: '', pppoe_password: '' }));
                      } else {
                        const secret = availableSecrets[idx];
                        setSwapFormData(prev => ({ ...prev, pppoe_username: secret.pppoe_username, pppoe_password: secret.password }));
                      }
                    }}
                  >
                    <option value="-1">-- Custom / Manual Entry --</option>
                    {availableSecrets.map((sec, idx) => (
                      <option key={idx} value={idx}>{sec.pppoe_username} (Profile: {sec.profile})</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 uppercase mb-1">New PPPoE User</label>
                  <input type="text" disabled={selectedSecretIndex !== '-1'} className={`w-full p-3 bg-gray-900 border border-gray-600 rounded text-white text-sm outline-none focus:border-orange-500 ${selectedSecretIndex !== '-1' ? 'opacity-50 cursor-not-allowed' : ''}`} value={swapFormData.pppoe_username} onChange={e => setSwapFormData({...swapFormData, pppoe_username: e.target.value})} required />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 uppercase mb-1">New PPPoE Pass</label>
                  <input type="text" disabled={selectedSecretIndex !== '-1'} className={`w-full p-3 bg-gray-900 border border-gray-600 rounded text-white text-sm outline-none focus:border-orange-500 ${selectedSecretIndex !== '-1' ? 'opacity-50 cursor-not-allowed' : ''}`} value={swapFormData.pppoe_password} onChange={e => setSwapFormData({...swapFormData, pppoe_password: e.target.value})} required />
                </div>
              </div>

              <div>
                <label className="block text-xs text-gray-400 uppercase mb-1">Hardware Model</label>
                <input type="text" list="router-models" placeholder="e.g. Huawei EG8145V5" className="w-full p-3 bg-gray-900 border border-gray-600 rounded text-white text-sm outline-none focus:border-orange-500" value={swapFormData.router_model} onChange={e => {
                    const val = e.target.value;
                    const updates = { router_model: val };
                    if (val === 'Globe WiFi 6') { updates.router_web_user = 'tech'; updates.router_web_pass = 'tech@'; }
                    else if (val === 'Huawei EG8145V5') { updates.router_web_user = 'telecomadmin'; updates.router_web_pass = 'admintelecom'; }
                    else if (val === 'ZTE F670L') { updates.router_web_user = 'admin'; updates.router_web_pass = 'admin'; }
                    else if (val === 'ZTE F660') { updates.router_web_user = 'admin'; updates.router_web_pass = 'RRsantos08'; }
                    setSwapFormData(prev => ({ ...prev, ...updates }));
                }} />
                <datalist id="router-models">
                    <option value="Globe WiFi 6" />
                    <option value="Huawei EG8145V5" />
                    <option value="ZTE F670L" />
                    <option value="ZTE F660" />
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-xs text-gray-400 uppercase mb-1">MAC Address (Opt)</label><input type="text" className="w-full p-3 bg-gray-900 border border-gray-600 rounded text-white text-sm outline-none focus:border-orange-500" value={swapFormData.modem_mac_address} onChange={e => setSwapFormData({...swapFormData, modem_mac_address: e.target.value})} /></div>
                <div><label className="block text-xs text-gray-400 uppercase mb-1">Serial Num (Opt)</label><input type="text" className="w-full p-3 bg-gray-900 border border-gray-600 rounded text-white text-sm outline-none focus:border-orange-500" value={swapFormData.modem_serial} onChange={e => setSwapFormData({...swapFormData, modem_serial: e.target.value})} /></div>
                <div><label className="block text-xs text-gray-400 uppercase mb-1">Web UI User</label><input type="text" className="w-full p-3 bg-gray-900 border border-gray-600 rounded text-white text-sm outline-none focus:border-orange-500" value={swapFormData.router_web_user} onChange={e => setSwapFormData({...swapFormData, router_web_user: e.target.value})} /></div>
                <div><label className="block text-xs text-gray-400 uppercase mb-1">Web UI Pass</label><input type="text" className="w-full p-3 bg-gray-900 border border-gray-600 rounded text-white text-sm outline-none focus:border-orange-500" value={swapFormData.router_web_pass} onChange={e => setSwapFormData({...swapFormData, router_web_pass: e.target.value})} /></div>
                <div className="col-span-2"><label className="block text-xs text-emerald-400 uppercase mb-1 font-bold">LAN Gateway IP</label><input type="text" className="w-full p-3 bg-gray-900 border border-emerald-500/50 rounded text-white text-sm font-mono outline-none focus:border-emerald-500" value={swapFormData.router_lan_ip} onChange={e => setSwapFormData({...swapFormData, router_lan_ip: e.target.value})} /></div>
              </div>

              <div className="flex gap-4 pt-6">
                <button type="button" onClick={() => setSwapModal({ isOpen: false, client: null })} className="flex-1 py-3 text-gray-400 font-bold hover:text-white border border-gray-600 rounded-xl transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={!swapFormData.pppoe_username || !swapFormData.pppoe_password} className="flex-1 py-3 bg-orange-600 text-white font-bold rounded-xl hover:bg-orange-700 shadow-lg transition-colors disabled:opacity-50">
                  Update Hardware
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ASSIGN PORT MODAL */}
      {assignModal.isOpen && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[1000] p-4 backdrop-blur-sm">
          <div className="bg-gray-800 p-8 rounded-3xl border border-gray-700 max-w-4xl w-full shadow-2xl flex flex-col max-h-[90vh]">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold text-white">📍 Assign NAP Box & Port</h2>
              <button onClick={() => setAssignModal({isOpen: false, client: null})} className="text-gray-400 hover:text-white font-bold text-xl">✕</button>
            </div>
            <p className="text-gray-400 text-sm mb-4">
              Assigning physical connection for <strong className="text-white">{assignModal.client.first_name} {assignModal.client.last_name}</strong>.
            </p>

            <div className="overflow-y-auto flex-1 pr-2 space-y-6">
              {/* MAP PICKER */}
              <div className="h-[350px] w-full bg-gray-900 rounded-xl overflow-hidden border border-gray-700 shadow-inner z-0 relative">
                <MapContainer center={defaultCenter} zoom={15} style={{ height: '100%', width: '100%' }}>
                  <TileLayer attribution='&copy; Google Maps' url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}" />
                  {naps.map(nap => {
                    if (nap.parent_id) {
                      const parent = naps.find(n => n.id === nap.parent_id);
                      if (parent && parent.latitude && parent.longitude && nap.latitude && nap.longitude) {
                        return (
                          <Polyline 
                            key={`line-${nap.id}`}
                            positions={[ [parent.latitude, parent.longitude], [nap.latitude, nap.longitude] ]}
                            pathOptions={{ color: nap.node_type === 'NAP' ? '#3b82f6' : '#a855f7', weight: 2, dashArray: '10, 10', opacity: 0.5 }}
                          />
                        );
                      }
                    }
                    return null;
                  })}
                  {naps.filter(n => n.latitude && n.longitude).map(nap => (
                    <Marker key={nap.id} position={[parseFloat(nap.latitude), parseFloat(nap.longitude)]} icon={getIcon(nap.node_type)}
                      eventHandlers={{ click: () => { setAssignFormData({ nap_id: String(nap.id), port_number: '' }); } }}
                    >
                      <Popup>
                        <div className="text-gray-900 font-bold text-sm">{nap.name}</div>
                        <div className="text-xs text-gray-600">{nap.node_type} • {nap.total_ports} Ports</div>
                      </Popup>
                    </Marker>
                  ))}
                </MapContainer>
                <div className="absolute bottom-2 left-2 right-2 bg-black/60 p-2 rounded text-[10px] text-gray-300 text-center z-[500] pointer-events-none">
                  Click a pin on the map to auto-select the NAP Box
                </div>
              </div>

              <div>
                <label className="block text-sm text-gray-400 uppercase mb-1">Select NAP Box</label>
                <select className="w-full p-4 bg-gray-900 border border-gray-700 rounded text-white text-base outline-none focus:border-blue-500" value={assignFormData.nap_id} onChange={e => setAssignFormData({ nap_id: e.target.value, port_number: '' })}>
                  <option value="">-- Choose Infrastructure --</option>
                  {naps.sort((a,b) => a.name.localeCompare(b.name)).map(nap => (
                    <option key={nap.id} value={nap.id}>{nap.node_type}: {nap.name} ({nap.total_ports} Ports)</option>
                  ))}
                </select>
              </div>

              {/* PORT GRID */}
              {assignFormData.nap_id && (() => {
                  const selectedNap = naps.find(n => n.id === parseInt(assignFormData.nap_id));
                  if (!selectedNap) return null;
                  const usedPorts = {};
                  portData.forEach(client => { usedPorts[client.port_number] = client; });
                  const infraPorts = {};
                  naps.forEach(n => { if (n.parent_id === selectedNap.id) infraPorts[n.parent_port] = n; });

                  return (
                    <div>
                      <label className="block text-sm text-gray-400 uppercase mb-2">Select Physical Port</label>
                      <div className="grid grid-cols-4 sm:grid-cols-8 gap-3">
                        {Array.from({ length: selectedNap.total_ports }, (_, i) => {
                          const portNum = i + 1;
                          const isUsed = !!usedPorts[portNum];
                          const isInfra = !!infraPorts[portNum];
                          const isSelected = parseInt(assignFormData.port_number) === portNum;
                          return (
                            <div key={portNum} onClick={() => { if (!isUsed && !isInfra) { setAssignFormData(prev => ({ ...prev, port_number: String(portNum) })); } }}
                              className={`p-3 border-2 rounded-xl text-center transition-all ${ isInfra ? 'border-indigo-500 bg-indigo-900/40 cursor-not-allowed opacity-80 shadow-[0_0_10px_rgba(99,102,241,0.4)]' : isUsed ? 'border-red-500/30 bg-red-900/10 cursor-not-allowed opacity-50' : isSelected ? 'border-blue-500 bg-blue-600/20 cursor-pointer scale-105 shadow-[0_0_10px_rgba(59,130,246,0.5)]' : 'border-emerald-500/30 bg-emerald-900/10 cursor-pointer hover:bg-emerald-800/30' }`}
                            >
                              <p className={`text-[10px] font-black mb-1 ${isInfra ? 'text-indigo-400' : isUsed ? 'text-red-400' : 'text-emerald-400'}`}>P{portNum}</p>
                              <p className="text-[10px] text-white font-medium truncate">{isInfra ? 'INFRA' : isUsed ? 'CLIENT' : isSelected ? 'SELECTED' : 'FREE'}</p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
              })()}
            </div>

            <div className="flex gap-4 pt-6 mt-4 border-t border-gray-700">
              <button type="button" onClick={() => setAssignModal({ isOpen: false, client: null })} className="flex-1 py-3 text-gray-400 font-bold hover:text-white border border-gray-600 rounded-xl transition-colors">Cancel</button>
              <button onClick={handleAssignSubmit} disabled={!assignFormData.nap_id || !assignFormData.port_number || assigning} className="flex-1 py-3 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 shadow-lg transition-colors disabled:opacity-50">{assigning ? 'Saving...' : '💾 Save Assignment'}</button>
            </div>
          </div>
        </div>
      )}

      {/* SWAP SUCCESS MODAL (Hardware Replaced -> Trigger Provisioning) */}
      {swapSuccessData && !automation.isOpen && (
        <div className="fixed inset-0 z-[2000] bg-black/90 flex items-center justify-center p-4 backdrop-blur-sm animate-fadeIn">
          <div className="bg-gray-800 p-8 rounded-3xl border border-gray-700 max-w-lg w-full shadow-2xl text-center relative">
            <button onClick={() => setSwapSuccessData(null)} className="absolute top-4 right-4 text-gray-400 hover:text-white font-bold text-xl">✕</button>
            
            <div className="text-6xl mb-4">✅</div>
            <h2 className="text-3xl font-black text-white mb-2">Hardware Replaced!</h2>
            <p className="text-gray-400 mb-6">Database has been updated with the new credentials.</p>

            <div className="bg-gray-900 p-4 rounded-xl border border-gray-700 mb-6 text-left">
              <div className="text-xs text-gray-500 uppercase font-bold mb-2">New PPPoE Credentials</div>
              <div className="font-mono text-emerald-400 text-lg select-all">{swapSuccessData.provision_pppoe_user}</div>
              <div className="font-mono text-emerald-600 select-all">{swapSuccessData.provision_pppoe_pass}</div>
            </div>

            {/* Only show automation if credentials match the tech@XXXXX format */}
            {swapSuccessData.router_web_user === 'tech' && /^tech@[0-9A-Fa-f]+$/i.test(swapSuccessData.router_web_pass) ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-[10px] text-gray-500 uppercase font-bold mb-1 tracking-widest">Target Gateway for Provisioning</label>
                  <input 
                    type="text" 
                    className="w-full p-3 bg-gray-900 border border-gray-700 rounded-xl text-white text-center font-mono focus:border-emerald-500 outline-none transition-colors"
                    value={automation.gatewayInput}
                    onChange={e => setAutomation(prev => ({...prev, gatewayInput: e.target.value}))}
                  />
                </div>
                <button 
                  onClick={handleStartAutomation}
                  className="w-full bg-emerald-600 hover:bg-emerald-500 text-white px-6 py-4 rounded-xl font-black text-lg shadow-xl flex items-center justify-center gap-3 transition-all transform hover:scale-105"
                >
                  ⚡ Run Auto-Injection
                </button>
              </div>
            ) : (
              <p className="text-gray-500 text-sm italic border border-gray-700 p-3 rounded-lg">
                Manual configuration required.
                <br />(Only Globe WiFi 6 'tech' accounts support auto-injection)
              </p>
            )}
          </div>
        </div>
      )}

      {/* AUTOMATION MODAL / TERMINAL OVERLAY */}
      {automation.isOpen && (
        <div className="fixed inset-0 bg-black/95 z-[3000] flex flex-col p-6 overflow-hidden animate-fadeIn">
          <div className="flex justify-between items-center mb-6">
            <div>
              <h2 className="text-3xl font-black text-white">⚡ Virtual Technician Bridge</h2>
              <p className="text-gray-400">Gateway: {automation.selectedGateway || 'PENDING SELECTION'}</p>
            </div>
            <button onClick={() => { automationWebviewRef.current = null; setAutomation(prev => ({...prev, isOpen: false, status: 'Idle', logs: []})); setSwapSuccessData(null); }} className="bg-red-600 hover:bg-red-700 text-white px-6 py-2 rounded-xl font-bold">CLOSE</button>
          </div>

          {automation.status === 'Running' && (
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-6 overflow-hidden">
              <div className="lg:col-span-1 bg-black rounded-2xl border border-gray-700 p-4 flex flex-col font-mono text-xs overflow-hidden shadow-inner">
                <div className="flex-1 overflow-y-auto space-y-1">
                  {automation.logs.map((log, i) => (
                    <p key={i} className={log.includes('✅') || log.includes('SUCCESS') ? 'text-emerald-400' : log.includes('❌') ? 'text-red-400' : 'text-blue-400'}>{log}</p>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-2 bg-gray-900 rounded-2xl border border-gray-700 overflow-hidden relative shadow-2xl">
                <webview 
                  key={automation.selectedGateway}
                  ref={el => {
                    if (!el) return;
                    automationWebviewRef.current = el;
                    if (el._hasAutoLoginListener) return;
                    el._hasAutoLoginListener = true;

                    el.addEventListener('console-message', (e) => {
                      const msg = e.message;
                      const lName = swapSuccessData.last_name ? swapSuccessData.last_name.trim().replace(/\s+/g, '') : 'User';
                      if (msg === 'SUCCESS') {
                        addAutoLog('✅ Provisioning Success! Modem is rebooting.');
                        setAutomation(prev => ({ ...prev, status: 'Success' }));

                        axios.put(`https://www.rps-mgmtools.online:16908/api/clients/update-lan-ip/${swapSuccessData.sub_id}`, {
                            router_lan_ip: swapSuccessData.router_lan_ip || '192.168.254.254'
                        }, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } })
                        .catch(console.error);

                      } else if (msg === 'LOGGING_IN') addAutoLog('🤖 Attempting Tech Account Login...');
                      else if (msg === 'INJECTING_PPPOE') addAutoLog('🤖 Writing WAN/VLAN settings...');
                      else if (msg === 'ENABLING_REMOTE_ACCESS') addAutoLog('🤖 Enabling Remote Management...');
                      else if (msg === 'SWITCHING_TO_UNIFIED_WIFI') addAutoLog('🤖 Switching to Unified Wi-Fi tab...');
                      else if (msg === 'SWITCHING_TO_SPLIT_WIFI') addAutoLog('🤖 Switching to Split Wi-Fi tab...');
                      else if (msg === 'CONFIRMING_WIFI_POPUP') addAutoLog('🤖 Confirming Wi-Fi Settings Prompt...');
                      else if (msg === 'CONFIGURING_WIFI_UNIFIED') addAutoLog(`🤖 Configuring Unified Wi-Fi (${lName})...`);
                      else if (msg === 'CONFIGURING_WIFI_SPLIT') addAutoLog('🤖 Configuring Split Wi-Fi (2.4G & 5G)...');
                      else if (msg === 'CHANGING_LAN_IP') addAutoLog(`🤖 Securing new LAN Gateway: ${swapSuccessData.router_lan_ip}...`);
                      else if (msg.startsWith('ROUTER_TOAST:')) addAutoLog(`⚠️ Modem: ${msg.replace('ROUTER_TOAST: ', '')}`);
                    });
                    el.addEventListener('did-finish-load', () => {
                      addAutoLog('🌐 Router Page Loaded. Running Injector...');
                      el.executeJavaScript(getInjectionScript());
                    });
                  }}
                  src={`http://${automation.selectedGateway}`}
                  className="w-full h-full bg-white"
                  allowpopups="true"
                  webpreferences="contextIsolation=no, nodeIntegration=no"
                />
              </div>
            </div>
          )}

          {automation.status === 'Success' && (
            <div className="flex-1 flex flex-col items-center justify-center space-y-6">
              <div className="text-8xl animate-bounce">🎉</div>
              <h3 className="text-4xl text-white font-black">Provisioning Success!</h3>
              <p className="text-gray-400 text-center max-w-lg">The modem has been fully configured. Access it later at <span className="text-blue-400 font-mono">{swapSuccessData.router_lan_ip}</span>.</p>
              <button onClick={() => { setAutomation(prev => ({...prev, isOpen: false, status: 'Idle'})); setSwapSuccessData(null); fetchDashboard(); }} className="bg-emerald-600 hover:bg-emerald-500 text-white px-12 py-4 rounded-2xl font-black text-xl shadow-lg transition-transform hover:scale-105">Finish Hardware Swap</button>
            </div>
          )}
        </div>
      )}

      {/* IN-APP BROWSER: AUTO LOGIN MODAL */}
      {autoLoginClient && (
        <div className="fixed inset-0 z-[2000] bg-black/95 flex flex-col p-6 animate-fadeIn">
          <div className="flex justify-between items-center mb-4">
            <div>
              <h2 className="text-2xl font-black text-white flex items-center gap-2">
              🌐 Auto-Login Session
              </h2>
              <p className="text-gray-400">Target IP: <span className="text-blue-400 font-mono">{autoLoginClient.ip_address}</span></p>
            </div>
            <button onClick={() => setAutoLoginClient(null)} className="bg-red-600 hover:bg-red-700 text-white px-6 py-2 rounded-xl font-bold transition-colors">
              Close Browser
            </button>
          </div>
          <div className="flex-1 bg-white rounded-2xl overflow-hidden shadow-2xl relative">
            <webview 
              src={`http://${autoLoginClient.ip_address}`}
              className="w-full h-full"
              webpreferences="contextIsolation=no, nodeIntegration=no"
              allowpopups="true"
              ref={el => {
                if (!el) return;
                autoLoginRef.current = el;
                
                // Prevent attaching multiple listeners during React re-renders
                if (el._hasAutoLoginListener) return;
                el._hasAutoLoginListener = true;
                
                el.addEventListener('did-fail-load', (e) => {
                  if (e.errorCode !== -3) {
                    console.error('Auto-Login Webview Error:', e.errorDescription);
                    if (e.errorDescription.includes('CERT_AUTHORITY_INVALID')) {
                      alert("SSL Error: The router's certificate is invalid. Please update your Electron main.cjs to ignore certificate errors.");
                    }
                  }
                });

                el.addEventListener('did-finish-load', () => {
                  const script = `
                    (function() {
                      if (window.injectionStarted) return;
                      window.injectionStarted = true;
                      
                      var setVal = function(selector, val) {
                          var el = document.querySelector(selector);
                          if(!el) return false;
                          el.focus();
                          if (typeof el.select === 'function') el.select();
                          var success = false;
                          try { success = document.execCommand('insertText', false, val); } catch(e) {}
                          if (!success) {
                              var nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
                              if (nativeSetter) nativeSetter.call(el, val);
                              else el.value = val;
                          }
                          if (el._value !== undefined) el._value = val;
                          el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
                          el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
                          el.blur();
                          return true;
                      };

                      var tick = 0;
                      var webUser = '${autoLoginClient.web_username || "admin"}';
                      var webPass = '${autoLoginClient.web_password || ""}';
                      var webPassLower = webPass.toLowerCase();
                      var provUser = '${autoLoginClient.provision_pppoe_user || ''}';
                      var provPass = '${autoLoginClient.provision_pppoe_pass || ''}';
                      var provLan = '${autoLoginClient.provision_lan_ip || ''}';
                      var lastName = '${autoLoginClient.last_name ? autoLoginClient.last_name.replace(/[^a-zA-Z0-9]/g, "") : "User"}';
                      var subnetBase = provLan ? provLan.split('.').slice(0,3).join('.') : '192.168.254';

                      window.passToUse = window.passToUse || webPass;

                      var interval = setInterval(function() {
                          try {
                              tick++;
                              
                              var proceedLink = document.getElementById('proceed-link');
                              if (proceedLink) { proceedLink.click(); return; }
              
                              var toast = document.querySelector('.el-message__content');
                              if (toast && toast.innerText && toast.innerText !== window.lastT) {
                                  window.lastT = toast.innerText;
                                  if (toast.innerText.toLowerCase().includes('fail') || toast.innerText.toLowerCase().includes('incorrect')) {
                                      if (window.passToUse === webPass) {
                                          window.passToUse = webPassLower;
                                          window.isLoggingInFlag = false; window.loginClicked = false; window.hasTyped = false;
                                      }
                                  }
                              }
              
                              var loginBtn = document.querySelector('[data-id="index-btn-login.loginWaitTime"]') || document.querySelector('#loginbutton') || document.querySelector('#LoginId') || document.querySelector('#btnSubmit');
                              
                              var uGlobe = document.querySelector('[data-id="index-username"]');
                              var uHuawei = document.querySelector('#txt_Username');
                              var uZTE1 = document.querySelector('input#username');
                              var uZTE2 = document.querySelector('#Frm_Username');
                              var uGen = document.querySelector('#Username');
                              var isLoginPage = uGlobe || uHuawei || uZTE1 || uZTE2 || uGen || document.querySelector('.login-main');
              
                              if (isLoginPage) {
                                  if (loginBtn && loginBtn.classList.contains('is-loading')) return;
                                  if (!window.isLoggingInFlag) { window.isLoggingInFlag = true; }
                                  
                                  if (!window.hasTyped) {
                                      if (uGlobe) { setVal('[data-id="index-username"]', webUser); setVal('[data-id="index-password"]', window.passToUse); }
                                      else if (uHuawei) { setVal('#txt_Username', webUser); setVal('#txt_Password', window.passToUse); }
                                      else if (uZTE2) { setVal('#Frm_Username', webUser); setVal('#Frm_Password', window.passToUse); }
                                      else if (uZTE1) { setVal('input#username', webUser); setVal('input#password:not([style*="display: none"])', window.passToUse); }
                                      else if (uGen) { setVal('#Username', webUser); setVal('#Password', window.passToUse); }
                                      else {
                                         var uFallback = document.querySelector('input[type="text"], input[id*="user"], input[name*="user" i]');
                                         var pFallback = document.querySelector('input[type="password"]:not([style*="display: none"])');
                                         if (uFallback && pFallback) { setVal(uFallback, webUser); setVal(pFallback, window.passToUse); }
                                      }
              
                                      var passField = document.querySelector('input[type="password"]:not([style*="display: none"])');
                                      if (passField) passField.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
                                      window.hasTyped = true; return;
                                  }
                                  
                                  if (window.loginClicked) return;
                                  
                                  if (loginBtn) {
                                      loginBtn.removeAttribute('disabled'); loginBtn.classList.remove('is-disabled');
                                      loginBtn.click(); window.loginClicked = true;
                                      setTimeout(function() { window.loginClicked = false; window.hasTyped = false; }, 3000);
                                  }
                                  return;
                              }
              
                              if (!provUser) return;
              
                              if (!window.hasWAN && !window.location.hash.includes('internet')) {
                                  if (!document.querySelector('.login-main')) {
                                      if (!window.navWAN) { window.navWAN = true; setTimeout(function() { window.location.hash = '/network/internet'; }, 1500); }
                                  }
                                  return;
                              }
                              
                              if (window.location.hash.includes('internet') && !window.hasWAN) {
                                  var pppoeRadio = document.querySelector('input[value="PPPoE"]');
                                  if (pppoeRadio && !pppoeRadio.checked) { pppoeRadio.click(); return; }
                                   
                                  var ipv6Switch = document.querySelector('[data-id="internet-ipv6Enabled"]');
                                  if (ipv6Switch && ipv6Switch.classList.contains('is-checked')) {
                                      ipv6Switch.click(); return; 
                                  }
                                  var saveBtn = document.querySelector('[data-id="internet-btn-tips.save"]');
                                  var userField = document.querySelector('[data-id="internet-UserName"]');
                                  if (userField) {
                                      setVal('[data-id="internet-UserName"]', provUser);
                                      setVal('[data-id="internet-PassWord"]', provPass);
                                      setVal('[data-id="internet-VLANID"]', '1030');
                                      if (saveBtn && userField.value === provUser) { saveBtn.click(); window.hasWAN = true; setTimeout(function() { window.location.hash = '/accessControl'; }, 3000); }
                                  }
                                  return;
                              }
              
                              if (window.location.hash.includes('accessControl') && !window.hasAccess) {
                                  var dialog = document.querySelector('.el-dialog__wrapper');
                                  var statusSwitch = document.querySelector('[data-id="accessControl-status"]');
                                  var okBtn = document.querySelector('[data-id="accessControl-btn-tips.ok"]');
                                  var saveBtn = document.querySelector('[data-id="accessControl-btn-tips.save"]');
                                  if (window.accessRulesEdited === undefined) window.accessRulesEdited = 0;
                                  if (window.accessRulesEdited < 2) {
                                      var targetProtocol = window.accessRulesEdited === 0 ? 'HTTP/HTTPS' : 'ICMP';
                                      if (!window.isEditingAccess) {
                                          var rows = document.querySelectorAll('.el-table__row');
                                          for(var i=0; i<rows.length; i++) {
                                              if(rows[i].innerHTML.includes('WAN') && rows[i].innerHTML.includes(targetProtocol)) {
                                                  if (rows[i].innerHTML.includes('OFF')) {
                                                      var btn = rows[i].querySelector('.el-icon-edit');
                                                      if (btn) { btn.click(); window.isEditingAccess = true; }
                                                  } else { window.accessRulesEdited++; }
                                                  break;
                                              }
                                          }
                                      } else if (dialog && dialog.style.display !== 'none') {
                                          if (statusSwitch) { var checkbox = statusSwitch.querySelector('input[type="checkbox"]'); if (checkbox && !checkbox.checked) statusSwitch.click(); }
                                          if (okBtn) { okBtn.click(); window.isEditingAccess = false; window.accessRulesEdited++; }
                                      }
                                  } else {
                                      if (saveBtn) saveBtn.click();
                                      window.hasAccess = true; setTimeout(function() { window.location.hash = '/basicIndex/basic2'; }, 1500);
                                  }
                                  return;
                              }

                              if ((window.location.hash.includes('wifi') || window.location.hash.includes('wlan') || window.location.hash.includes('basic1') || window.location.hash.includes('basic2')) && !window.hasWIFI) {
                                  if (!window.wifiPageTime) window.wifiPageTime = Date.now();
                                  if (Date.now() - window.wifiPageTime < 2000) return;
              
                                  var unifiedTab = document.querySelector('input[value="BASIC2"]');
                                  var splitTabInput = document.querySelector('input[value="BASIC1"]');
                                  var unifiedLabel = unifiedTab ? unifiedTab.closest('label') : null;
                                  var splitLabel = splitTabInput ? splitTabInput.closest('label') : null;
              
                                  if (unifiedLabel && !window.checkedUnifiedStatus) {
                                      if (!unifiedLabel.classList.contains('is-active')) {
                                          if (!window.clickedUnifiedTab) {
                                              unifiedLabel.click();
                                              window.clickedUnifiedTab = true;
                                              window.wifiPageTime = Date.now();
                                              return;
                                          }
                                      }
                                      if (Date.now() - window.wifiPageTime > 500) {
                                          var bandSteerSwitch = document.querySelector('[data-id="basic2-bandsteerEnable"]');
                                          window.isBandSteerOn = bandSteerSwitch && bandSteerSwitch.classList.contains('is-checked');
                                          window.checkedUnifiedStatus = true;
                                      }
                                      return;
                                  }
              
                                  if (window.checkedUnifiedStatus && window.isBandSteerOn) {
                                      if (!window.injectWIFI) { window.injectWIFI = true; setVal('[data-id="basic2-ssid"]', lastName); setVal('[data-id="basic2-wpapsk"]', '12345678RR'); window.wifiFilledTime = Date.now(); }
                                      if (window.injectWIFI && !window.wifiSaveClicked && Date.now() - window.wifiFilledTime >= 2000) {
                                          var saveBtn2 = document.querySelector('[data-id="basic2-btn-tips.save"]');
                                          if (saveBtn2) { saveBtn2.click(); window.wifiSaveClicked = true; window.wifiSaveTime = Date.now(); }
                                      }
                                  } else if ((window.checkedUnifiedStatus && !window.isBandSteerOn) || (!unifiedLabel && splitLabel)) {
                                      if (splitLabel && !splitLabel.classList.contains('is-active')) {
                                          if (!window.clickedSplitTab) {
                                              splitLabel.click();
                                              window.clickedSplitTab = true;
                                              window.wifiPageTime = Date.now();
                                              return;
                                          }
                                      }
                                      if (!window.injectWIFI) { window.injectWIFI = true; setVal('[data-id="basic1-ssid_24g"]', lastName + '_2.4G'); setVal('[data-id="basic1-password_24g"]', '12345678RR'); setVal('[data-id="basic1-ssid_5g"]', lastName + '_5G'); setVal('[data-id="basic1-password_5g"]', '12345678RR'); window.wifiFilledTime = Date.now(); }
                                      if (window.injectWIFI && !window.wifiSaveClicked && Date.now() - window.wifiFilledTime >= 2000) {
                                          var saveBtn1 = document.querySelector('[data-id="basic1-btn-tips.save"]');
                                          if (saveBtn1) { saveBtn1.click(); window.wifiSaveClicked = true; window.wifiSaveTime = Date.now(); }
                                      }
                                  }

                                  if (window.wifiSaveClicked && !window.hasWIFI) {
                                      var swalConfirm = document.querySelector('.swal2-confirm');
                                      if (swalConfirm && swalConfirm.style.display !== 'none' && swalConfirm.offsetParent !== null) {
                                          swalConfirm.click();
                                          window.hasWIFI = true;
                                          setTimeout(function() { window.location.hash = '/dhcpv4'; }, 2000);
                                      } else if (Date.now() - window.wifiSaveTime > 4000) {
                                          window.hasWIFI = true;
                                          setTimeout(function() { window.location.hash = '/dhcpv4'; }, 1000);
                                      }
                                  }
                                  return;
                              }

                              if (window.location.hash.includes('dhcpv4') && !window.hasLAN) {
                                  if (!window.lanPageTime) window.lanPageTime = Date.now();
                                  if (Date.now() - window.lanPageTime < 2000) return;
              
                                  var saveL = document.querySelector('[data-id="dhcpv4-btn-tips.save"]');
                                  var ipF = document.querySelector('[data-id="dhcpv4-IP"]');
              
                                  if (ipF && !window.injectLAN) {
                                      setVal('[data-id="dhcpv4-IP"]', provLan);
                                      setVal('[data-id="dhcpv4-ipBegin"]', subnetBase + '.10');
                                      setVal('[data-id="dhcpv4-ipEnd"]', subnetBase + '.240');
                                      setVal('[data-id="dhcpv4-firstDNS"]', provLan);
                                      setVal('[data-id="dhcpv4-secDNS"]', '8.8.8.8');
                                      window.injectLAN = true;
                                      window.lanFilledTime = Date.now();
                                      return;
                                  }
              
                                  if (window.injectLAN && Date.now() - window.lanFilledTime >= 2000) {
                                      if (window.lanSaveCount === undefined) window.lanSaveCount = 0;
                                      if (window.lanSaveCount < 2) {
                                          if (saveL) { saveL.click(); window.lanSaveCount++; }
                                      } else {
                                          window.hasLAN = true; clearInterval(interval);
                                          console.log('SUCCESS');
                                      }
                                  }
                              }
                          } catch(e) { console.log('ERROR: ' + e.message); }
                      }, 1500);
                    })();
                  `;
                  el.executeJavaScript(script);
                });
              }}
            />
          </div>
        </div>
      )}

      {/* PAYMENT MODAL */}
      {paymentModal.isOpen && paymentModal.data && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[3000] p-4 backdrop-blur-sm animate-fadeIn">
          <div className="bg-gray-800 p-8 rounded-3xl border border-gray-700 max-w-md w-full shadow-2xl">
            <h2 className="text-2xl font-bold text-white mb-2">Process Payment</h2>
            <p className="text-gray-400 text-sm mb-6">
              Client: <strong className="text-white">{paymentModal.data.first_name} {paymentModal.data.last_name}</strong>
            </p>
            
            <form onSubmit={handleProcessPayment} className="space-y-4">
              
              {/* INVOICE SELECTION */}
              <div className="bg-gray-900/50 p-4 rounded-xl border border-gray-600 max-h-48 overflow-y-auto custom-scrollbar">
                <label className="block text-xs text-gray-400 uppercase font-bold mb-3">Select Months to Pay</label>
                <div className="space-y-2">
                  {paymentModal.data.items.map(inv => (
                    <div key={inv.invoice_id} className={`flex justify-between items-center p-2 rounded border ${selectedInvoiceIds.has(inv.invoice_id) ? 'bg-blue-900/30 border-blue-500' : 'bg-gray-800 border-gray-700'}`}>
                      <label className="flex items-center gap-3 cursor-pointer w-full">
                        <input 
                          type="checkbox" 
                          checked={selectedInvoiceIds.has(inv.invoice_id)} 
                          onChange={() => toggleInvoiceSelection(inv.invoice_id)}
                          className="w-4 h-4 rounded"
                        />
                        <div className="flex flex-col">
                          <span className="text-sm font-bold text-white">{new Date(inv.due_date).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
                          <span className="text-[10px] text-gray-400">Due: {new Date(inv.due_date).toLocaleDateString()}</span>
                        </div>
                      </label>
                      <span className="font-mono text-emerald-400 text-sm">₱{parseFloat(inv.amount_due).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-gray-900 p-4 rounded-xl border border-gray-700 flex justify-between items-center mb-6">
                <span className="text-gray-400 font-bold uppercase text-xs">Total Selected</span>
                <span className="text-2xl font-mono text-emerald-400">
                  ₱{Array.from(selectedInvoiceIds).reduce((sum, id) => {
                    const item = paymentModal.data.items.find(i => i.invoice_id === id);
                    return sum + (item ? parseFloat(item.amount_due) : 0);
                  }, 0).toLocaleString()}
                </span>
              </div>

              <div>
                <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Payment Method</label>
                <select 
                  className="w-full p-3 bg-gray-900 border border-gray-700 text-white rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                  value={paymentForm.payment_method}
                  onChange={e => setPaymentForm({...paymentForm, payment_method: e.target.value})}
                >
                  <option value="Cash">Cash (Collected)</option>
                  <option value="GCash">GCash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                </select>
              </div>

              {paymentForm.payment_method !== 'Cash' && (
                <div>
                  <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Reference Number</label>
                  <input 
                    type="text" 
                    placeholder="e.g. 000123456789"
                    className="w-full p-3 bg-gray-900 border border-gray-700 text-white rounded-xl outline-none focus:ring-2 focus:ring-blue-500"
                    value={paymentForm.reference_number}
                    onChange={e => setPaymentForm({...paymentForm, reference_number: e.target.value})}
                    required
                  />
                </div>
              )}

              <div className="flex gap-4 pt-6">
                <button type="button" onClick={() => setPaymentModal({ isOpen: false, data: null })} className="flex-1 py-3 text-gray-400 font-bold hover:text-white border border-gray-600 rounded-xl transition-colors">
                  Cancel
                </button>
                <button type="submit" className="flex-1 py-3 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 shadow-lg transition-colors">
                  Confirm Payment ({selectedInvoiceIds.size})
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MULTI-THREADED BACKGROUND TRACERS */}
      {activeFast.map((client, i) => client && (
        <TraceWorker key={`fast-${client.client_id}`} client={client} speed="fast" index={i} onComplete={handleTraceComplete} />
      ))}
      {activeSlow.map((client, i) => client && (
        <TraceWorker key={`slow-${client.client_id}`} client={client} speed="slow" index={i} onComplete={handleTraceComplete} />
      ))}
    </div>
  );
}

// --- SEPARATE TRACE WORKER COMPONENT ---
const TraceWorker = ({ client, speed, index, onComplete }) => {
  return (
    <webview 
      src={`http://${client.ip_address}`}
      className="hidden"
      webpreferences="contextIsolation=no, nodeIntegration=no"
      ref={el => {
        if (!el || el._hasTraceListeners) return;
        el._hasTraceListeners = true;
        
        let failsafe;
        const timeoutMs = speed === 'fast' ? 2000 : 25000;

        const finish = (rx) => {
          if (failsafe) clearTimeout(failsafe);
          onComplete(client, speed, index, rx);
        };

        el.addEventListener('console-message', (e) => {
          if (e.message.startsWith('TRACE_RESULT:')) finish(e.message.split(':')[1]);
        });
        
        el.addEventListener('did-fail-load', (e) => {
          if (e.errorCode !== -3) finish('ERR');
        });

        el.addEventListener('did-finish-load', () => {
          el.executeJavaScript(getTraceScript(client.router_model, client.web_username, client.web_password, speed));
        });
        
        // The Failsafe triggers automatically if the router takes too long
        failsafe = setTimeout(() => finish('ERR'), timeoutMs);
      }}
    />
  );
};