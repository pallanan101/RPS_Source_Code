import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, Alert, PermissionsAndroid, Platform } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import WifiManager from 'react-native-wifi-reborn';
import { WebView } from 'react-native-webview';
import TextRecognition from '@react-native-ml-kit/text-recognition';
import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

const API_URL = 'https://www.rps-mgmtools.online:16908/api';

export default function App() {
  // Auth State
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [hasPermissions, setHasPermissions] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [cameraRef, setCameraRef] = useState<any>(null);
  const [isScanning, setIsScanning] = useState(true);
  const [isProcessingImage, setIsProcessingImage] = useState(false);

  // Provisioning State
  const [scanData, setScanData] = useState({ ssid: '', wifiPass: '', mac: '', pon: '' });
  const [pppoeUser, setPppoeUser] = useState('');
  const [pppoePass, setPppoePass] = useState('');
  const [logs, setLogs] = useState<string[]>(['[SYSTEM] Ready to scan...']);
  
  // Phase Flags
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [wifiConnected, setWifiConnected] = useState(false);
  const [webViewUrl, setWebViewUrl] = useState<string | null>(null);
  const [generatedModemName, setGeneratedModemName] = useState('');
  const [webUser, setWebUser] = useState('');
  const [webPass, setWebPass] = useState('');
  const [provisioningSuccess, setProvisioningSuccess] = useState(false);
  const [lanSubnet, setLanSubnet] = useState<number>(254);

  const scrollViewRef = useRef<ScrollView>(null);

  const addLog = (msg: string) => {
    setLogs((prev) => [...prev, msg]);
  };

  // Check if already logged in on App Start
  useEffect(() => {
    const checkAuth = async () => {
      const token = await AsyncStorage.getItem('token');
      if (token) setIsLoggedIn(true);
    };
    checkAuth();
  }, []);

  // 1. Request Hardware Permissions on Mount
  useEffect(() => {
    const requestPermissions = async () => {
      let camGranted = cameraPermission?.granted;
      if (!camGranted) {
        const camRes = await requestCameraPermission();
        camGranted = camRes?.granted;
      }
      
      let locationStatus = 'denied';
      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          {
            title: 'Location Permission',
            message: 'RPS Provisioner needs location access to automatically connect to the Modem\'s Wi-Fi.',
            buttonPositive: 'Allow',
          }
        );
        locationStatus = granted === PermissionsAndroid.RESULTS.GRANTED ? 'granted' : 'denied';
      } else {
        locationStatus = 'granted';
      }

      setHasPermissions(locationStatus === 'granted' && !!camGranted);
    };

    requestPermissions();
  }, [cameraPermission]);

  // --- STABLE GOOGLE ML KIT TEXT RECOGNITION ---
  const takePictureAndScan = async () => {
    if (!cameraRef) return;
    try {
      setIsProcessingImage(true);
      addLog('📸 Snapping picture...');
      
      const photo = await cameraRef.takePictureAsync({ quality: 0.7 });
      addLog('🧠 Processing text with Google ML Kit...');
      
      const result = await TextRecognition.recognize(photo.uri);
      const fullText = result.text;
      
      let newMac = scanData.mac;
      let newPon = scanData.pon;
      let newSsid = scanData.ssid;
      let newPass = scanData.wifiPass;
      let updated = false;

      const macMatch = fullText.match(/MAC[\s:]*([A-Z0-9]{12}|(?:[A-Z0-9]{2}[:-]){5}[A-Z0-9]{2})/i);
      if (macMatch && !newMac) { newMac = macMatch[1].toUpperCase().replace(/O/g, '0'); updated = true; }

      const ponMatch = fullText.match(/(?:PON S\/N|PON|S\/N|SN|No)[\s:.-]*([A-Z0-9]{12,16})/i);
      if (ponMatch && !newPon) { newPon = ponMatch[1].toUpperCase().replace(/O/g, '0'); updated = true; }

      const ssidMatch = fullText.match(/SSID[\s:]*([^\n\r]+)/i);
      if (ssidMatch && !newSsid) { 
        let extracted = ssidMatch[1].trim();
        // Cut off if OCR accidentally merged two labels onto the same line
        const cutoff = extracted.search(/\s+(?:Wi-Fi|MAC|PON|WLAN|Password)/i);
        if (cutoff !== -1) extracted = extracted.substring(0, cutoff);
        // Fix OCR mistake: replace stray spaces with underscores (e.g. "GFiber 86509" -> "GFiber_86509")
        newSsid = extracted.replace(/[\s_]+/g, '_'); 
        updated = true; 
      }

      const passMatch = fullText.match(/(?:Wi-Fi KEY|WLAN Key|WIFI Key)[\s:]*([^\n\r]+)/i) || fullText.match(/(?:Password|Key)[\s:]*([^\n\r]+)/i);
      if (passMatch && !newPass) { 
        let extracted = passMatch[1].trim();
        const cutoff = extracted.search(/\s+(?:SSID|MAC|PON|S\/N)/i);
        if (cutoff !== -1) extracted = extracted.substring(0, cutoff);
        // Remove stray spaces and convert 'O' to '0' for hex passwords
        newPass = extracted.replace(/\s+/g, '').replace(/O/gi, '0'); 
        updated = true; 
      }

      if (updated) {
        setScanData({ ssid: newSsid, wifiPass: newPass, mac: newMac, pon: newPon });
        if (newMac && newPon) {
           setIsScanning(false);
           addLog('✅ Full Hardware Data Extracted Successfully!');
        } else {
           addLog('⚠️ Partial data found. Tap to scan again, or fill manually.');
        }
      } else {
        addLog('❌ No router details detected in image. Try again.');
      }
    } catch (err) {
      addLog('❌ Error analyzing image.');
    } finally {
      setIsProcessingImage(false);
    }
  };

  // --- AUTHENTICATION ---
  const handleLogin = async () => {
    if (!username || !password) {
      Alert.alert('Error', 'Please enter username and password');
      return;
    }
    try {
      setIsLoggingIn(true);
      const response = await axios.post(`${API_URL}/auth/login`, { username, password });
      const { token, role } = response.data;
      if (role === 'admin' || role === 'tech') {
        await AsyncStorage.setItem('token', token);
        setIsLoggedIn(true);
      } else {
        Alert.alert('Access Denied', 'Only Admins and Techs can use this tool.');
      }
    } catch (error: any) {
      Alert.alert('Login Failed', error.response?.data?.error || 'Cannot connect to server.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  // --- PROVISIONING EXECUTION ---
  const startProvisioning = async () => {
    if (!scanData.pon || !scanData.mac || !scanData.ssid || !scanData.wifiPass) {
      Alert.alert('Missing Data', 'Please scan or fill out all Router details first.');
      return;
    }

    // Generate random subnet (13-250) for the new LAN IP
    const newSubnet = Math.floor(Math.random() * (250 - 13 + 1)) + 13;
    setLanSubnet(newSubnet);
    setIsProvisioning(true);
    addLog('🚀 Starting automated provisioning...');

    try {
      // STEP 1: Encode Modem in Node.js Backend
      addLog('☁️ Encoding Modem in RPS Backend...');
      const token = await AsyncStorage.getItem('token');
      const res = await axios.post(`${API_URL}/network/encode-modem`, 
        { 
          model: 'GLOBE', 
          web_username: 'tech', 
          web_password: `tech@${scanData.mac.slice(0, 2).toUpperCase()}${scanData.pon.slice(-3).toUpperCase()}`, 
          mikrotik_id: 1 
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      const fetchedUser = res.data.modem.pppoe_username;
      const fetchedPass = res.data.modem.pppoe_password;
      const hwName = res.data.modem.name;
      setPppoeUser(fetchedUser);
      setPppoePass(fetchedPass);
      setGeneratedModemName(hwName);
      setWebUser(res.data.modem.web_username);
      setWebPass(res.data.modem.web_password);
      addLog(`✅ Registered as: ${hwName}`);
      addLog(`✅ Received PPPoE: ${fetchedUser}`);

      // STEP 2: The Wi-Fi Hop
      addLog(`📡 Searching for Modem Wi-Fi: "${scanData.ssid}"...`);
      try {
        await WifiManager.connectToProtectedSSID(scanData.ssid, scanData.wifiPass, false, false);
      } catch (wifiErr: any) {
        addLog(`❌ Wi-Fi Connection Failed: ${wifiErr.message || wifiErr}`);
        addLog(`⚠️ Hint: Make sure the router is fully booted and broadcasting "${scanData.ssid}".`);
        throw wifiErr; // Stop provisioning here
      }
      
      setWifiConnected(true);
      addLog('✅ Wi-Fi Connected! Waiting 5s for DHCP IP assignment...');
      
      // Give the router 5 seconds to assign an IP address to the phone (2s is often too fast)
      setTimeout(() => {
        addLog('🌐 Loading Router Admin Page (192.168.254.254)...');
        setWebViewUrl('http://192.168.254.254');
      }, 5000);

    } catch (err: any) {
      addLog(`❌ Provisioning Halted: ${err.message || err}`);
      setIsProvisioning(false);
    }
  };

  // --- THE GHOST INJECTOR SCRIPT ---
  const getInjectionScript = () => {
    const firstTwoMac = scanData.mac.slice(0, 2).toUpperCase();
    const lastThreePon = scanData.pon.slice(-3).toUpperCase();
    const techPass = `tech@${firstTwoMac}${lastThreePon}`;
    const techPassLower = `tech@${firstTwoMac.toLowerCase()}${lastThreePon.toLowerCase()}`;

    return `
      (function() {
        if (window.injectionStarted) return;
        window.injectionStarted = true;
        window.ReactNativeWebView.postMessage('DEBUG: Injector Script Successfully Loaded.');

        // Helper: Bypasses Vue.js Virtual DOM to force input recognition
        var setVal = function(selector, val) {
            var el = document.querySelector(selector);
            if(!el) {
                window.ReactNativeWebView.postMessage('DEBUG: Could not find ' + selector);
                return false;
            }
            
            el.focus();
            
            // Try execCommand first (perfectly simulates physical typing for React/Vue)
            if (typeof el.select === 'function') el.select();
            var success = false;
            try { success = document.execCommand('insertText', false, val); } catch(e) {}
            
            if (!success) {
                var nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
                if (nativeInputValueSetter) {
                    nativeInputValueSetter.call(el, val);
                } else {
                    el.value = val;
                }
            }
            
            // Vue internal trackers bypass
            if (el._value !== undefined) el._value = val;
            
            el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
            el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
            el.blur();
            return true;
        };

        // The State Machine: Checks the DOM every 1.5 seconds and executes the next phase
        var tickCount = 0;
        window.passToUse = window.passToUse || '${techPass}';

        var injectorInterval = setInterval(function() {
            try {
                tickCount++;
                if (!window.pageLoadReported) {
                    window.ReactNativeWebView.postMessage('ROUTER_PAGE_LOADED');
                    window.pageLoadReported = true;
                }

                // --- ERROR TOAST SCRAPER ---
                var toast = document.querySelector('.el-message__content');
                if (toast && toast.innerText && toast.innerText !== window.lastToast) {
                    window.lastToast = toast.innerText;
                    window.ReactNativeWebView.postMessage('⚠️ Router: ' + toast.innerText);
                    
                    // Smart Fallback: If uppercase password failed, try lowercase!
                    var errTxt = toast.innerText.toLowerCase();
                    if (errTxt.includes('password') || errTxt.includes('username') || errTxt.includes('incorrect') || errTxt.includes('fail')) {
                        if (window.passToUse === '${techPass}') {
                            window.ReactNativeWebView.postMessage('DEBUG: 🔄 Router rejected uppercase. Trying lowercase password...');
                            window.passToUse = '${techPassLower}';
                            window.isLoggingInFlag = false; // Reset flag so it logs the new attempt
                    window.loginClicked = false;
                            window.hasTyped = false;
                        }
                    }
                }

                // --- URL ROUTING MONITOR ---
                var urlHash = window.location.hash;
                if (urlHash !== window.lastUrlHash) {
                    window.ReactNativeWebView.postMessage('DEBUG: Navigated to ' + urlHash);
                    window.lastUrlHash = urlHash;
                }
                
                if (tickCount % 4 === 0) {
                    window.ReactNativeWebView.postMessage('DEBUG: Heartbeat tick ' + tickCount + ' | Current Hash: ' + (urlHash || 'none'));
                }

                // --- PHASE 1: LOGIN ---
                var loginBtn = document.querySelector('[data-id="index-btn-login.loginWaitTime"]');
                var userField = document.querySelector('[data-id="index-username"]');
                
                // Keep trying as long as the login page is visible
                if (document.querySelector('.login-main') || (loginBtn && userField)) {
                    // Stop clicking if Vue is currently processing the login request
                    if (loginBtn && loginBtn.classList.contains('is-loading')) return;

                    if (!window.isLoggingInFlag) {
                        window.ReactNativeWebView.postMessage('LOGGING_IN');
                        window.ReactNativeWebView.postMessage('DEBUG: Injecting -> User: tech | Pass: ' + window.passToUse);
                        window.isLoggingInFlag = true;
                        window.loginAttempt = 0;
                        window.hasTyped = false;
                        window.loginClicked = false;
                    }
                    
                    // STEP 1: Type values and wait for Vue to process it
                    if (!window.hasTyped) {
                        setVal('[data-id="index-username"]', 'tech');
                        setVal('[data-id="index-password"]', window.passToUse);
                        
                        var passField = document.querySelector('[data-id="index-password"]');
                        if (passField) {
                            passField.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
                        }
                        
                        window.hasTyped = true;
                        window.ReactNativeWebView.postMessage('DEBUG: Inputs filled. Giving Vue time to process...');
                        return; // Exit this tick! Let Vue re-render the button.
                    }
                    
                    // If we already clicked, wait patiently for the redirect!
                    if (window.loginClicked) {
                        window.ReactNativeWebView.postMessage('DEBUG: Waiting for router to redirect...');
                        return;
                    }
                    
                    window.loginAttempt++;

                    // STEP 2: Click the button (on the next tick)
                    if (loginBtn) {
                        if (!loginBtn.disabled && !loginBtn.classList.contains('is-disabled')) {
                            // Vue has accepted the inputs natively!
                            var innerSpan = loginBtn.querySelector('span');
                            if (innerSpan) innerSpan.click();
                            loginBtn.click();
                        } else {
                            // Vue still thinks form is invalid, forcing the click
                            loginBtn.removeAttribute('disabled');
                            loginBtn.classList.remove('is-disabled');
                            
                            var innerSpan = loginBtn.querySelector('span');
                            if (innerSpan) innerSpan.click();
                            loginBtn.click();
                        }
                        
                        window.loginClicked = true;
                        // Allow a retry if it doesn't navigate within 3 seconds
                        setTimeout(function() { window.loginClicked = false; window.hasTyped = false; }, 3000);
                    } else {
                        window.ReactNativeWebView.postMessage('DEBUG: Login button not found yet.');
                    }
                    
                    return;
                }

                // --- PHASE 2: NAVIGATE TO WAN ---
                if (!window.hasConfiguredWan && !window.location.hash.includes('internet')) {
                    if (!document.querySelector('.login-main')) {
                        if (!window.navigatedToWan) {
                            window.ReactNativeWebView.postMessage('DEBUG: Navigating to WAN settings...');
                            window.navigatedToWan = true;
                            // Let the dashboard settle its session before jumping
                            setTimeout(function() {
                                window.location.hash = '/mobile/network_m/internet_m';
                            }, 1500);
                        }
                    }
                    return;
                }

                // --- PHASE 3: CONFIGURE WAN ---
                if (window.location.hash.includes('internet') && !window.hasConfiguredWan) {
                    // First, ensure PPPoE mode is selected so the fields actually render!
                    var pppoeRadio = document.querySelector('input[value="PPPoE"]');
                    if (pppoeRadio && !pppoeRadio.checked) {
                        window.ReactNativeWebView.postMessage('DEBUG: Switching ISP Type to PPPoE...');
                        pppoeRadio.click();
                        var pppoeLabel = pppoeRadio.closest('label');
                        if (pppoeLabel) pppoeLabel.click(); // Element-UI fallback
                        return; // Exit this tick to let Vue render the text boxes!
                    }

                    var saveInternetBtn = document.querySelector('[data-id="internet-btn-tips.save"]');
                    var pppoeUserField = document.querySelector('[data-id="internet-UserName"]');
                    
                    if (pppoeUserField) {
                        if (!window.isInjectingWanFlag) {
                            window.ReactNativeWebView.postMessage('INJECTING_PPPOE');
                            window.isInjectingWanFlag = true;
                        }
                        
                        setVal('[data-id="internet-UserName"]', '${pppoeUser}');
                        setVal('[data-id="internet-PassWord"]', '${pppoePass}');
                        setVal('[data-id="internet-VLANID"]', '1030');
                        
                        if (saveInternetBtn && pppoeUserField.value === '${pppoeUser}') {
                            saveInternetBtn.click();
                            window.hasConfiguredWan = true;
                            setTimeout(function() { window.location.hash = '/mobile/accessControl_m'; }, 3000);
                        }
                    }
                    return;
                }

                // --- PHASE 4: ACCESS CONTROL ---
                if (window.location.hash.includes('accessControl') && !window.hasConfiguredAccess) {
                    if (!window.isInjectingAccessFlag) {
                         window.ReactNativeWebView.postMessage('ENABLING_REMOTE_ACCESS');
                         window.isInjectingAccessFlag = true;
                    }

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
                                        if (btn) {
                                            btn.click();
                                            window.isEditingAccess = true;
                                        }
                                    } else {
                                        // Already ON, move to next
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
                        window.hasConfiguredAccess = true;
                        setTimeout(function() {
                            window.location.hash = '/mobile/dhcpv4_m';
                        }, 1500);
                    }
                }

                // --- PHASE 5: CHANGE LAN IP (THE GRAND FINALE) ---
                if (window.location.hash.includes('dhcpv4') && !window.hasConfiguredLan) {
                    var saveLanBtn = document.querySelector('[data-id="dhcpv4-btn-tips.save"]');
                    var ipField = document.querySelector('[data-id="dhcpv4-IP"]');
                    
                    if (ipField) {
                        if (!window.isInjectingLanFlag) {
                            window.ReactNativeWebView.postMessage('CHANGING_LAN_IP');
                            window.isInjectingLanFlag = true;
                        }
                        
                        setVal('[data-id="dhcpv4-IP"]', '192.168.${lanSubnet}.1');
                        setVal('[data-id="dhcpv4-ipBegin"]', '192.168.${lanSubnet}.10');
                        setVal('[data-id="dhcpv4-ipEnd"]', '192.168.${lanSubnet}.240');
                        setVal('[data-id="dhcpv4-firstDNS"]', '192.168.${lanSubnet}.1');
                        setVal('[data-id="dhcpv4-secDNS"]', '8.8.8.8');
                        
                        if (saveLanBtn && ipField.value === '192.168.${lanSubnet}.1') {
                            window.hasConfiguredLan = true;
                            clearInterval(injectorInterval);
                            
                            saveLanBtn.click();
                            window.ReactNativeWebView.postMessage('WAITING_FOR_REBOOT');
                            setTimeout(function() { window.ReactNativeWebView.postMessage('SUCCESS'); }, 5000);
                        }
                    }
                }
            } catch(e) {
                window.ReactNativeWebView.postMessage('ERROR: ' + e.message);
            }
        }, 1500);
      })();
      true;
    `;
  };

  if (!hasPermissions) {
    return (
      <View style={styles.container}>
        <Text style={{color: 'white', textAlign: 'center'}}>Requesting Camera and Location permissions...</Text>
      </View>
    );
  }

  if (!isLoggedIn) {
    return (
      <View style={styles.container}>
        <View style={styles.loginBox}>
          <Text style={styles.title}>RPS Provisioner</Text>
          <Text style={{color: '#9ca3af', marginBottom: 20, textAlign: 'center'}}>Tech Login</Text>
          
          <TextInput 
            style={styles.input} 
            placeholder="Username" 
            placeholderTextColor="#6b7280" 
            value={username} 
            onChangeText={setUsername} 
            autoCapitalize="none" 
          />
          <TextInput 
            style={[styles.input, {marginTop: 12}]} 
            placeholder="Password" 
            placeholderTextColor="#6b7280" 
            secureTextEntry 
            value={password} 
            onChangeText={setPassword} 
          />
          <TouchableOpacity style={styles.actionBtn} onPress={handleLogin} disabled={isLoggingIn}>
            {isLoggingIn ? <ActivityIndicator color="#fff" /> : <Text style={styles.actionBtnText}>Sign In</Text>}
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={{flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 10}}>
        <Text style={[styles.title, {marginBottom: 0}]}>RPS Auto-Provisioner</Text>
        <TouchableOpacity onPress={async () => { await AsyncStorage.removeItem('token'); setIsLoggedIn(false); }}>
          <Text style={{color: '#ef4444', fontWeight: 'bold'}}>Logout</Text>
        </TouchableOpacity>
      </View>

      {/* Top Half: Camera Scanner */}
      <View style={[styles.cameraContainer, !isScanning && { height: 100 }]}>
        {isScanning ? (
          <CameraView style={StyleSheet.absoluteFill} facing="back" ref={ref => setCameraRef(ref)} />
        ) : (
          <View style={[StyleSheet.absoluteFill, {backgroundColor: '#064e3b', justifyContent: 'center', alignItems: 'center'}]}>
            <Text style={{color: '#34d399', fontSize: 24, fontWeight: 'bold'}}>✅ Target Locked</Text>
          </View>
        )}
        {isScanning && (
        <View pointerEvents="none" style={styles.overlay}>
          <View style={styles.scanBox} />
        </View>
        )}
        <TouchableOpacity activeOpacity={0.8} onPress={isScanning ? takePictureAndScan : () => setIsScanning(true)} style={styles.captureBtn} disabled={isProcessingImage}>
          <Text style={styles.captureBtnText}>{isProcessingImage ? 'Analyzing...' : isScanning ? '📸 Capture & Read' : 'Rescan Sticker'}</Text>
        </TouchableOpacity>
      </View>

      {/* Bottom Half: Details & Action */}
      <View style={styles.detailsContainer}>
        <View style={styles.row}>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>SSID</Text>
            <TextInput style={styles.input} value={scanData.ssid} onChangeText={(t) => setScanData({...scanData, ssid: t})} placeholder="Scanned SSID" placeholderTextColor="#6b7280" />
          </View>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Wi-Fi Password</Text>
            <TextInput style={styles.input} value={scanData.wifiPass} onChangeText={(t) => setScanData({...scanData, wifiPass: t})} placeholder="Scanned Password" placeholderTextColor="#6b7280" />
          </View>
        </View>

        <View style={styles.row}>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>MAC Address</Text>
            <TextInput style={styles.input} value={scanData.mac} onChangeText={(t) => setScanData({...scanData, mac: t})} placeholder="Scanned MAC" placeholderTextColor="#6b7280" />
          </View>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>PON S/N</Text>
            <TextInput style={styles.input} value={scanData.pon} onChangeText={(t) => setScanData({...scanData, pon: t})} placeholder="Scanned PON S/N" placeholderTextColor="#6b7280" />
          </View>
        </View>

        {!provisioningSuccess ? (
          <TouchableOpacity style={[styles.actionBtn, isProvisioning && {opacity: 0.7}]} onPress={startProvisioning} disabled={isProvisioning}>
            {isProvisioning ? <ActivityIndicator color="#fff" /> : <Text style={styles.actionBtnText}>⚡ Connect & Provision</Text>}
          </TouchableOpacity>
        ) : (
          <View style={styles.successBox}>
            <Text style={styles.successBoxTitle}>🎉 Provisioning Complete!</Text>
            <Text style={styles.successBoxSub}>Please write this on the modem sticker:</Text>
            <Text style={styles.genText}>Name: <Text style={{color: '#fff'}}>{generatedModemName}</Text></Text>
            <Text style={styles.genText}>Web User: <Text style={{color: '#fff'}}>{webUser}</Text></Text>
            <Text style={styles.genText}>Web Pass: <Text style={{color: '#fff'}}>{webPass}</Text></Text>
            <Text style={styles.genText}>PPPoE User: <Text style={{color: '#fff'}}>{pppoeUser}</Text></Text>
            <Text style={styles.genText}>PPPoE Pass: <Text style={{color: '#fde047', fontWeight: 'bold'}}>{pppoePass}</Text></Text>
            <Text style={styles.genText}>Gateway IP: <Text style={{color: '#fde047', fontWeight: 'bold'}}>192.168.{lanSubnet}.1</Text></Text>
            <TouchableOpacity style={[styles.actionBtn, {marginTop: 15, backgroundColor: '#3b82f6'}]} onPress={() => {
              setProvisioningSuccess(false);
              setScanData({ ssid: '', wifiPass: '', mac: '', pon: '' });
              setWebUser('');
              setWebPass('');
              setIsScanning(true);
              setLogs(['[SYSTEM] Ready for next modem...']);
            }}>
              <Text style={styles.actionBtnText}>Scan Next Modem</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Execution Logs Terminal */}
        <View style={styles.terminal}>
          <Text style={styles.terminalHeader}>Execution Logs</Text>
          <ScrollView ref={scrollViewRef} onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}>
            {logs.map((log, i) => (
              <Text key={i} style={{ color: log.includes('❌') ? '#ef4444' : log.includes('✅') ? '#10b981' : '#3b82f6', fontSize: 12, marginBottom: 2 }}>{log}</Text>
            ))}
          </ScrollView>
        </View>

        {/* The Automated Browser (Robot) */}
        {webViewUrl && (
          <View style={styles.browserBox}>
            <WebView 
              source={{ uri: webViewUrl }}
              injectedJavaScript={getInjectionScript()}
              onError={(syntheticEvent) => {
                const { nativeEvent } = syntheticEvent;
                addLog(`❌ Browser Connection Error: ${nativeEvent.description} (${nativeEvent.code})`);
                addLog(`⚠️ Hint: Phone might not have received an IP address yet. Check Wi-Fi settings.`);
              }}
              onHttpError={(syntheticEvent) => {
                const { nativeEvent } = syntheticEvent;
                addLog(`❌ Router HTTP Error: Code ${nativeEvent.statusCode}`);
              }}
              onMessage={(event: any) => {
                const msg = event.nativeEvent.data;
                if (msg === 'SUCCESS') {
                  addLog('✅ Config saved to Router Memory!');
                  addLog('🎉 PROVISIONING COMPLETE!');
                  setIsProvisioning(false);
                  setProvisioningSuccess(true);
                } else if (msg === 'ROUTER_PAGE_LOADED') {
                  addLog('🌐 Router Admin Page Loaded...');
                } else if (msg === 'LOGGING_IN') {
                  addLog('🤖 Injector: Bypassing Router Login Page...');
                } else if (msg === 'INJECTING_PPPOE') {
                  addLog('🤖 Injector: Writing PPPoE & VLAN settings...');
                } else if (msg === 'ENABLING_REMOTE_ACCESS') {
                  addLog('🤖 Injector: Enabling Remote Web Access...');
                } else if (msg === 'CHANGING_LAN_IP') {
                  addLog(`🤖 Injector: Securing new LAN IP (192.168.${lanSubnet}.1)...`);
                } else if (msg === 'WAITING_FOR_REBOOT') {
                  addLog('🤖 Injector: LAN saved. Waiting 5s for router to restart network...');
                } else if (msg.startsWith('DEBUG:')) {
                  addLog('🕵️ ' + msg.replace('DEBUG: ', ''));
                } else {
                  addLog(`⚠️ Injector: ${msg}`);
                }
              }}
            />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#111827',
    paddingTop: 50,
  },
  title: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 10,
  },
  loginBox: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  cameraContainer: {
    height: 300,
    marginHorizontal: 16,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#000',
    position: 'relative'
  },
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  scanBox: {
    width: 250,
    height: 120,
    borderWidth: 2,
    borderColor: '#3b82f6',
    borderRadius: 8,
    backgroundColor: 'transparent',
  },
  detailsContainer: {
    flex: 1,
    padding: 16,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  inputGroup: {
    width: '48%',
  },
  label: {
    color: '#9ca3af',
    fontSize: 12,
    marginBottom: 4,
    fontWeight: '600',
  },
  input: {
    backgroundColor: '#1f2937',
    color: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#374151',
    fontSize: 14,
  },
  actionBtn: {
    backgroundColor: '#10b981',
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
  },
  actionBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  terminal: { 
    backgroundColor: '#000', 
    padding: 12, 
    borderRadius: 8, 
    marginTop: 20, 
    flex: 1,
    minHeight: 120,
    borderWidth: 1, 
    borderColor: '#374151' 
  },
  terminalHeader: { 
    color: '#9ca3af', 
    fontSize: 10, 
    fontWeight: 'bold', 
    textTransform: 'uppercase', 
    marginBottom: 8, 
    borderBottomWidth: 1, 
    borderBottomColor: '#374151', 
    paddingBottom: 4 
  },
  captureBtn: { 
    position: 'absolute', 
    bottom: 20, 
    alignSelf: 'center', 
    backgroundColor: '#3b82f6', 
    paddingHorizontal: 24, 
    paddingVertical: 12, 
    borderRadius: 30, 
    shadowColor: '#000', 
    shadowOffset: {width: 0, height: 4}, 
    shadowOpacity: 0.4, 
    shadowRadius: 5, 
    elevation: 8 
  },
  captureBtnText: { 
    color: '#fff', 
    fontWeight: '900', 
    fontSize: 16 
  },
  successBox: {
    marginTop: 16,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)'
  },
  successBoxTitle: {
    color: '#34d399',
    fontWeight: 'bold',
    fontSize: 18,
    marginBottom: 4
  },
  successBoxSub: {
    color: '#9ca3af',
    fontSize: 12,
    marginBottom: 12
  },
  genText: {
    color: '#9ca3af',
    fontSize: 14,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginBottom: 4
  },
  browserBox: {
    height: 140,
    marginTop: 16,
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#374151',
  }
});
