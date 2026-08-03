import { useState, useMemo, useEffect } from 'react';
import axios from 'axios';

export default function RouterSync() {
  // --- AUDIT STATE ---
  const [auditData, setAuditData] = useState(null);
  const [isAuditing, setIsAuditing] = useState(false);
  const [auditError, setAuditError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  // --- SYNC MODAL STATE ---
  const [plans, setPlans] = useState([]);
  const [syncModal, setSyncModal] = useState({ isOpen: false, rogueItem: null });
  const [syncForm, setSyncForm] = useState({ first_name: '', last_name: '', phone: '', address: '', plan_id: '', due_day: new Date().getDate(), router_lan_ip: '192.168.254.254', router_web_user: 'admin', router_web_pass: '' });
  const [isSyncingRogue, setIsSyncingRogue] = useState(false);

  const getToken = () => localStorage.getItem('token');

  // Fetch plans on mount for the sync dropdown
  useEffect(() => {
    axios.get('https://www.rps-mgmtools.online:16908/api/clients/plans', {
      headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {}
    }).then(res => setPlans(res.data)).catch(console.error);
  }, []);

  // 1. Run Audit
  const handleAudit = async () => {
    setIsAuditing(true);
    setAuditError('');
    try {
      const response = await axios.get('https://www.rps-mgmtools.online:16908/api/network/client-sync', {
        headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {}
      });
      setAuditData(response.data);
    } catch (err) {
      setAuditError('Failed to run network audit.');
    } finally {
      setIsAuditing(false);
    }
  };

  // 2. Delete Rogue Secret
  const handleDeleteRogue = async (username) => {
    if (!window.confirm(`Are you sure you want to nuke the secret '${username}' from MikroTik?`)) return;
    try {
      await axios.delete(`https://www.rps-mgmtools.online:16908/api/network/rogue/${username}`, {
        headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {}
      });
      handleAudit(); // Refresh table
    } catch (err) {
      alert('Failed to delete secret.');
    }
  };

  // 3. Re-sync a missing secret
  const handleResync = async (username) => {
    if (!window.confirm(`This will re-create the secret for '${username}' in MikroTik using data from the database. Continue?`)) return;
    
    try {
      const response = await axios.post('https://www.rps-mgmtools.online:16908/api/clients/resync-secret', 
        { pppoe_username: username }, 
        { headers: { Authorization: `Bearer ${getToken()}` } }
      );
      alert(response.data.message);
      handleAudit(); // Refresh all tables
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to re-sync secret.');
    }
  };

  // 5. Delete Missing DB Record
  const handleDeleteDBRecord = async (clientId, username) => {
    if (!window.confirm(`Are you absolutely sure you want to delete the database record for '${username}'?\n\nThis will permanently erase their profile, subscriptions, invoices, and payment history. This action CANNOT be undone.`)) return;
    
    try {
      const response = await axios.delete(`https://www.rps-mgmtools.online:16908/api/clients/${clientId}`, {
        headers: getToken() ? { Authorization: `Bearer ${getToken()}` } : {}
      });
      alert(response.data.message);
      handleAudit(); // Refresh all tables
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to delete database record.');
    }
  };

  // 4. 1-Click Sync Rogue to DB
  const handleOpenSyncModal = (rogueItem) => {
    let matchedPlanId = '';
    if (plans.length > 0) {
        const matchedPlan = plans.find(p => p.mikrotik_profile === rogueItem.profile);
        if (matchedPlan) matchedPlanId = matchedPlan.id;
    }
    setSyncForm({ first_name: '', last_name: '', phone: '', address: '', plan_id: matchedPlanId, due_day: new Date().getDate(), router_lan_ip: '192.168.254.254', router_web_user: 'admin', router_web_pass: '' });
    setSyncModal({ isOpen: true, rogueItem });
  };

  const handleConfirmSync = async (e) => {
    e.preventDefault();
    setIsSyncingRogue(true);
    try {
        const payload = {
            pppoe_username: syncModal.rogueItem.pppoe_username,
            pppoe_password: syncModal.rogueItem.password,
            mikrotik_profile: syncModal.rogueItem.profile,
            first_name: syncForm.first_name,
            last_name: syncForm.last_name,
            phone: syncForm.phone,
            address: syncForm.address,
            plan_id: syncForm.plan_id,
            due_day: syncForm.due_day,
            router_lan_ip: syncForm.router_lan_ip,
            router_web_user: syncForm.router_web_user,
            router_web_pass: syncForm.router_web_pass
        };
        const res = await axios.post('https://www.rps-mgmtools.online:16908/api/clients/sync-rogue', payload, {
            headers: { Authorization: `Bearer ${getToken()}` }
        });
        alert(res.data.message);
        setSyncModal({ isOpen: false, rogueItem: null });
        handleAudit(); // Refresh tables
    } catch (err) {
        alert(err.response?.data?.error || 'Failed to sync ghost client.');
    } finally {
        setIsSyncingRogue(false);
    }
  };

  // --- FILTER LOGIC ---
  const filteredRogue = useMemo(() => {
    if (!auditData) return [];
    if (!searchTerm) return auditData.rogue;
    const lower = searchTerm.toLowerCase();
    return auditData.rogue.filter(i => 
      i.pppoe_username.toLowerCase().includes(lower) || 
      (i.address && i.address.includes(lower))
    );
  }, [auditData, searchTerm]);

  const filteredMissing = useMemo(() => {
    if (!auditData) return [];
    if (!searchTerm) return auditData.missing;
    const lower = searchTerm.toLowerCase();
    return auditData.missing.filter(i => 
      i.pppoe_username.toLowerCase().includes(lower) || 
      (i.first_name && i.first_name.toLowerCase().includes(lower)) ||
      (i.last_name && i.last_name.toLowerCase().includes(lower))
    );
  }, [auditData, searchTerm]);

  return (
    <div className="max-w-7xl mx-auto mt-8 space-y-8 pb-12 relative">
      
      {/* --- NETWORK AUDIT SECTION --- */}
      <div className="bg-gray-800 border border-gray-700 rounded-xl shadow-2xl p-8">
        <header className="mb-6 flex justify-between items-center border-b border-gray-700 pb-4">
          <div>
            <h2 className="text-3xl font-bold text-white flex items-center gap-2">📡 Client Database vs MikroTik Audit</h2>
            <p className="text-sm text-gray-400 mt-2">Scan the router to find unrecorded clients (Rogues) or missing router secrets.</p>
          </div>
          <button onClick={handleAudit} disabled={isAuditing} className="px-4 py-2 font-bold text-white bg-indigo-600 rounded hover:bg-indigo-700 disabled:bg-gray-600">
            {isAuditing ? 'Scanning...' : 'Run Audit Check'}
          </button>
        </header>

        {auditError && (
          <div className="p-4 mb-6 rounded border bg-red-900/50 border-red-800 text-red-400">
            {auditError}
          </div>
        )}

        {auditData && (
          <div className="space-y-8">
            
            {/* OVERVIEW STATS */}
            <div className="grid grid-cols-3 gap-4">
               <div className="bg-gray-900 p-4 rounded-lg border border-gray-700 text-center">
                  <p className="text-gray-400 text-sm uppercase tracking-wide">Total DB Clients</p>
                  <p className="text-3xl font-bold text-white">{auditData.total_db}</p>
               </div>
               <div className="bg-gray-900 p-4 rounded-lg border border-gray-700 text-center">
                  <p className="text-gray-400 text-sm uppercase tracking-wide">Router Secrets</p>
                  <p className="text-3xl font-bold text-white">{auditData.total_mikrotik}</p>
               </div>
               <div className="bg-gray-900 p-4 rounded-lg border border-gray-700 text-center">
                  <p className="text-gray-400 text-sm uppercase tracking-wide">Perfectly Synced</p>
                  <p className="text-3xl font-bold text-emerald-400">{auditData.synced?.length || 0}</p>
               </div>
            </div>

            {/* SEARCH BAR */}
            <div className="relative">
              <input type="text" placeholder="Search by Name, PPPoE Username, or IP Address..." className="w-full p-4 pl-12 bg-gray-900 border border-gray-600 rounded-xl text-white text-lg outline-none focus:border-blue-500 shadow-inner transition-all" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
              <span className="absolute left-4 top-4 text-gray-500 text-xl">🔍</span>
            </div>

            {/* ROGUE TABLE */}
            <div>
              <h3 className="text-orange-400 font-bold text-lg mb-3 border-l-4 border-orange-500 pl-3">
                Unrecorded Ghost Clients ({filteredRogue.length})
              </h3>
              <p className="text-xs text-gray-400 mb-2">These exist on the MikroTik router but are missing from your database.</p>
              {filteredRogue.length === 0 ? (
                <div className="text-sm text-gray-500 p-3 bg-gray-900 rounded">No ghost clients found. All router secrets are recorded.</div>
              ) : (
                <div className="overflow-x-auto rounded border border-gray-700">
                  <table className="w-full text-base text-left text-gray-300">
                    <thead className="text-sm uppercase bg-gray-700/50 text-gray-400">
                      <tr>
                        <th className="px-6 py-4">PPPoE User</th>
                        <th className="px-6 py-4">Profile</th>                        
                        <th className="px-6 py-4">Last Seen</th>
                        <th className="px-6 py-4">Status</th>
                        <th className="px-6 py-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                     {filteredRogue.map((item, idx) => (
                        <tr key={idx} className="border-b border-gray-700 bg-gray-900 hover:bg-gray-800">
                          <td className="px-6 py-4 font-mono text-orange-300">{item.pppoe_username}</td>
                          <td className="px-6 py-4">{item.profile}</td>
                          <td className="px-6 py-4 text-xs text-gray-500">
                            {item.last_seen ? new Date(item.last_seen).toLocaleString() : 'Just Now'}
                          </td>
                          <td className="px-6 py-4">
                            {item.is_online ? (
                              <span className="text-green-400 bg-green-900/30 px-2 py-1 rounded text-xs flex items-center gap-1 w-max">
                                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span> {item.address || item.ip_address || 'Online'}
                              </span>
                            ) : (
                              <span className="text-gray-400 bg-gray-800 px-2 py-1 rounded text-xs flex items-center gap-1 w-max border border-gray-700">
                                <span className="w-2 h-2 rounded-full bg-gray-500"></span> Offline
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-4 text-right space-x-2">
                            <button onClick={() => handleOpenSyncModal(item)} disabled={isSyncingRogue} className="px-3 py-1 bg-green-900/50 text-green-400 border border-green-800 rounded hover:bg-green-600 hover:text-white transition-colors disabled:opacity-50">Sync to DB</button>
                            <button onClick={() => handleDeleteRogue(item.pppoe_username)} className="px-3 py-1 bg-red-900/50 text-red-400 border border-red-800 rounded hover:bg-red-600 hover:text-white transition-colors">Delete</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* MISSING TABLE */}
            <div>
              <h3 className="text-red-400 font-bold text-lg mb-3 border-l-4 border-red-500 pl-3">
                Missing from Router ({filteredMissing.length})
              </h3>
              <p className="text-xs text-gray-400 mb-2">These exist in your Database, but were deleted or are missing in Winbox.</p>
              {filteredMissing.length === 0 ? (
                <div className="text-sm text-gray-500 p-3 bg-gray-900 rounded">No missing secrets. Database and router are in sync.</div>
              ) : (
                <div className="overflow-x-auto rounded border border-gray-700">
                  <table className="w-full text-base text-left text-gray-300">
                    <thead className="text-sm uppercase bg-gray-700/50 text-gray-400">
                      <tr><th className="px-6 py-4">Sub ID</th><th className="px-6 py-4">Client Name</th><th className="px-6 py-4">PPPoE User</th><th className="px-6 py-4 text-right">Actions</th></tr>
                    </thead>
                    <tbody>
                      {filteredMissing.map((item) => (
                        <tr key={item.id} className="border-b border-gray-700 bg-gray-900">
                          <td className="px-6 py-4 font-mono">{item.id}</td>
                          <td className="px-6 py-4">{item.first_name} {item.last_name}</td>
                          <td className="px-6 py-4 font-mono text-red-300">{item.pppoe_username}</td>
                          <td className="px-6 py-4 text-right space-x-2">
                            <button onClick={() => handleResync(item.pppoe_username)} className="px-3 py-1 bg-blue-900/50 text-blue-400 border border-blue-800 rounded hover:bg-blue-600 hover:text-white transition-colors">
                              Re-Sync to Router
                            </button>
                            <button onClick={() => handleDeleteDBRecord(item.client_id, item.pppoe_username)} className="px-3 py-1 bg-red-900/50 text-red-400 border border-red-800 rounded hover:bg-red-600 hover:text-white transition-colors">
                              Delete DB Record
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>


      {/* SYNC GHOST MODAL */}
      {syncModal.isOpen && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[1000] p-4 backdrop-blur-sm animate-fadeIn">
          <div className="bg-gray-800 p-8 rounded-3xl border border-gray-700 max-w-lg w-full shadow-2xl">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold text-white">👻 Import Ghost Client</h2>
              <button onClick={() => setSyncModal({ isOpen: false, rogueItem: null })} className="text-gray-400 hover:text-white font-bold text-xl">✕</button>
            </div>
            
            <p className="text-sm text-gray-400 mb-6">
              This will create a database record for <strong className="text-orange-400 font-mono">{syncModal.rogueItem.pppoe_username}</strong> without modifying their existing router connection.
            </p>

            <form onSubmit={handleConfirmSync} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-gray-400 uppercase font-bold mb-1">First Name</label>
                  <input type="text" required className="w-full p-3 bg-gray-900 border border-gray-700 rounded-xl text-white outline-none focus:border-blue-500" value={syncForm.first_name} onChange={e => setSyncForm({...syncForm, first_name: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Last Name</label>
                  <input type="text" required className="w-full p-3 bg-gray-900 border border-gray-700 rounded-xl text-white outline-none focus:border-blue-500" value={syncForm.last_name} onChange={e => setSyncForm({...syncForm, last_name: e.target.value})} />
                </div>
              </div>

              <div>
                <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Phone Number</label>
                <input type="text" required className="w-full p-3 bg-gray-900 border border-gray-700 rounded-xl text-white outline-none focus:border-blue-500" value={syncForm.phone} onChange={e => setSyncForm({...syncForm, phone: e.target.value})} />
              </div>

              <div>
                <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Address</label>
                <input type="text" required className="w-full p-3 bg-gray-900 border border-gray-700 rounded-xl text-white outline-none focus:border-blue-500" value={syncForm.address} onChange={e => setSyncForm({...syncForm, address: e.target.value})} />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Speed Plan</label>
                  <select required className="w-full p-3 bg-gray-900 border border-gray-700 rounded-xl text-white outline-none focus:border-blue-500" value={syncForm.plan_id} onChange={e => setSyncForm({...syncForm, plan_id: e.target.value})}>
                    <option value="">-- Select Plan --</option>
                    {plans.map(p => <option key={p.id} value={p.id}>{p.name} (₱{p.price})</option>)}
                  </select>
                  {syncModal.rogueItem.profile && (
                      <p className="text-[10px] text-gray-500 mt-1">Router Profile: <span className="text-orange-400">{syncModal.rogueItem.profile}</span></p>
                  )}
                </div>
                <div>
                  <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Due Day (1-31)</label>
                  <input type="number" min="1" max="31" required className="w-full p-3 bg-gray-900 border border-gray-700 rounded-xl text-white outline-none focus:border-blue-500" value={syncForm.due_day} onChange={e => setSyncForm({...syncForm, due_day: e.target.value})} />
                </div>
                
                <div className="col-span-2">
                  <label className="block text-xs text-emerald-400 uppercase font-bold mb-1">LAN Gateway IP (Optional)</label>
                  <input type="text" className="w-full p-3 bg-gray-900 border border-emerald-500/50 rounded-xl font-mono text-white outline-none focus:border-emerald-500" value={syncForm.router_lan_ip} onChange={e => setSyncForm({...syncForm, router_lan_ip: e.target.value})} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Web UI User</label>
                  <input type="text" className="w-full p-3 bg-gray-900 border border-gray-700 rounded-xl text-white outline-none focus:border-blue-500" value={syncForm.router_web_user} onChange={e => setSyncForm({...syncForm, router_web_user: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Web UI Pass</label>
                  <input type="text" className="w-full p-3 bg-gray-900 border border-gray-700 rounded-xl text-white outline-none focus:border-blue-500" value={syncForm.router_web_pass} onChange={e => setSyncForm({...syncForm, router_web_pass: e.target.value})} />
                </div>
              </div>

              <div className="flex gap-4 pt-4 mt-2 border-t border-gray-700">
                <button type="button" onClick={() => setSyncModal({ isOpen: false, rogueItem: null })} className="flex-1 py-3 text-gray-400 font-bold hover:text-white border border-gray-600 rounded-xl transition-colors">Cancel</button>
                <button type="submit" disabled={isSyncingRogue} className="flex-1 py-3 bg-green-600 text-white font-bold rounded-xl hover:bg-green-700 shadow-lg transition-colors disabled:opacity-50">
                  {isSyncingRogue ? 'Syncing...' : '💾 Import to DB'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


          </div>
        )}
      </div>

    </div>
  );
}