import { useState, useEffect } from 'react';
import axios from 'axios';

export default function SubscriptionPlans() {
  const [plans, setPlans] = useState([]);
  const [unrecordedProfiles, setUnrecordedProfiles] = useState([]);
  const [formData, setFormData] = useState({ name: '', price: '', mikrotik_profile: '' });
  const [editingPlan, setEditingPlan] = useState(null); // Plan object being edited
  const [editFormData, setEditFormData] = useState({ id: null, name: '', price: '', mikrotik_profile: '' });
  const [loading, setLoading] = useState(false);
  const [formErrors, setFormErrors] = useState({});
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');

  const getToken = () => localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${getToken()}` };

  const fetchPlans = async () => {
    try {
      const res = await axios.get('https://www.rps-mgmtools.online:16908/api/clients/plans', { headers });
      setPlans(res.data);
    } catch (err) {
      console.error('Failed to fetch plans');
    }
  };

  const fetchUnrecordedProfiles = async () => {
    setSyncing(true);
    try {
      const res = await axios.get('https://www.rps-mgmtools.online:16908/api/clients/unrecorded-profiles', { headers });
      setUnrecordedProfiles(res.data);
    } catch (err) {
      alert('Failed to sync profiles from MikroTik router.');
      console.error(err);
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => { fetchPlans(); fetchUnrecordedProfiles(); }, []);

  const validateForm = () => {
    const errors = {};
    if (!formData.name.trim()) {
      errors.name = 'Plan name cannot be empty.';
    }
    if (!formData.price || parseFloat(formData.price) <= 0) {
      errors.price = 'Price must be a positive number.';
    }
    if (!formData.mikrotik_profile) {
      errors.mikrotik_profile = 'You must select a MikroTik profile.';
    }
    return errors;
  };

  const handleAddPlan = async (e) => {
    e.preventDefault();
    const validationErrors = validateForm();
    setFormErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    setLoading(true);
    setError('');
    try {
      await axios.post('https://www.rps-mgmtools.online:16908/api/clients/plans', formData, { headers });
      setFormData({ name: '', price: '', mikrotik_profile: '' });
      fetchPlans();
      fetchUnrecordedProfiles();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to add plan');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenEditModal = (plan) => {
    setEditingPlan(plan);
    setEditFormData({ ...plan });
  };

  const handleCloseEditModal = () => {
    setEditingPlan(null);
  };

  const handleUpdatePlan = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await axios.put(`https://www.rps-mgmtools.online:16908/api/clients/plans/${editFormData.id}`, editFormData, { headers });
      handleCloseEditModal();
      // Refetch data to show updated plan
      fetchPlans();
      fetchUnrecordedProfiles();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to update plan');
    } finally {
      setLoading(false);
    }
  };


  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this plan?')) return;
    try {
      await axios.delete(`https://www.rps-mgmtools.online:16908/api/clients/plans/${id}`, { headers });
      fetchPlans();
      fetchUnrecordedProfiles();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to delete plan');
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      
      <div className="bg-gray-800 border border-gray-700 rounded-2xl shadow-xl p-8">
        <h2 className="text-3xl font-bold text-white mb-6 border-b border-gray-700 pb-4 flex items-center gap-2">
          ⚡ Create Speed Plan
        </h2>
        
        {error && <div className="bg-red-900/30 border border-red-500 text-red-400 p-3 rounded mb-4 text-sm">{error}</div>}

        <form onSubmit={handleAddPlan} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <div className="md:col-span-1">
            <label className="block text-sm text-gray-400 uppercase font-bold mb-1">Plan Name</label>
            <input type="text" placeholder="e.g. Fiber 50Mbps" className="w-full p-3 bg-gray-900 border border-gray-700 rounded-lg text-white outline-none focus:border-blue-500" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} required />
            {formErrors.name && <p className="text-red-400 text-sm mt-1">{formErrors.name}</p>}
          </div>
          <div className="md:col-span-1">
            <label className="block text-sm text-gray-400 uppercase font-bold mb-1">Price (PHP)</label>
            <input type="number" placeholder="1500" className="w-full p-3 bg-gray-900 border border-gray-700 rounded-lg text-white outline-none focus:border-blue-500" value={formData.price} onChange={e => setFormData({...formData, price: e.target.value})} required />
            {formErrors.price && <p className="text-red-400 text-sm mt-1">{formErrors.price}</p>}
          </div>
          <div className="md:col-span-1">
            <label className="block text-sm text-gray-400 uppercase font-bold mb-1">MikroTik Profile</label>            
            <div className="flex gap-2">
              <select 
                className="w-full p-3 bg-gray-900 border border-gray-700 rounded-lg text-white outline-none focus:border-blue-500" 
                value={formData.mikrotik_profile} 
                onChange={e => setFormData({...formData, mikrotik_profile: e.target.value})} 
                required
              >
                <option value="">-- Select Profile --</option>
                {unrecordedProfiles.map(profile => (
                    <option key={profile} value={profile}>{profile}</option>
                ))}
              </select>
              <button type="button" onClick={fetchUnrecordedProfiles} disabled={syncing} className="p-3 bg-gray-700 hover:bg-gray-600 text-white font-bold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed" title="Sync with Router">
                {syncing ? '...' : '🔄'}
              </button>
            </div>
            {formErrors.mikrotik_profile && <p className="text-red-400 text-sm mt-1">{formErrors.mikrotik_profile}</p>}
          </div>
          <div className="md:col-span-1">
            <button type="submit" disabled={loading || !formData.mikrotik_profile} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold p-3 rounded-lg transition-colors disabled:opacity-50">
              {loading ? 'Saving...' : '➕ Add Plan'}
            </button>
          </div>
        </form>
      </div>

      <div className="bg-gray-800 border border-gray-700 rounded-2xl shadow-xl p-8">
        <h2 className="text-xl font-bold text-white mb-6">Active Pricing Tiers</h2>
        
        {plans.length === 0 ? (
          <div className="text-center p-8 text-gray-500 border border-dashed border-gray-700 rounded-lg">
            No plans created yet. Add your first speed tier above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-gray-300">
              <thead className="bg-gray-900/50 text-gray-400 uppercase text-sm">
                <tr>
                  <th className="p-4 rounded-tl-lg">Plan Name</th>
                  <th className="p-4">Monthly Price</th>
                  <th className="p-4">MikroTik Profile Target</th>
                  <th className="p-4 text-right rounded-tr-lg">Actions</th>
                </tr>
              </thead>
              <tbody>
                {plans.map(plan => (
                  <tr key={plan.id} className="border-b border-gray-700 hover:bg-gray-750">
                    <td className="p-4 font-bold text-white text-base">{plan.name}</td>
                    <td className="p-4 text-emerald-400 font-mono">₱{parseFloat(plan.price).toLocaleString()}</td>
                    <td className="p-4">
                      <span className="bg-gray-900 px-2 py-1 rounded border border-gray-600 font-mono text-sm text-blue-300">
                        {plan.mikrotik_profile}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      <button onClick={() => handleOpenEditModal(plan)} className="text-blue-400 hover:text-blue-300 text-sm font-bold uppercase tracking-wider px-3 py-1 bg-blue-900/20 rounded border border-blue-500/30 transition-colors mr-2">
                        Edit
                      </button>
                      <button onClick={() => handleDelete(plan.id)} className="text-red-400 hover:text-red-300 text-sm font-bold uppercase tracking-wider px-3 py-1 bg-red-900/20 rounded border border-red-500/30 transition-colors">
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* EDIT MODAL */}
      {editingPlan && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 backdrop-blur-sm">
          <div className="bg-gray-800 border border-gray-700 rounded-2xl shadow-xl p-8 w-full max-w-md">
            <h2 className="text-2xl font-bold text-white mb-6">Edit Speed Plan</h2>
            <form onSubmit={handleUpdatePlan} className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 uppercase font-bold mb-1">Plan Name</label>
                <input 
                  type="text" 
                  className="w-full p-3 bg-gray-900 border border-gray-700 rounded-lg text-white outline-none focus:border-blue-500" 
                  value={editFormData.name} 
                  onChange={e => setEditFormData({...editFormData, name: e.target.value})} 
                  required 
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 uppercase font-bold mb-1">Price (PHP)</label>
                <input 
                  type="number" 
                  className="w-full p-3 bg-gray-900 border border-gray-700 rounded-lg text-white outline-none focus:border-blue-500" 
                  value={editFormData.price} 
                  onChange={e => setEditFormData({...editFormData, price: e.target.value})} 
                  required 
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 uppercase font-bold mb-1">MikroTik Profile</label>
                <select 
                  className="w-full p-3 bg-gray-900 border border-gray-700 rounded-lg text-white outline-none focus:border-blue-500" 
                  value={editFormData.mikrotik_profile} 
                  onChange={e => setEditFormData({...editFormData, mikrotik_profile: e.target.value})} 
                  required
                >
                  <option value={editFormData.mikrotik_profile}>{editFormData.mikrotik_profile}</option>
                  {unrecordedProfiles.filter(p => p !== editFormData.mikrotik_profile).map(profile => (
                      <option key={profile} value={profile}>{profile}</option>
                  ))}
                </select>
                <p className="text-xs text-gray-500 mt-1">Note: You can only switch to unrecorded profiles. Sync with router if needed.</p>
              </div>
              <div className="flex gap-4 pt-4">
                <button type="button" onClick={handleCloseEditModal} className="w-full bg-gray-600 hover:bg-gray-700 text-white font-bold p-3 rounded-lg transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={loading} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold p-3 rounded-lg transition-colors disabled:opacity-50">
                  {loading ? 'Saving...' : '💾 Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}