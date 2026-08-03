import { useState, useEffect, useCallback, useRef } from 'react';
import axios from 'axios';
import { useLocation } from 'react-router-dom';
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

export default function ClientRegistration() {
  const [step, setStep] = useState(1);
  const location = useLocation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successData, setSuccessData] = useState(null);

  // --- DATA LISTS ---
  const [naps, setNaps] = useState([]);
  const [portData, setPortData] = useState([]);
  const [plans, setPlans] = useState([]);
  const [staffList, setStaffList] = useState([]); 

  // --- MODEM AUTOMATION STATE ---
  const [automation, setAutomation] = useState({
    isOpen: false,
    gatewayInput: '192.168.254.254',
    selectedGateway: '',
    status: 'Idle', 
    logs: []
  });
  const webviewRef = useRef(null);

  // --- FORM STATE ---
  const [formData, setFormData] = useState({
    // Step 1: Personal
    first_name: '', 
    last_name: '', 
    phone: '', 
    address: '',
    fb_handle: '', 
    messenger_handle: '',
    auto_generate_credentials: true,
    portal_username: '', 
    portal_password: '',
    confirm_password: '', // Added for validation
    // Step 2: Infra
    nap_id: '', 
    port_number: '',
    // Step 3: Hardware & Billing & Staff
    pppoe_username: location.state?.pppoe_username || '', 
    pppoe_password: location.state?.pppoe_password || '1998', 
    router_model: '', 
    router_web_user: 'admin', 
    router_web_pass: '', 
    router_lan_ip: `192.168.${Math.floor(Math.random() * (250 - 13 + 1)) + 13}.1`,
    modem_mac_address: '', 
    modem_serial: '',
    plan_id: '', 
    due_day: new Date().getDate(),
    installation_fee: '', 
    // Holds objects for individual paid status
    assigned_staff: [] 
  });
  const [errors, setErrors] = useState({});

  const getToken = () => localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${getToken()}` };

  // --- FETCH INITIAL DATA ---
  useEffect(() => {
    const fetchPrerequisites = async () => {
      try {
        const [napsRes, plansRes, staffRes] = await Promise.all([
          axios.get('https://www.rps-mgmtools.online:16908/api/network/naps', { headers }),
          axios.get('https://www.rps-mgmtools.online:16908/api/clients/plans', { headers }),
          axios.get('https://www.rps-mgmtools.online:16908/api/staff', { headers }) 
        ]);
        setNaps(napsRes.data);
        setPlans(plansRes.data);
        setStaffList(staffRes.data);
      } catch (err) {
        setError('Failed to load initial data. Are the APIs running?');
      }
    };
    fetchPrerequisites();
  }, []);

  // Auto-select the plan if we came from Router Sync and the router profile matches a plan
  useEffect(() => {
    if (location.state?.mikrotik_profile && plans.length > 0) {
      const matchedPlan = plans.find(p => p.mikrotik_profile === location.state.mikrotik_profile);
      if (matchedPlan) {
        setFormData(prev => ({ ...prev, plan_id: matchedPlan.id }));
      }
    }
  }, [plans, location.state]);



// --- MODEM AUTOMATION HELPERS ---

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
    const webUser = formData.router_web_user || 'tech';
    const webPass = formData.router_web_pass;
    const webPassLower = webPass.toLowerCase();

    const pppoeUser = successData.pppoe_user;
    const pppoePass = successData.pppoe_pass;
    const lastName = formData.last_name ? formData.last_name.trim().replace(/\s+/g, '') : 'User';
    
    const lanIp = formData.router_lan_ip || '192.168.254.1';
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
                     
                    // NEW: Disable IPv6 (User requirement)
                    // var ipv6Switch = document.querySelector('[data-id="internet-ipv6Enabled"]');
                    // if (ipv6Switch && ipv6Switch.classList.contains('is-checked')) {
                    //     ipv6Switch.click(); return; 
                    // }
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
                    if (Date.now() - window.wifiPageTime < 2000) return; // 1. Wait 2s for render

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
                    if (Date.now() - window.lanPageTime < 2000) return; // 1. Wait 2s after navigation

                    var saveL = document.querySelector('[data-id="dhcpv4-btn-tips.save"]');
                    var ipF = document.querySelector('[data-id="dhcpv4-IP"]');

                    if (ipF && !window.injectLAN) {
                        if (!window.logLan) { console.log('CHANGING_LAN_IP'); window.logLan = true; }
                        // 2. Fill LAN details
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
                        // 3. Wait 2s after filling, then click save 2 times
                        if (window.lanSaveCount === undefined) window.lanSaveCount = 0;
                        if (window.lanSaveCount < 2) {
                            if (saveL) { saveL.click(); window.lanSaveCount++; }
                        } else {
                            // 4. Blindly Success
                            window.hasLAN = true; clearInterval(interval);
                            console.log('SUCCESS');
                        }
                    }
                }
            } catch(e) { console.log('ERROR: ' + e.message); }
        }, 1500);
      })();
      true;
    `;
  };



  // --- VALIDATION LOGIC ---
  const validateField = useCallback((name, value) => {
    const safeValue = value !== undefined && value !== null ? String(value) : '';

    switch (name) {
      case 'first_name':
      case 'last_name':
      case 'address':
      case 'phone':
        return !safeValue.trim() ? `${name.replace('_', ' ')} is required.` : '';
      case 'plan_id':
      case 'pppoe_username':
      case 'pppoe_password':
        return !safeValue ? 'This field is required.' : '';
      case 'port_number':
        return formData.nap_id && (!safeValue || Number(safeValue) < 1) ? 'Port must be a positive number when NAP is selected.' : '';
      case 'due_day':
        return !safeValue || Number(safeValue) < 1 || Number(safeValue) > 31 ? 'Due day must be between 1 and 31.' : '';
      case 'portal_username':
        return !formData.auto_generate_credentials && !safeValue.trim() ? 'Portal username is required.' : '';
      case 'portal_password':
        return !formData.auto_generate_credentials && !safeValue.trim() ? 'Portal password is required.' : '';
      case 'confirm_password':
        return !formData.auto_generate_credentials && safeValue !== formData.portal_password ? 'Passwords do not match.' : '';
      default:
        return '';
    }
  }, [formData.auto_generate_credentials, formData.portal_password]);

  const runValidation = useCallback(() => {
    const newErrors = {};
    Object.keys(formData).forEach(key => {
      const error = validateField(key, formData[key]);
      if (error) newErrors[key] = error;
    });
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [formData, validateField]);

  // --- UNIFIED HANDLERS ---
  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    const newValue = type === 'checkbox' ? checked : value;
    setFormData(prev => ({ ...prev, [name]: newValue }));
    if (errors[name]) setErrors(prev => ({ ...prev, [name]: '' }));
  };

  const handleBlur = (e) => {
    const { name, value } = e.target;
    const error = validateField(name, value);
    setErrors(prev => ({ ...prev, [name]: error }));
  };

  // --- FETCH PORTS WHEN NAP IS SELECTED ---
  useEffect(() => {
    if (!formData.nap_id) {
      setPortData([]);
      return;
    }
    const fetchPorts = async () => {
      try {
        const res = await axios.get(`https://www.rps-mgmtools.online:16908/api/network/naps/${formData.nap_id}/ports`, { headers });
        setPortData(res.data);
      } catch (err) {
        console.error('Failed to load ports');
      }
    };
    fetchPorts();
  }, [formData.nap_id]);

  // --- HANDLERS ---
  const handleNext = () => {
    if (step === 1 && !formData.pppoe_username && !location.state?.pppoe_username) {
      const firstName = formData.first_name ? formData.first_name.trim().replace(/\s+/g, '') : '';
      const lastName = formData.last_name ? formData.last_name.trim().replace(/\s+/g, '') : '';
      if (firstName || lastName) {
        setFormData(prev => ({ ...prev, pppoe_username: `${firstName}_${lastName}` }));
      }
    }
    setStep(prev => prev + 1);
  };
  const handlePrev = () => setStep(prev => prev - 1);

  // Generate PPPoE Password dynamically
  const handleGeneratePPPoE = () => {
    // Generate a random 8-character password
   const firstName = formData.first_name ? formData.first_name.trim().replace(/\s+/g, '') : 'User';
    const lastName = formData.last_name ? formData.last_name.trim().replace(/\s+/g, '') : 'Name';
    const pppoeUser = `${firstName}_${lastName}`;
    // Generate a random 8-character password
    const pppoePass = Math.random().toString(36).slice(-8).padStart(8, '0');
    
    setFormData(prev => ({ ...prev, pppoe_username: pppoeUser, pppoe_password: pppoePass }));
    setErrors(prev => ({ ...prev, pppoe_username: '', pppoe_password: '' }));
  };

  // Toggle Field Staff Selection (handles objects)
  const toggleStaff = (id) => {
    setFormData(prev => {
      const exists = prev.assigned_staff.find(s => s.id === id);
      if (exists) {
        return { ...prev, assigned_staff: prev.assigned_staff.filter(s => s.id !== id) };
      } else {
        return { ...prev, assigned_staff: [...prev.assigned_staff, { id, is_paid: false }] };
      }
    });
  };

  // Toggle individual Paid Upfront status
  const togglePaidStatus = (id) => {
    setFormData(prev => ({
      ...prev,
      assigned_staff: prev.assigned_staff.map(s => 
        s.id === id ? { ...s, is_paid: !s.is_paid } : s
      )
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!runValidation()) {
      setError('Validation failed. Please ensure all required fields are correctly filled.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      let finalPortalUser = formData.portal_username;
      let finalPortalPass = formData.portal_password;

      // Dynamically calculate the portal credentials before sending to backend
      if (formData.auto_generate_credentials) {
        const cleanPhone = formData.phone ? formData.phone.replace(/\D/g, '') : '';
        const lastTwoDigits = cleanPhone.length >= 2 ? cleanPhone.slice(-2) : '00';
        finalPortalUser = `${formData.first_name.toLowerCase().replace(/\s+/g, '')}${lastTwoDigits}`;
        finalPortalPass = `${formData.last_name.toLowerCase().replace(/\s+/g, '')}${lastTwoDigits}`;
      }

      // Build a strictly typed, clean payload to guarantee backend compatibility
      const payload = {
        first_name: formData.first_name,
        last_name: formData.last_name,
        phone: formData.phone,
        address: formData.address,
        nap_id: formData.nap_id ? parseInt(formData.nap_id) : null,
        port_number: formData.port_number ? parseInt(formData.port_number) : null,
        pppoe_username: formData.pppoe_username,
        pppoe_password: formData.pppoe_password,
        plan_id: parseInt(formData.plan_id),
        due_day: parseInt(formData.due_day),
        router_model: formData.router_model,
        router_web_user: formData.router_web_user,
        router_web_pass: formData.router_web_pass,
        router_lan_ip: formData.router_lan_ip,
        modem_mac_address: formData.modem_mac_address,
        modem_serial: formData.modem_serial,
        assigned_staff: formData.assigned_staff,
        portal_username: finalPortalUser,
        portal_password: finalPortalPass
      };

      if (formData.installation_fee && parseFloat(formData.installation_fee) > 0) {
        payload.installation_fee = parseFloat(formData.installation_fee);
      }

      const res = await axios.post('https://www.rps-mgmtools.online:16908/api/clients/register', payload, { headers });
      setSuccessData({ ...res.data.portal_access, pppoe_user: payload.pppoe_username, pppoe_pass: payload.pppoe_password });
      setStep(4); 
    } catch (err) {
      setError(err.response?.data?.error || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  // --- RENDER HELPERS ---
  const renderPortGrid = () => {
    const selectedNap = naps.find(n => n.id === parseInt(formData.nap_id));
    if (!selectedNap) return null;

    const usedPorts = {};
    portData.forEach(client => { usedPorts[client.port_number] = client; });
    
    // Find ports used by other NAP boxes (Downlinks)
    const infraPorts = {};
    naps.forEach(n => { if (n.parent_id === selectedNap.id) infraPorts[n.parent_port] = n; });

    return (
      <div className="mt-4">
        <h4 className="text-sm text-gray-400 font-bold mb-2">Select Subscriber Drop Port</h4>
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-3">
          {Array.from({ length: selectedNap.total_ports }, (_, i) => {
            const portNum = i + 1;
            const isUsed = !!usedPorts[portNum];
            const isInfra = !!infraPorts[portNum];
            const isSelected = formData.port_number === portNum;

            return (
              <div 
                key={portNum}
                onClick={() => {
                  if (!isUsed && !isInfra) {
                    setFormData(prev => ({ ...prev, port_number: portNum }));
                    setErrors(prev => ({ ...prev, port_number: '' }));
                  }
                }}
                className={`p-3 border-2 rounded-xl text-center transition-all ${
                  isInfra ? 'border-indigo-500 bg-indigo-900/40 cursor-not-allowed opacity-80 shadow-[0_0_10px_rgba(99,102,241,0.4)]' :
                  isUsed ? 'border-red-500/30 bg-red-900/10 cursor-not-allowed opacity-50' : 
                  isSelected ? 'border-blue-500 bg-blue-600/20 cursor-pointer scale-105 shadow-[0_0_10px_rgba(59,130,246,0.5)]' : 
                  'border-emerald-500/30 bg-emerald-900/10 cursor-pointer hover:bg-emerald-800/30'
                }`}
              >
                <p className={`text-[10px] font-black mb-1 ${isInfra ? 'text-indigo-400' : isUsed ? 'text-red-400' : 'text-emerald-400'}`}>P{portNum}</p>
                <p className="text-xs text-white font-medium truncate">
                  {isInfra ? 'INFRA' : isUsed ? 'CLIENT' : isSelected ? 'SELECTED' : 'FREE'}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto mt-8 p-6">
      {/* HEADER & PROGRESS BAR */}
      <div className="mb-8 text-center">
        <h2 className="text-4xl font-bold text-white mb-6">🚀 New Client Installation</h2>
        <div className="flex justify-center items-center gap-2 max-w-md mx-auto">
          {[1, 2, 3].map(num => (
             <div key={num} className="flex items-center">
               <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-base ${step >= num ? 'bg-blue-600 text-white' : 'bg-gray-700 text-gray-400'}`}>
                 {num}
               </div>
               {num < 3 && <div className={`w-16 h-1 mx-2 rounded ${step > num ? 'bg-blue-600' : 'bg-gray-700'}`}></div>}
             </div>
          ))}
        </div>
      </div>

      <div className="bg-gray-800 border border-gray-700 rounded-2xl shadow-2xl p-8 relative min-h-[400px]..... ">
        {error && <div className="bg-red-900/50 border border-red-500 text-red-400 p-3 rounded mb-6 text-sm">{error}</div>}

        {/* STEP 1: PERSONAL DETAILS */}
        {step === 1 && (
          <div className="space-y-6 animate-fadeIn">
            <h3 className="text-2xl font-bold text-white border-b border-gray-700 pb-4">1. Client Profile</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm text-gray-400 uppercase mb-1">First Name</label>
                <input type="text" name="first_name" className={`w-full p-4 bg-gray-900 border ${errors.first_name ? 'border-red-500' : 'border-gray-700'} rounded text-white text-base focus:border-blue-500 outline-none`} value={formData.first_name} onChange={handleChange} onBlur={handleBlur} />
                {errors.first_name && <p className="text-red-400 text-xs mt-1">{errors.first_name}</p>}
              </div>
              <div>
                <label className="block text-sm text-gray-400 uppercase mb-1">Last Name</label>
                <input type="text" name="last_name" className={`w-full p-4 bg-gray-900 border ${errors.last_name ? 'border-red-500' : 'border-gray-700'} rounded text-white text-base focus:border-blue-500 outline-none`} value={formData.last_name} onChange={handleChange} onBlur={handleBlur} />
                {errors.last_name && <p className="text-red-400 text-xs mt-1">{errors.last_name}</p>}
              </div>
            </div>
            
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm text-gray-400 uppercase mb-1">Phone Number</label>
                <input type="text" name="phone" className={`w-full p-4 bg-gray-900 border ${errors.phone ? 'border-red-500' : 'border-gray-700'} rounded text-white text-base focus:border-blue-500 outline-none`} value={formData.phone} onChange={handleChange} onBlur={handleBlur} />
                {errors.phone && <p className="text-red-400 text-xs mt-1">{errors.phone}</p>}
              </div>
              <div>
                <label className="block text-sm text-gray-400 uppercase mb-1">Installation Address</label>
                <input type="text" name="address" className={`w-full p-4 bg-gray-900 border ${errors.address ? 'border-red-500' : 'border-gray-700'} rounded text-white text-base focus:border-blue-500 outline-none`} value={formData.address} onChange={handleChange} onBlur={handleBlur} />
                {errors.address && <p className="text-red-400 text-xs mt-1">{errors.address}</p>}
              </div>
            </div>

            {/* Credential Generation Toggle */}
            <div className="p-4 bg-gray-900 rounded-lg border border-gray-700">
              <label className="flex items-center cursor-pointer mb-4">
                <input type="checkbox" name="auto_generate_credentials" className="sr-only peer" checked={formData.auto_generate_credentials} onChange={handleChange} />
                <div className="w-11 h-6 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600 relative"></div>
                <span className="ml-3 text-base font-medium text-gray-300">Auto-Generate Portal Login (Recommended)</span>
              </label>
              
              {!formData.auto_generate_credentials && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-2 p-3 bg-gray-800 rounded border border-orange-500/30">
                  <div>
                    <label className="block text-xs text-orange-400 uppercase mb-1">Manual Username</label>
                    <input type="text" name="portal_username" className={`w-full p-3 bg-gray-900 border ${errors.portal_username ? 'border-red-500' : 'border-gray-600'} rounded text-white text-base`} value={formData.portal_username} onChange={handleChange} onBlur={handleBlur} />
                    {errors.portal_username && <p className="text-red-400 text-xs mt-1">{errors.portal_username}</p>}
                  </div>
                  <div>
                    <label className="block text-xs text-orange-400 uppercase mb-1">Manual Password</label>
                    <input type="text" name="portal_password" className={`w-full p-3 bg-gray-900 border ${errors.portal_password ? 'border-red-500' : 'border-gray-600'} rounded text-white text-base`} value={formData.portal_password} onChange={handleChange} onBlur={handleBlur} />
                    {errors.portal_password && <p className="text-red-400 text-xs mt-1">{errors.portal_password}</p>}
                  </div>
                  <div>
                    <label className="block text-xs text-orange-400 uppercase mb-1">Confirm Password</label>
                    <input type="text" name="confirm_password" className={`w-full p-3 bg-gray-900 border ${errors.confirm_password ? 'border-red-500' : 'border-gray-600'} rounded text-white text-base`} value={formData.confirm_password} onChange={handleChange} onBlur={handleBlur} />
                    {errors.confirm_password && <p className="text-red-400 text-xs mt-1">{errors.confirm_password}</p>}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-4">
              <button 
                onClick={handleNext} 
                disabled={
                  !formData.first_name || 
                  !formData.last_name || 
                  !formData.phone || 
                  !formData.address || 
                  (!formData.auto_generate_credentials && (!formData.portal_username || !formData.portal_password || formData.portal_password !== formData.confirm_password))
                } 
                className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-3 rounded font-bold transition-all disabled:opacity-50">Next Step ➡️</button>
            </div>
          </div>
        )}

        {/* STEP 2: INFRASTRUCTURE LINK */}
        {step === 2 && (
          <div className="space-y-6 animate-fadeIn">
            <h3 className="text-2xl font-bold text-white border-b border-gray-700 pb-4">2. Network Connection</h3>

            {/* MAP PICKER */}
            <div className="h-[350px] w-full bg-gray-900 rounded-xl overflow-hidden border border-gray-700 shadow-inner z-0 relative">
              <MapContainer center={defaultCenter} zoom={15} style={{ height: '100%', width: '100%' }}>
                <TileLayer 
                  attribution='&copy; Google Maps'
                  url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}" 
                />
                {/* Render Uplinks */}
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
                {/* Render Nodes */}
                {naps.filter(n => n.latitude && n.longitude).map(nap => (
                  <Marker 
                    key={nap.id} 
                    position={[parseFloat(nap.latitude), parseFloat(nap.longitude)]} 
                    icon={getIcon(nap.node_type)}
                    eventHandlers={{ 
                      click: () => {
                        setFormData(prev => ({...prev, nap_id: String(nap.id), port_number: ''}));
                        setErrors(prev => ({ ...prev, nap_id: '' }));
                      } 
                    }}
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
              <label className="block text-sm text-gray-400 uppercase mb-1">Select NAP Box Location</label>
              <select 
                name="nap_id"
                className={`w-full p-4 bg-gray-900 border ${errors.nap_id ? 'border-red-500' : 'border-gray-700'} rounded text-white text-base outline-none focus:border-blue-500`}
                value={formData.nap_id} 
                onChange={e => { handleChange(e); setFormData(prev => ({...prev, port_number: ''})); }}
                onBlur={handleBlur}
              >
                <option value="">-- Choose Infrastructure --</option>
                {naps.sort((a,b) => a.name.localeCompare(b.name)).map(nap => (
                  <option key={nap.id} value={nap.id}>{nap.node_type}: {nap.name} ({nap.total_ports} Ports)</option>
                ))}
              </select>
              {errors.nap_id && <p className="text-red-400 text-xs mt-1">{errors.nap_id}</p>}
            </div>

            {renderPortGrid()}
            {errors.port_number && <p className="text-red-400 text-xs mt-4 text-center">{errors.port_number}</p>}

            <div className="flex justify-between pt-8">
              <button onClick={handlePrev} className="text-gray-400 hover:text-white font-bold px-4 py-2 transition-colors">⬅️ Back</button>
              <div className="flex items-center gap-4">
                <button onClick={() => { setFormData(prev => ({...prev, nap_id: '', port_number: ''})); setStep(3); }} className="text-gray-400 hover:text-white font-bold px-4 py-2 transition-colors">
                  Skip ⏭️
                </button>
                <button onClick={handleNext} disabled={!!formData.nap_id && !formData.port_number} className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-3 rounded font-bold transition-all disabled:opacity-50">
                  Next Step ➡️
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: HARDWARE & BILLING */}
        {step === 3 && (
          <div className="space-y-6 animate-fadeIn">
            <h3 className="text-2xl font-bold text-white border-b border-gray-700 pb-4">3. Hardware & Subscription</h3>
            
            {/* UPDATED: INSTALLATION FEE & STAFF PICKER WITH TOGGLES */}
            <div className="bg-orange-900/10 p-4 rounded-xl border border-orange-500/30">
              <h4 className="text-sm text-orange-400 font-bold mb-4">👷‍♂️ Installation Setup & Commissions</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-xs text-gray-400 uppercase mb-1">Total Installation Fee Charged (₱)</label>
                  <input 
                    type="number" 
                    min="0"
                    placeholder="e.g. 1500"
                    className="w-full p-4 bg-gray-900 border border-gray-600 rounded text-white text-base outline-none focus:border-orange-500" 
                    value={formData.installation_fee} 
                    onChange={e => setFormData({...formData, installation_fee: e.target.value})} 
                  />
                </div>

                <div>
                  <label className="block text-xs text-gray-400 uppercase mb-2">Assign Field Staff</label>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {staffList.filter(s => s.status === 'active').length === 0 ? (
                      <span className="text-xs text-gray-500 italic">No active staff found.</span>
                    ) : (
                      staffList.filter(s => s.status === 'active').map(staff => {
                        const isSelected = formData.assigned_staff.some(s => s.id === staff.id);
                        return (
                          <button
                            key={staff.id}
                            type="button"
                            onClick={() => toggleStaff(staff.id)}
                            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${
                              isSelected
                                ? 'bg-orange-600 text-white border-orange-500 shadow-[0_0_10px_rgba(234,88,12,0.4)]'
                                : 'bg-gray-800 text-gray-400 border-gray-600 hover:border-gray-400 hover:text-gray-200'
                            }`}
                          >
                            {staff.first_name}
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Individual Paid Status Toggles */}
                  {formData.assigned_staff.length > 0 && (
                    <div className="bg-gray-900 border border-gray-700 p-3 rounded-lg space-y-2 shadow-inner">
                      <p className="text-[10px] text-orange-400 uppercase font-bold mb-1">Upfront Payment Status</p>
                      {formData.assigned_staff.map(selectedStaff => {
                        const staffInfo = staffList.find(s => s.id === selectedStaff.id);
                        return (
                          <div key={selectedStaff.id} className="flex justify-between items-center bg-gray-800 p-2 rounded border border-gray-700">
                            <span className="text-xs font-bold text-white">{staffInfo?.first_name} {staffInfo?.last_name}</span>
                            <label className="flex items-center cursor-pointer">
                              <input 
                                type="checkbox" 
                                className="sr-only peer" 
                                checked={selectedStaff.is_paid} 
                                onChange={() => togglePaidStatus(selectedStaff.id)} 
                              />
                              <div className="w-9 h-5 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 relative"></div>
                              <span className={`ml-2 text-[10px] font-bold uppercase ${selectedStaff.is_paid ? 'text-emerald-400' : 'text-gray-500'}`}>
                                {selectedStaff.is_paid ? 'Paid' : 'Pending'}
                              </span>
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Real-time Math Display */}
                  {formData.installation_fee > 0 && formData.assigned_staff.length > 0 && (
                    <div className="mt-3 text-[10px] bg-orange-900/40 border border-orange-500/20 p-2 rounded text-orange-300 font-mono">
                      Math: ₱{formData.installation_fee} ÷ {formData.assigned_staff.length} staff = 
                      <span className="font-bold text-white ml-1">
                        ₱{(formData.installation_fee / formData.assigned_staff.length).toFixed(2)} each
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-blue-900/10 p-4 rounded-xl border border-blue-500/30 space-y-4">
                <div className="flex justify-between items-center border-b border-blue-500/30 pb-2">
                  <label className="block text-sm text-blue-400 uppercase font-bold">Router & Network Config</label>
                  <button type="button" onClick={handleGeneratePPPoE} className="text-xs bg-blue-600 hover:bg-blue-500 text-white px-3 py-1 rounded shadow transition-colors">🎲 Auto-Generate Password</button>
                </div>
                
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-gray-400 uppercase mb-1">PPPoE User</label>
                    <input type="text" name="pppoe_username" className={`w-full p-3 bg-gray-900 border ${errors.pppoe_username ? 'border-red-500' : 'border-gray-600'} rounded text-white text-sm focus:border-blue-500 outline-none`} value={formData.pppoe_username} onChange={handleChange} onBlur={handleBlur} />
                    {errors.pppoe_username && <p className="text-red-400 text-xs mt-1">{errors.pppoe_username}</p>}
                  </div>
                  <div>
                    <label className="block text-xs text-gray-400 uppercase mb-1">PPPoE Password</label>
                    <input type="text" name="pppoe_password" className={`w-full p-3 bg-gray-900 border ${errors.pppoe_password ? 'border-red-500' : 'border-gray-600'} rounded text-white text-sm focus:border-blue-500 outline-none`} value={formData.pppoe_password} onChange={handleChange} onBlur={handleBlur} />
                    {errors.pppoe_password && <p className="text-red-400 text-xs mt-1">{errors.pppoe_password}</p>}
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-gray-400 uppercase mb-1">Hardware Model</label>
                  <input type="text" name="router_model" placeholder="e.g. Huawei XPON" className="w-full p-3 bg-gray-900 border border-gray-600 rounded text-white text-sm focus:border-blue-500 outline-none" value={formData.router_model} onChange={handleChange} />
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  <div><label className="block text-[10px] text-gray-400 uppercase mb-1">Web UI User</label><input type="text" name="router_web_user" className="w-full p-3 bg-gray-900 border border-gray-600 rounded text-white text-sm focus:border-blue-500 outline-none" value={formData.router_web_user} onChange={handleChange} /></div>
                  <div><label className="block text-[10px] text-gray-400 uppercase mb-1">Web UI Pass</label><input type="text" name="router_web_pass" className="w-full p-3 bg-gray-900 border border-gray-600 rounded text-white text-sm focus:border-blue-500 outline-none" value={formData.router_web_pass} onChange={handleChange} /></div>
                  <div><label className="block text-[10px] text-gray-400 uppercase mb-1 text-emerald-400">LAN Gateway IP</label><input type="text" name="router_lan_ip" className="w-full p-3 bg-gray-900 border border-emerald-500/50 rounded text-white text-sm font-mono focus:border-emerald-500 outline-none" value={formData.router_lan_ip} onChange={handleChange} /></div>
                  
                  <div><label className="block text-xs text-gray-400 uppercase mb-1">MAC Address (Opt)</label><input type="text" name="modem_mac_address" className="w-full p-3 bg-gray-900 border border-gray-600 rounded text-white text-sm focus:border-blue-500 outline-none" value={formData.modem_mac_address} onChange={handleChange} /></div>
                  <div><label className="block text-xs text-gray-400 uppercase mb-1">Serial Num (Opt)</label><input type="text" name="modem_serial" className="w-full p-3 bg-gray-900 border border-gray-600 rounded text-white text-sm focus:border-blue-500 outline-none" value={formData.modem_serial} onChange={handleChange} /></div>
                </div>
              </div>

              <div className="bg-emerald-900/10 p-4 rounded-xl border border-emerald-500/30">
                <label className="block text-sm text-emerald-400 uppercase font-bold mb-2">Speed Plan</label>
                <select name="plan_id" className={`w-full p-4 bg-gray-900 border ${errors.plan_id ? 'border-red-500' : 'border-gray-600'} rounded text-white text-base mb-4`} value={formData.plan_id} onChange={handleChange} onBlur={handleBlur}>
                  <option value="">-- Select Plan --</option>
                  {plans.map(p => <option key={p.id} value={p.id}>{p.name} (₱{p.price})</option>)}
                </select>
                {errors.plan_id && <p className="text-red-400 text-xs mt-1">{errors.plan_id}</p>}

                <label className="block text-xs text-gray-400 uppercase mb-1">Monthly Due Day (1-31)</label>
                <input type="number" name="due_day" min="1" max="31" className={`w-full p-4 bg-gray-900 border ${errors.due_day ? 'border-red-500' : 'border-gray-600'} rounded text-white text-base`} value={formData.due_day} onChange={handleChange} onBlur={handleBlur} />
                {errors.due_day && <p className="text-red-400 text-xs mt-1">{errors.due_day}</p>}
              </div>
            </div>

            <div className="flex justify-between pt-8">
              <button onClick={handlePrev} className="text-gray-400 hover:text-white font-bold px-4 py-2">⬅️ Back</button>
              <button 
                onClick={handleSubmit} 
                disabled={!formData.pppoe_username || !formData.pppoe_password || !formData.plan_id || loading} 
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-8 py-3 rounded-xl font-black text-lg shadow-[0_0_15px_rgba(16,185,129,0.4)] disabled:opacity-50 transition-all"
              >
                {loading ? 'Executing Symphony...' : '⚡ Confirm & Activate'}
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: SUCCESS & CREDENTIALS */}
        {step === 4 && successData && (
          <div className="text-center py-4 animate-fadeIn">
            <div className="text-7xl mb-4">🎉</div>
            <h2 className="text-3xl font-black text-white mb-2">Installation Complete!</h2>
            <p className="text-gray-400 mb-6">Client profile and MikroTik secret have been created.</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-2xl mx-auto text-left">
              {/* Portal Login */}
              <div className="bg-gray-900 p-5 rounded-2xl border border-gray-700">
                <p className="text-center text-[10px] text-orange-400 font-bold uppercase tracking-widest mb-3">Portal Login</p>
                <div className="mb-2">
                  <label className="text-[9px] text-gray-500 uppercase">User</label>
                  <div className="text-lg font-mono text-white select-all">{successData.username}</div>
                </div>
                <div>
                  <label className="text-[9px] text-gray-500 uppercase">Pass</label>
                  <div className="text-lg font-mono text-white select-all">{successData.password}</div>
                </div>
              </div>

              {/* PPPoE Credentials */}
              <div className="bg-blue-900/20 p-5 rounded-2xl border border-blue-500/30">
                <p className="text-center text-[10px] text-blue-400 font-bold uppercase tracking-widest mb-3">Modem PPPoE</p>
                <div className="mb-2">
                  <label className="text-[9px] text-gray-500 uppercase">User</label>
                  <div className="text-lg font-mono text-white select-all">{successData.pppoe_user}</div>
                </div>
                <div>
                  <label className="text-[9px] text-gray-500 uppercase">Pass</label>
                  <div className="text-lg font-mono text-white select-all">{successData.pppoe_pass}</div>
                </div>
              </div>
            </div>

            <div className="mt-10 flex flex-col items-center gap-6">
              {/* Only show automation if credentials match the tech@XXXXX format */}
              {formData.router_web_user === 'tech' && /^tech@[0-9A-Fa-f]+$/i.test(formData.router_web_pass) ? (
                <div className="w-full max-w-xs space-y-3">
                  <div>
                    <label className="block text-[10px] text-gray-500 uppercase font-bold mb-1 text-center tracking-widest">Target Gateway</label>
                    <input 
                      type="text" 
                      className="w-full p-3 bg-gray-900 border border-gray-700 rounded-xl text-white text-center font-mono focus:border-emerald-500 outline-none transition-colors"
                      value={automation.gatewayInput}
                      onChange={e => setAutomation(prev => ({...prev, gatewayInput: e.target.value}))}
                    />
                  </div>
                  <button 
                    onClick={handleStartAutomation}
                    className="w-full bg-emerald-600 hover:bg-emerald-500 text-white px-10 py-4 rounded-2xl font-black text-xl shadow-xl flex items-center justify-center gap-3 transition-all transform hover:scale-105"
                  >
                    ⚡ Run Auto-Injection
                  </button>
                </div>
              ) : (
                <p className="text-gray-500 text-xs italic">Manual configuration required (Non-Tech credentials detected)</p>
              )}
              <button onClick={() => window.location.reload()} className="text-gray-400 hover:text-white font-bold transition-colors">➕ Register Another Client</button>
            </div>
          </div>
        )}

        {/* AUTOMATION MODAL / TERMINAL OVERLAY */}
        {automation.isOpen && (
          <div className="fixed inset-0 bg-black/95 z-[2000] flex flex-col p-6 overflow-hidden animate-fadeIn">
            <div className="flex justify-between items-center mb-6">
              <div>
                <h2 className="text-3xl font-black text-white">⚡ Virtual Technician Bridge</h2>
                <p className="text-gray-400">Gateway: {automation.selectedGateway || 'PENDING SELECTION'}</p>
              </div>
              <button onClick={() => { webviewRef.current = null; setAutomation(prev => ({...prev, isOpen: false, status: 'Idle', logs: []})); }} className="bg-red-600 hover:bg-red-700 text-white px-6 py-2 rounded-xl font-bold">ABORT INJECTION</button>
            </div>

            {automation.status === 'Running' && (
              <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-6 overflow-hidden">
                {/* TERMINAL LOGS */}
                <div className="lg:col-span-1 bg-black rounded-2xl border border-gray-700 p-4 flex flex-col font-mono text-xs overflow-hidden shadow-inner">
                  <div className="flex-1 overflow-y-auto space-y-1">
                    {automation.logs.map((log, i) => (
                      <p key={i} className={log.includes('✅') || log.includes('SUCCESS') ? 'text-emerald-400' : log.includes('❌') ? 'text-red-400' : 'text-blue-400'}>{log}</p>
                    ))}
                  </div>
                </div>

                {/* BROWSER VIEWPORT */}
                <div className="lg:col-span-2 bg-gray-900 rounded-2xl border border-gray-700 overflow-hidden relative shadow-2xl">
                  <webview 
                    key={automation.selectedGateway} // Force re-mount if gateway changes
                    ref={el => {
                      if (!el) return;
                      webviewRef.current = el;
                      // Re-attach listeners every time the element mounts
                      el.addEventListener('console-message', (e) => {
                        const msg = e.message;
                        const lName = formData.last_name ? formData.last_name.trim().replace(/\s+/g, '') : 'User';
                        if (msg === 'SUCCESS') {
                          addAutoLog('✅ Provisioning Success! Modem is rebooting.');
                          setAutomation(prev => ({ ...prev, status: 'Success' }));
                        } else if (msg === 'LOGGING_IN') addAutoLog('🤖 Attempting Tech Account Login...');
                        else if (msg === 'INJECTING_PPPOE') addAutoLog('🤖 Writing WAN/VLAN settings...');
                        else if (msg === 'ENABLING_REMOTE_ACCESS') addAutoLog('🤖 Enabling Remote Management...');
                        else if (msg === 'SWITCHING_TO_UNIFIED_WIFI') addAutoLog('🤖 Switching to Unified Wi-Fi tab...');
                        else if (msg === 'SWITCHING_TO_SPLIT_WIFI') addAutoLog('🤖 Switching to Split Wi-Fi tab...');
                        else if (msg === 'CONFIRMING_WIFI_POPUP') addAutoLog('🤖 Confirming Wi-Fi Settings Prompt...');
                        else if (msg === 'CONFIGURING_WIFI_UNIFIED') addAutoLog(`🤖 Configuring Unified Wi-Fi (${lName})...`);
                        else if (msg === 'CONFIGURING_WIFI_SPLIT') addAutoLog('🤖 Configuring Split Wi-Fi (2.4G & 5G)...');
                        else if (msg === 'CHANGING_LAN_IP') addAutoLog(`🤖 Securing new LAN Gateway: ${formData.router_lan_ip}...`);
                        else if (msg.startsWith('ROUTER_TOAST:')) addAutoLog(`⚠️ Modem: ${msg.replace('ROUTER_TOAST: ', '')}`);
                      });
                      el.addEventListener('did-finish-load', () => {
                        addAutoLog('🌐 Router Page Loaded. Running Ghost Injector...');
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
                <p className="text-gray-400 text-center max-w-lg">The modem has been fully configured. Access it later at <span className="text-blue-400 font-mono">{formData.router_lan_ip}</span>.</p>
                <button onClick={() => setAutomation(prev => ({...prev, isOpen: false, status: 'Idle'}))} className="bg-emerald-600 hover:bg-emerald-500 text-white px-12 py-4 rounded-2xl font-black text-xl shadow-lg transition-transform hover:scale-105">Finish Registration</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
