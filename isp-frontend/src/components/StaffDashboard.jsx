import { useState, useEffect } from 'react';
import axios from 'axios';

export default function StaffDashboard() {
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Modal & Form State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editingId, setEditingId] = useState(null);
  
  const [formData, setFormData] = useState({
    user_id: '',
    first_name: '',
    last_name: '',
    phone: '',
    staff_type: 'Lineman',
    username: '',
    password: ''
  });

  const getToken = () => localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${getToken()}` };

  const fetchStaff = async () => {
    setLoading(true);
    try {
      const res = await axios.get('https://www.rps-mgmtools.online:16908/api/staff', { headers });
      setStaff(res.data);
    } catch (err) {
      console.error('Failed to load staff data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStaff();
  }, []);

  const handleInputChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  // --- BUTTON ACTIONS ---

  // 1. Open Modal for NEW Staff
  const handleOpenNew = () => {
    setEditMode(false);
    setEditingId(null);
    setFormData({ user_id: '', first_name: '', last_name: '', phone: '', staff_type: 'Lineman', username: '', password: '' });
    setIsModalOpen(true);
  };

  // 2. Open Modal for EDITING Staff
  const handleOpenEdit = (person) => {
    setEditMode(true);
    setEditingId(person.id);
    setFormData({
      user_id: person.user_id,
      first_name: person.first_name,
      last_name: person.last_name,
      phone: person.phone,
      staff_type: person.staff_type,
      username: person.username || '', 
      password: '' // Keep empty unless they type a new one
    });
    setIsModalOpen(true);
  };

  // 3. Handle Form Submit (Routes to either Create or Update)
  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editMode) {
        await axios.put(`https://www.rps-mgmtools.online:16908/api/staff/${editingId}`, formData, { headers });
        alert('Staff updated successfully!');
      } else {
        await axios.post('https://www.rps-mgmtools.online:16908/api/staff/onboard', formData, { headers });
        alert('Staff member successfully onboarded!');
      }
      setIsModalOpen(false);
      fetchStaff(); 
    } catch (err) {
      alert(err.response?.data?.error || 'Action failed.');
    }
  };

  // 4. Handle Kick / Restore
  const handleKick = async (userId, currentStatus, name) => {
    const newStatus = currentStatus === 'active' ? 'suspended' : 'active';
    const actionWord = currentStatus === 'active' ? 'suspend' : 'restore';
    
    if (!window.confirm(`Are you sure you want to ${actionWord} ${name}?`)) return;

    try {
      await axios.put(`https://www.rps-mgmtools.online:16908/api/staff/${userId}/status`, { status: newStatus }, { headers });
      fetchStaff();
    } catch (err) {
      alert(`Failed to ${actionWord} staff.`);
    }
  };

  // 5. Handle Payout
  const handlePayout = async (staffId, name, amount) => {
    if (!window.confirm(`Are you sure you want to process a payout of ₱${amount} for ${name}? This will mark all their pending commissions as paid.`)) return;

    try {
      await axios.put(`https://www.rps-mgmtools.online:16908/api/staff/${staffId}/payout`, {}, { headers });
      fetchStaff(); // Refresh the table to show the balance is now ₱0.00
      alert(`Payout for ${name} completed successfully!`);
    } catch (err) {
      alert('Failed to process payout.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 p-6">
      
      {/* HEADER SECTION */}
      <div className="flex justify-between items-center bg-gray-800 p-6 rounded-2xl border border-gray-700 shadow-xl">
        <div>
          <h1 className="text-3xl font-black text-white">👷‍♂️ Field Staff Management</h1>
          <p className="text-gray-400 text-base mt-1">Manage linemen, repairmen, and track installation commissions.</p>
        </div>
        <button 
          onClick={handleOpenNew}
          className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-4 rounded-xl font-bold transition-all shadow-lg flex items-center gap-2 text-lg"
        >
          <span>➕</span> Onboard New Staff
        </button>
      </div>

      {/* STAFF DATA TABLE */}
      <div className="bg-gray-800 border border-gray-700 rounded-2xl shadow-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-base text-gray-300">
            <thead className="bg-gray-900/80 text-gray-400 uppercase text-sm tracking-wider border-b border-gray-700">
              <tr>
                <th className="p-6 font-bold">Staff Member</th>
                <th className="p-6 font-bold">Role</th>
                <th className="p-6 font-bold">Account Status</th>
                <th className="p-6 font-bold text-right">Unpaid Commissions</th>
                <th className="p-6 font-bold text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700/50">
              {loading ? (
                <tr><td colSpan="5" className="p-12 text-center text-gray-500 font-medium animate-pulse">Loading Staff Roster...</td></tr>
              ) : staff.length === 0 ? (
                <tr><td colSpan="5" className="p-12 text-center text-gray-500 border-2 border-dashed border-gray-700 m-4 rounded-xl">No field staff found. Onboard someone!</td></tr>
              ) : (
                staff.map(person => (
                  <tr key={person.id} className="hover:bg-gray-750 transition-colors bg-gray-800">
                    
                    <td className="p-6">
                      <div className="font-bold text-white text-lg">{person.first_name} {person.last_name}</div>
                      <div className="text-sm text-blue-400 mt-1 font-mono">☎ {person.phone}</div>
                    </td>

                    <td className="p-6">
                      <span className={`px-4 py-1.5 rounded-full text-sm font-bold border ${
                        person.staff_type === 'Lineman' ? 'bg-orange-900/30 text-orange-400 border-orange-500/30' : 
                        'bg-purple-900/30 text-purple-400 border-purple-500/30'
                      }`}>
                        {person.staff_type}
                      </span>
                    </td>

                    <td className="p-6">
                      {person.status === 'active' ? (
                        <span className="text-emerald-400 font-bold text-sm flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-emerald-500"></span> Active
                        </span>
                      ) : (
                        <span className="text-red-400 font-bold text-sm">Suspended</span>
                      )}
                    </td>

                    <td className="p-6 text-right font-mono font-bold">
                      {parseFloat(person.unpaid_commissions) > 0 ? (
                        <span className="text-emerald-400 bg-emerald-900/20 px-3 py-1 rounded shadow-inner text-lg">
                          ₱ {parseFloat(person.unpaid_commissions).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </span>
                      ) : (
                        <span className="text-gray-500">₱ 0.00</span>
                      )}
                    </td>

                    <td className="p-6 text-center space-x-2">
                    <button 
                        onClick={() => handlePayout(person.id, person.first_name, parseFloat(person.unpaid_commissions).toLocaleString(undefined, { minimumFractionDigits: 2 }))}
                        disabled={parseFloat(person.unpaid_commissions) === 0}
                        className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-30 text-white px-4 py-2 rounded-lg font-bold text-sm shadow transition-colors"
                      >
                        💸 Payout
                      </button>
                      <button 
                        onClick={() => handleOpenEdit(person)}
                        className="bg-blue-900/40 border border-blue-500 text-blue-400 hover:bg-blue-600 hover:text-white px-4 py-2 rounded-lg font-bold text-sm shadow transition-colors"
                      >
                        ✏️ Edit
                      </button>

                      <button 
                        onClick={() => handleKick(person.user_id, person.status, person.first_name)}
                        className={`${person.status === 'active' ? 'bg-red-900/40 border-red-500 text-red-400 hover:bg-red-600' : 'bg-orange-900/40 border-orange-500 text-orange-400 hover:bg-orange-600'} border hover:text-white px-4 py-2 rounded-lg font-bold text-sm shadow transition-colors`}
                      >
                        {person.status === 'active' ? '🚫 Kick' : '🔄 Restore'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL (Handles both Create and Edit) */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[1000] p-4 backdrop-blur-sm">
          <div className="bg-gray-800 p-8 rounded-3xl border border-gray-700 max-w-lg w-full shadow-2xl">
            <h2 className="text-2xl font-black text-white mb-6">
              {editMode ? '✏️ Edit Staff Profile' : '➕ Onboard Field Staff'}
            </h2>
            
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-gray-400 uppercase font-bold mb-1">First Name</label>
                  <input type="text" name="first_name" required value={formData.first_name} onChange={handleInputChange} className="w-full p-3 bg-gray-900 border border-gray-600 rounded-xl text-white outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Last Name</label>
                  <input type="text" name="last_name" required value={formData.last_name} onChange={handleInputChange} className="w-full p-3 bg-gray-900 border border-gray-600 rounded-xl text-white outline-none focus:border-blue-500" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Phone Number</label>
                  <input type="text" name="phone" required value={formData.phone} onChange={handleInputChange} className="w-full p-3 bg-gray-900 border border-gray-600 rounded-xl text-white outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Staff Role</label>
                  <select name="staff_type" value={formData.staff_type} onChange={handleInputChange} className="w-full p-3 bg-gray-900 border border-gray-600 rounded-xl text-white outline-none focus:border-blue-500">
                    <option value="Lineman">Lineman</option>
                    <option value="Repairman">Repairman</option>
                    <option value="Installer">Installer</option>
                  </select>
                </div>
              </div>

              <div className="pt-4 border-t border-gray-700 mt-4">
                <p className="text-xs text-orange-400 mb-3 font-bold">App / Portal Login Credentials</p>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Username</label>
                    <input type="text" name="username" required value={formData.username} onChange={handleInputChange} className="w-full p-3 bg-gray-900 border border-gray-600 rounded-xl text-white outline-none focus:border-blue-500" />
                  </div>
                  <div>
                    <label className="block text-xs text-gray-400 uppercase font-bold mb-1">Password</label>
                    <input 
                      type="password" 
                      name="password" 
                      required={!editMode} 
                      placeholder={editMode ? "Leave blank to keep" : "Enter password"}
                      value={formData.password} 
                      onChange={handleInputChange} 
                      className="w-full p-3 bg-gray-900 border border-gray-600 rounded-xl text-white outline-none focus:border-blue-500 placeholder-gray-600" 
                    />
                  </div>
                </div>
              </div>

              <div className="flex gap-4 pt-6">
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 py-3 text-gray-400 font-bold hover:text-white border border-gray-600 rounded-xl transition-colors">
                  Cancel
                </button>
                <button type="submit" className="flex-1 py-3 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 shadow-lg transition-colors">
                  {editMode ? 'Save Changes' : 'Save Staff Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}