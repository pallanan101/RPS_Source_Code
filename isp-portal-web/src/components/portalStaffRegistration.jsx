import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

export default function StaffRegistration() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successData, setSuccessData] = useState(null);

  // --- DATA LISTS ---
  const [naps, setNaps] = useState([]);
  const [portData, setPortData] = useState([]);
  const [modems, setModems] = useState([]);
  const [plans, setPlans] = useState([]);
  const [staffList, setStaffList] = useState([]); 

  // --- FORM STATE ---
  const [formData, setFormData] = useState({
    first_name: '', last_name: '', phone: '', address: '',
    fb_handle: '', messenger_handle: '',
    auto_generate_credentials: true,
    portal_username: '', portal_password: '', confirm_password: '',
    nap_id: '', port_number: '',
    pppoe_username: '', plan_id: '', due_day: new Date().getDate(),
    installation_fee: '', assigned_staff: [] 
  });
  const [errors, setErrors] = useState({});

  const getToken = () => localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${getToken()}` };

  // --- FETCH INITIAL DATA ---
  useEffect(() => {
    const fetchPrerequisites = async () => {
      try {
        const [napsRes, modemsRes, plansRes, staffRes] = await Promise.all([
          axios.get('https://www.rps-mgmtools.online:16908/api/network/naps', { headers }),
          axios.get('https://www.rps-mgmtools.online:16908/api/clients/available-modems', { headers }),
          axios.get('https://www.rps-mgmtools.online:16908/api/clients/plans', { headers }),
          axios.get('https://www.rps-mgmtools.online:16908/api/staff', { headers }) 
        ]);
        setNaps(napsRes.data);
        setModems(modemsRes.data);
        setPlans(plansRes.data);
        setStaffList(staffRes.data);
      } catch (err) {
        setError('Failed to load initial data. You may need to ask HQ to update your access permissions.');
      }
    };
    fetchPrerequisites();
  }, []);

  // --- VALIDATION LOGIC ---
  const validateField = useCallback((name, value) => {
    const safeValue = value !== undefined && value !== null ? String(value) : '';
    switch (name) {
      case 'first_name': case 'last_name': case 'address': case 'phone':
        return !safeValue.trim() ? `${name.replace('_', ' ')} is required.` : '';
      case 'plan_id': case 'nap_id': case 'pppoe_username':
        return !safeValue ? 'This field is required.' : '';
      case 'port_number':
        return !safeValue || Number(safeValue) < 1 ? 'Port must be a positive number.' : '';
      case 'due_day':
        return !safeValue || Number(safeValue) < 1 || Number(safeValue) > 31 ? 'Due day must be between 1 and 31.' : '';
      case 'portal_username':
        return !formData.auto_generate_credentials && !safeValue.trim() ? 'Portal username is required.' : '';
      case 'portal_password':
        return !formData.auto_generate_credentials && !safeValue.trim() ? 'Portal password is required.' : '';
      case 'confirm_password':
        return !formData.auto_generate_credentials && safeValue !== formData.portal_password ? 'Passwords do not match.' : '';
      default: return '';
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

  // --- FETCH PORTS ---
  useEffect(() => {
    if (!formData.nap_id) {
      setPortData([]);
      return;
    }
    axios.get(`https://www.rps-mgmtools.online:16908/api/network/naps/${formData.nap_id}/ports`, { headers })
      .then(res => setPortData(res.data))
      .catch(() => console.error('Failed to load ports'));
  }, [formData.nap_id]);

  const handleNext = () => setStep(prev => prev + 1);
  const handlePrev = () => setStep(prev => prev - 1);

  const toggleStaff = (id) => {
    setFormData(prev => {
      const exists = prev.assigned_staff.find(s => s.id === id);
      if (exists) return { ...prev, assigned_staff: prev.assigned_staff.filter(s => s.id !== id) };
      return { ...prev, assigned_staff: [...prev.assigned_staff, { id, is_paid: false }] };
    });
  };

  const togglePaidStatus = (id) => {
    setFormData(prev => ({
      ...prev, assigned_staff: prev.assigned_staff.map(s => s.id === id ? { ...s, is_paid: !s.is_paid } : s)
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!runValidation()) return setError('Validation failed. Check required fields.');

    setLoading(true);
    setError('');
    try {
      const payload = {
        first_name: formData.first_name, last_name: formData.last_name,
        phone: formData.phone, address: formData.address,
        nap_id: parseInt(formData.nap_id), port_number: parseInt(formData.port_number),
        pppoe_username: formData.pppoe_username, plan_id: parseInt(formData.plan_id),
        due_day: parseInt(formData.due_day),
        auto_generate_credentials: formData.auto_generate_credentials,
        assigned_staff: formData.assigned_staff
      };

      if (!formData.auto_generate_credentials) {
        payload.portal_username = formData.portal_username;
        payload.portal_password = formData.portal_password;
      }

      if (formData.installation_fee && parseFloat(formData.installation_fee) > 0) {
        payload.installation_fee = parseFloat(formData.installation_fee);
      }

      const res = await axios.post('https://www.rps-mgmtools.online:16908/api/clients/register', payload, { headers });
      setSuccessData(res.data.portal_access);
      setStep(4); 
    } catch (err) {
      setError(err.response?.data?.error || 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const renderPortGrid = () => {
    const selectedNap = naps.find(n => n.id === parseInt(formData.nap_id));
    if (!selectedNap) return null;
    const usedPorts = {};
    portData.forEach(client => { usedPorts[client.port_number] = client; });

    return (
      <div className="mt-4">
        <h4 className="text-sm text-gray-400 font-bold mb-2">Select Physical Port</h4>
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-3">
          {Array.from({ length: selectedNap.total_ports }, (_, i) => {
            const portNum = i + 1;
            const isUsed = !!usedPorts[portNum];
            const isSelected = formData.port_number === portNum;

            return (
              <div key={portNum} onClick={() => { if (!isUsed) setFormData(prev => ({ ...prev, port_number: portNum })); }}
                className={`p-3 border-2 rounded-xl text-center transition-all ${isUsed ? 'border-red-500/30 bg-red-900/10 cursor-not-allowed opacity-50' : isSelected ? 'border-blue-500 bg-blue-600/20 cursor-pointer scale-105 shadow-[0_0_10px_rgba(59,130,246,0.5)]' : 'border-emerald-500/30 bg-emerald-900/10 cursor-pointer hover:bg-emerald-800/30'}`}>
                <p className={`text-[10px] font-black mb-1 ${isUsed ? 'text-red-400' : 'text-emerald-400'}`}>P{portNum}</p>
                <p className="text-xs text-white font-medium truncate">{isUsed ? 'IN USE' : isSelected ? 'SELECTED' : 'FREE'}</p>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 font-sans p-6 pb-20">
      {/* Header with Back Button */}
      <div className="max-w-6xl mx-auto mb-8 flex items-center justify-between">
        <button onClick={() => navigate('/staff-dashboard')} className="text-gray-400 hover:text-white font-bold transition-colors flex items-center gap-2">
          ⬅️ Back to Dashboard
        </button>
      </div>

      <div className="max-w-6xl mx-auto mb-8 text-center">
        <h2 className="text-4xl font-bold text-white mb-6">🚀 New Client Installation</h2>
        <div className="flex justify-center items-center gap-2 max-w-md mx-auto">
          {[1, 2, 3].map(num => (
             <div key={num} className="flex items-center">
               <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-base ${step >= num ? 'bg-blue-600 text-white' : 'bg-gray-700 text-gray-400'}`}>{num}</div>
               {num < 3 && <div className={`w-16 h-1 mx-2 rounded ${step > num ? 'bg-blue-600' : 'bg-gray-700'}`}></div>}
             </div>
          ))}
        </div>
      </div>

      <div className="max-w-6xl mx-auto bg-gray-800 border border-gray-700 rounded-2xl shadow-2xl p-8 relative min-h-100">
        {error && <div className="bg-red-900/50 border border-red-500 text-red-400 p-3 rounded mb-6 text-sm font-bold">{error}</div>}

        {/* STEP 1: PERSONAL DETAILS */}
        {step === 1 && (
          <div className="space-y-6">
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
                <div className="w-11 h-6 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600 relative"></div>
                <span className="ml-3 text-base font-medium text-gray-300">Auto-Generate Portal Login (Recommended)</span>
              </label>
              
              {!formData.auto_generate_credentials && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-2 p-3 bg-gray-800 rounded border border-orange-500/30">
                  <div>
                    <label className="block text-xs text-orange-400 uppercase mb-1">Manual Username</label>
                    <input type="text" name="portal_username" className="w-full p-3 bg-gray-900 border border-gray-600 rounded text-white" value={formData.portal_username} onChange={handleChange} onBlur={handleBlur} />
                  </div>
                  <div>
                    <label className="block text-xs text-orange-400 uppercase mb-1">Manual Password</label>
                    <input type="text" name="portal_password" className="w-full p-3 bg-gray-900 border border-gray-600 rounded text-white" value={formData.portal_password} onChange={handleChange} onBlur={handleBlur} />
                  </div>
                  <div>
                    <label className="block text-xs text-orange-400 uppercase mb-1">Confirm Password</label>
                    <input type="text" name="confirm_password" className="w-full p-3 bg-gray-900 border border-gray-600 rounded text-white" value={formData.confirm_password} onChange={handleChange} onBlur={handleBlur} />
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-4">
              <button onClick={handleNext} disabled={!formData.first_name || !formData.last_name || !formData.phone || !formData.address} className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-3 rounded font-bold transition-all disabled:opacity-50">Next Step ➡️</button>
            </div>
          </div>
        )}

        {/* STEP 2: INFRASTRUCTURE */}
        {step === 2 && (
          <div className="space-y-6">
            <h3 className="text-2xl font-bold text-white border-b border-gray-700 pb-4">2. Network Connection</h3>
            <div>
              <label className="block text-sm text-gray-400 uppercase mb-1">Select NAP Box Location</label>
              <select name="nap_id" className="w-full p-4 bg-gray-900 border border-gray-700 rounded text-white outline-none focus:border-blue-500" value={formData.nap_id} onChange={e => { handleChange(e); setFormData(prev => ({...prev, port_number: ''})); }}>
                <option value="">-- Choose Infrastructure --</option>
                {naps.map(nap => <option key={nap.id} value={nap.id}>{nap.name} ({nap.total_ports} Ports)</option>)}
              </select>
            </div>
            {renderPortGrid()}
            <div className="flex justify-between pt-8">
              <button onClick={handlePrev} className="text-gray-400 hover:text-white font-bold px-4 py-2 transition-colors">⬅️ Back</button>
              <button onClick={handleNext} disabled={!formData.nap_id || !formData.port_number} className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-3 rounded font-bold transition-all disabled:opacity-50">Next Step ➡️</button>
            </div>
          </div>
        )}

        {/* STEP 3: HARDWARE & BILLING */}
        {step === 3 && (
          <div className="space-y-6">
            <h3 className="text-2xl font-bold text-white border-b border-gray-700 pb-4">3. Hardware & Subscription</h3>
            
            <div className="bg-orange-900/10 p-4 rounded-xl border border-orange-500/30">
              <h4 className="text-sm text-orange-400 font-bold mb-4">👷‍♂️ Installation Setup & Commissions</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-xs text-gray-400 uppercase mb-1">Total Installation Fee Charged (₱)</label>
                  <input type="number" placeholder="e.g. 1500" className="w-full p-4 bg-gray-900 border border-gray-600 rounded text-white outline-none focus:border-orange-500" value={formData.installation_fee} onChange={e => setFormData({...formData, installation_fee: e.target.value})} />
                </div>

                <div>
                  <label className="block text-xs text-gray-400 uppercase mb-2">Assign Field Staff</label>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {staffList.filter(s => s.status === 'active').map(staff => {
                        const isSelected = formData.assigned_staff.some(s => s.id === staff.id);
                        return (
                          <button key={staff.id} type="button" onClick={() => toggleStaff(staff.id)} className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${isSelected ? 'bg-orange-600 text-white border-orange-500 shadow-[0_0_10px_rgba(234,88,12,0.4)]' : 'bg-gray-800 text-gray-400 border-gray-600 hover:border-gray-400 hover:text-gray-200'}`}>
                            {staff.first_name}
                          </button>
                        );
                    })}
                  </div>

                  {formData.assigned_staff.length > 0 && (
                    <div className="bg-gray-900 border border-gray-700 p-3 rounded-lg space-y-2 shadow-inner">
                      <p className="text-[10px] text-orange-400 uppercase font-bold mb-1">Upfront Payment Status</p>
                      {formData.assigned_staff.map(selectedStaff => {
                        const staffInfo = staffList.find(s => s.id === selectedStaff.id);
                        return (
                          <div key={selectedStaff.id} className="flex justify-between items-center bg-gray-800 p-2 rounded border border-gray-700">
                            <span className="text-xs font-bold text-white">{staffInfo?.first_name} {staffInfo?.last_name}</span>
                            <label className="flex items-center cursor-pointer">
                              <input type="checkbox" className="sr-only peer" checked={selectedStaff.is_paid} onChange={() => togglePaidStatus(selectedStaff.id)} />
                              <div className="w-9 h-5 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500 relative"></div>
                              <span className={`ml-2 text-[10px] font-bold uppercase ${selectedStaff.is_paid ? 'text-emerald-400' : 'text-gray-500'}`}>
                                {selectedStaff.is_paid ? 'Paid' : 'Pending'}
                              </span>
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-blue-900/10 p-4 rounded-xl border border-blue-500/30">
                <label className="block text-sm text-blue-400 uppercase font-bold mb-2">Assign Router / Modem</label>
                {modems.length === 0 ? <div className="text-red-400 text-sm italic">⚠️ Ask HQ to encode modems first.</div> : (
                  <select name="pppoe_username" className="w-full p-4 bg-gray-900 border border-gray-600 rounded text-white" value={formData.pppoe_username} onChange={handleChange}>
                    <option value="">-- Grab from Inventory --</option>
                    {modems.map(m => <option key={m.id} value={m.pppoe_username}>{m.name} ({m.pppoe_username})</option>)}
                  </select>
                )}
              </div>

              <div className="bg-emerald-900/10 p-4 rounded-xl border border-emerald-500/30">
                <label className="block text-sm text-emerald-400 uppercase font-bold mb-2">Speed Plan</label>
                <select name="plan_id" className="w-full p-4 bg-gray-900 border border-gray-600 rounded text-white mb-4" value={formData.plan_id} onChange={handleChange}>
                  <option value="">-- Select Plan --</option>
                  {plans.map(p => <option key={p.id} value={p.id}>{p.name} (₱{p.price})</option>)}
                </select>

                <label className="block text-xs text-gray-400 uppercase mb-1">Monthly Due Day (1-31)</label>
                <input type="number" name="due_day" min="1" max="31" className="w-full p-4 bg-gray-900 border border-gray-600 rounded text-white" value={formData.due_day} onChange={handleChange} />
              </div>
            </div>

            <div className="flex justify-between pt-8">
              <button onClick={handlePrev} className="text-gray-400 hover:text-white font-bold px-4 py-2">⬅️ Back</button>
              <button onClick={handleSubmit} disabled={!formData.pppoe_username || !formData.plan_id || loading} className="bg-emerald-600 hover:bg-emerald-700 text-white px-8 py-3 rounded-xl font-black text-lg shadow-[0_0_15px_rgba(16,185,129,0.4)] disabled:opacity-50 transition-all">
                {loading ? 'Executing...' : '⚡ Confirm & Activate'}
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: SUCCESS */}
        {step === 4 && successData && (
          <div className="text-center py-8">
            <div className="text-7xl mb-4">🎉</div>
            <h2 className="text-3xl font-black text-white mb-2">Installation Complete!</h2>
            <p className="text-gray-400 mb-8">Client added, Modem assigned, and MikroTik profile synced.</p>

            <div className="max-w-sm mx-auto bg-gray-900 p-6 rounded-2xl border border-dashed border-gray-600 text-left">
              <p className="text-center text-xs text-orange-400 font-bold uppercase tracking-widest mb-4">Client Portal Login</p>
              <div className="mb-3">
                <label className="text-[10px] text-gray-500 uppercase">Username</label>
                <div className="text-xl font-mono text-white bg-black p-2 rounded">{successData.username}</div>
              </div>
              <div>
                <label className="text-[10px] text-gray-500 uppercase">Password</label>
                <div className="text-xl font-mono text-white bg-black p-2 rounded">{successData.password}</div>
              </div>
              <p className="text-[10px] text-gray-500 text-center mt-4">Take a photo or write this down for the client.</p>
            </div>

            <button onClick={() => window.location.reload()} className="mt-8 text-blue-400 hover:text-white underline">Register Another Client</button>
          </div>
        )}
      </div>
    </div>
  );
}