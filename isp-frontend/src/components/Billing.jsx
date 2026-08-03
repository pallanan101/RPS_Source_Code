import { useState, useEffect } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

export default function Billing() {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('unpaid'); // 'unpaid' or 'paid'
  const [searchTerm, setSearchTerm] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: 'due_date', direction: 'desc' });
  
  // Payment Modal State
  const [paymentModal, setPaymentModal] = useState({ isOpen: false, data: null });
  const [paymentForm, setPaymentForm] = useState({ payment_method: 'Cash', reference_number: '' });
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState(new Set());
  const [shouldRestore, setShouldRestore] = useState(false);

  const navigate = useNavigate();

  const getToken = () => localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${getToken()}` };

  const fetchInvoices = async () => {
    setLoading(true);
    try {
      const res = await axios.get('https://www.rps-mgmtools.online:16908/api/billing/invoices', { headers });
      setInvoices(res.data);
    } catch (err) {
      console.error('Failed to load invoices');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchInvoices(); }, []);

  const handleGenerateInvoices = async () => {
    if (!window.confirm("Generate monthly invoices for all active clients?")) return;
    try {
      const res = await axios.post('https://www.rps-mgmtools.online:16908/api/billing/generate', {}, { headers });
      alert(res.data.message);
      fetchInvoices();
    } catch (err) {
      alert("Failed to generate invoices.");
    }
  };

  // Prepare data for the modal
  const handleOpenPayment = (group) => {
    // Default to selecting all unpaid invoices
    const allIds = group.items.map(i => i.invoice_id);
    setSelectedInvoiceIds(new Set(allIds));
    setPaymentModal({ isOpen: true, data: group });
    setShouldRestore(true); // Default to restore since we select all by default
  };

  const toggleInvoiceSelection = (id) => {
    const newSet = new Set(selectedInvoiceIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedInvoiceIds(newSet);

    // Smart Restore Logic:
    // If fully paid (all items selected) -> Auto-check restore
    // If partially paid -> Uncheck restore (user must explicitly opt-in)
    if (paymentModal.data) {
      const isFullPayment = newSet.size === paymentModal.data.items.length;
      setShouldRestore(isFullPayment);
    }
  };

  const handleProcessPayment = async (e) => {
    e.preventDefault();
    if (selectedInvoiceIds.size === 0) return alert("Please select at least one month to pay.");

    const confirmMessage = `Processing payment for ${selectedInvoiceIds.size} invoice(s).\n\nConnection Status: ${shouldRestore ? "WILL BE RESTORED ✅" : "WILL REMAIN TERMINATED 🚫"}\n\nProceed?`;
    
    if (!window.confirm(confirmMessage)) return;

    try {
      // Use new atomic bulk payment endpoint
      await axios.post('https://www.rps-mgmtools.online:16908/api/billing/pay-bulk', {
        invoice_ids: Array.from(selectedInvoiceIds),
        payment_method: paymentForm.payment_method,
        reference_number: paymentForm.reference_number,
        should_restore: shouldRestore
      }, { headers });
      
      alert(`Successfully processed ${selectedInvoiceIds.size} payment(s)!`);
      setPaymentModal({ isOpen: false, data: null });
      fetchInvoices();
    } catch (err) {
      alert("Payment processing failed. Some items might not have been updated.");
      fetchInvoices();
    }
  };

  const handleVoidPayment = async (invoiceId) => {
    if (!window.confirm("⚠️ Are you sure you want to VOID this payment? The invoice will be returned to the Pending/Unpaid list.")) return;
    try {
      await axios.put(`https://www.rps-mgmtools.online:16908/api/billing/void/${invoiceId}`, {}, { headers });
      alert('Payment voided successfully!');
      fetchInvoices();
    } catch (err) {
      alert("Failed to void payment.");
    }
  };

  const handleSort = (key) => {
    setSortConfig(prev => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
    }));
  };

  // FILTER & SORT LOGIC
  const filteredInvoices = invoices.filter(inv => 
    `INV-${inv.invoice_id?.toString().padStart(4, '0')} ${inv.first_name} ${inv.last_name} ${inv.pppoe_username}`
      .toLowerCase()
      .includes(searchTerm.toLowerCase())
  );

  // Grouping Logic for Unpaid Tab (Apply Search Filter First)
  const unpaidGroups = filteredInvoices.filter(inv => inv.invoice_status === 'unpaid').reduce((acc, inv) => {
    if (!acc[inv.sub_id]) {
      acc[inv.sub_id] = { ...inv, total_due: 0, count: 0, items: [] };
    }
    acc[inv.sub_id].total_due += parseFloat(inv.amount_due);
    acc[inv.sub_id].count += 1;
    acc[inv.sub_id].items.push(inv);
    return acc;
  }, {});

  Object.values(unpaidGroups).forEach(group => {
    group.items.sort((a, b) => new Date(a.due_date) - new Date(b.due_date));
  });

  // Sorting Logic
  const sortFunction = (a, b) => {
    let valA, valB;
    if (sortConfig.key === 'first_name') {
      valA = `${a.first_name} ${a.last_name}`.toLowerCase();
      valB = `${b.first_name} ${b.last_name}`.toLowerCase();
    } else if (sortConfig.key === 'amount') {
      valA = parseFloat(a.total_due || a.amount_due);
      valB = parseFloat(b.total_due || b.amount_due);
    } else if (sortConfig.key === 'due_date') {
      // Unpaid groups use the oldest date, Paid items use their actual due_date
      valA = a.items ? new Date(a.items[0].due_date).getTime() : new Date(a.due_date).getTime();
      valB = b.items ? new Date(b.items[0].due_date).getTime() : new Date(b.due_date).getTime();
    } else if (sortConfig.key === 'id') {
      // Unpaid groups sort by pending count, Paid items sort by Invoice ID
      valA = a.count !== undefined ? a.count : parseInt(a.invoice_id);
      valB = b.count !== undefined ? b.count : parseInt(b.invoice_id);
    }
    if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
    if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
    return 0;
  };

  const unpaidList = Object.values(unpaidGroups).sort(sortFunction);
  
  const paidList = filteredInvoices
    .filter(inv => inv.invoice_status === 'paid')
    .sort(sortFunction);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      
      {/* HEADER */}
      <div className="flex justify-between items-center bg-gray-800 p-6 rounded-2xl border border-gray-700 shadow-xl">
        <div>
          <h1 className="text-4xl font-black text-white mb-1">💸 Billing & Payments</h1>
          <p className="text-base text-gray-400">Manage invoices, collect payments, and restore connections.</p>
        </div>
      <div className="flex gap-4">
        <button 
          onClick={() => navigate('/admin/monthly-listing')}
          className="bg-gray-700 hover:bg-gray-600 text-white px-6 py-4 rounded-xl font-bold transition-all shadow-lg text-lg flex items-center gap-2"
        >
          📊 Monthly Report
        </button>
        <button 
          onClick={handleGenerateInvoices}
          className="bg-blue-600 hover:bg-blue-700 text-white px-8 py-4 rounded-xl font-bold transition-all shadow-lg text-lg flex items-center gap-2"
        >
          📄 Generate Bills
        </button>
      </div>
      </div>

      {/* TABS & SEARCH */}
      <div className="flex flex-col md:flex-row gap-4 items-center">
        <div className="flex gap-4 w-full md:flex-1">
          <button 
            onClick={() => setActiveTab('unpaid')} 
            className={`flex-1 p-4 rounded-xl border font-bold text-lg transition-all ${activeTab === 'unpaid' ? 'bg-red-900/20 border-red-500 text-red-400' : 'bg-gray-800 border-gray-700 text-gray-400 hover:bg-gray-700'}`}
          >
            🔴 Pending / Unpaid
          </button>
          <button 
            onClick={() => setActiveTab('paid')} 
            className={`flex-1 p-4 rounded-xl border font-bold text-lg transition-all ${activeTab === 'paid' ? 'bg-emerald-900/20 border-emerald-500 text-emerald-400' : 'bg-gray-800 border-gray-700 text-gray-400 hover:bg-gray-700'}`}
          >
            🟢 Paid History
          </button>
        </div>
        <div className="w-full md:w-96 relative">
          <input 
            type="text" 
            placeholder="Search by name, PPPoE, or Invoice #..." 
            className="w-full p-4 pl-12 bg-gray-900 border border-gray-700 rounded-xl text-white text-base outline-none focus:border-blue-500 shadow-inner transition-colors" 
            value={searchTerm} 
            onChange={(e) => setSearchTerm(e.target.value)} 
          />
          <span className="absolute left-4 top-4 text-gray-500 text-lg">🔍</span>
        </div>
      </div>

      {/* INVOICE TABLE */}
      <div className="bg-gray-800 border border-gray-700 rounded-2xl shadow-2xl overflow-hidden min-h-100">
        <table className="w-full text-left text-base text-gray-300">
          <thead className="bg-gray-900/80 text-gray-400 uppercase text-sm tracking-wider border-b border-gray-700">
            <tr>
              <th className="p-6 font-bold cursor-pointer hover:text-white select-none transition-colors" onClick={() => handleSort('id')}>
                {activeTab === 'paid' ? 'Invoice #' : 'Pending'} {sortConfig.key === 'id' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : '↕'}
              </th>
              <th className="p-6 font-bold cursor-pointer hover:text-white select-none transition-colors" onClick={() => handleSort('first_name')}>
                Client Name {sortConfig.key === 'first_name' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : '↕'}
              </th>
              <th className="p-6 font-bold cursor-pointer hover:text-white select-none transition-colors" onClick={() => handleSort('amount')}>
                Plan Details {sortConfig.key === 'amount' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : '↕'}
              </th>
              <th className="p-6 font-bold cursor-pointer hover:text-white select-none transition-colors" onClick={() => handleSort('due_date')}>
                Due Date {sortConfig.key === 'due_date' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : '↕'}
              </th>
              <th className="p-6 font-bold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-700/50">
            {loading ? (
              <tr><td colSpan="5" className="p-12 text-center animate-pulse">Loading invoices...</td></tr>
            ) : activeTab === 'paid' ? (
              // --- PAID HISTORY (INDIVIDUAL) ---
              paidList.length === 0 ? <tr><td colSpan="5" className="p-12 text-center text-gray-500">No paid history found.</td></tr> :
              paidList.map(inv => (
                <tr key={inv.invoice_id} className="hover:bg-gray-750 transition-colors bg-gray-800">
                  <td className="p-6 font-mono text-blue-400">INV-{inv.invoice_id.toString().padStart(4, '0')}</td>
                  <td className="p-6">
                    <div className="font-bold text-white text-lg">{inv.first_name} {inv.last_name}</div>
                    <div className="text-sm text-gray-500">PPPoE: {inv.pppoe_username}</div>
                  </td>
                  <td className="p-6">
                    <div className="text-white font-medium text-lg">{inv.plan_name}</div>
                    <div className="text-emerald-400 font-mono text-sm mt-1">₱{parseFloat(inv.amount_due).toLocaleString()}</div>
                  </td>
                  <td className="p-6">
                    <div className={`font-bold ${new Date(inv.due_date) < new Date() && inv.invoice_status === 'unpaid' ? 'text-red-400' : 'text-gray-300'}`}>
                      {new Date(inv.due_date).toLocaleDateString()}
                    </div>
                  </td>
                  <td className="p-6 text-right">
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex items-center gap-2">
                        <button onClick={() => handleVoidPayment(inv.invoice_id)} className="text-[10px] font-bold tracking-wider text-red-400 bg-red-900/20 hover:bg-red-600 hover:text-white px-2 py-1 rounded border border-red-500/30 transition-colors">
                          VOID
                        </button>
                        <span className="text-emerald-500 font-bold bg-emerald-900/30 px-3 py-1 rounded border border-emerald-500/30">
                          PAID
                        </span>
                      </div>
                      {inv.date_paid && <span className="text-[10px] text-gray-400">on {new Date(inv.date_paid).toLocaleDateString()}</span>}
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              // --- UNPAID / PENDING (MERGED) ---
              unpaidList.length === 0 ? <tr><td colSpan="5" className="p-12 text-center text-gray-500">No pending bills.</td></tr> :
              unpaidList.map(group => {
                const oldestDate = new Date(group.items[0].due_date);
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                oldestDate.setHours(0, 0, 0, 0);
                const isLate = today > oldestDate;

                const diffTime = today - oldestDate;
                const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
                
                let statusText = 'Current Bill';
                if (group.count > 1) {
                  statusText = `${group.count} Months Behind`;
                } else if (isLate) {
                  statusText = diffDays < 30 ? `${diffDays} Day${diffDays !== 1 ? 's' : ''} Late` : '1 Month Behind';
                }

                return (
                <tr key={group.sub_id} className="hover:bg-gray-750 transition-colors bg-gray-800">
                  <td className="p-6">
                    <span className={`px-3 py-1.5 rounded font-bold text-sm border ${isLate || group.count > 1 ? 'bg-red-900/40 text-red-400 border-red-500/50' : 'bg-blue-900/40 text-blue-400 border-blue-500/50'}`}>
                      {group.count} Bill{group.count > 1 ? 's' : ''} Pending
                    </span>
                  </td>
                  <td className="p-6">
                    <div className="font-bold text-white text-lg">{group.first_name} {group.last_name}</div>
                    <div className="text-sm text-gray-500">PPPoE: {group.pppoe_username}</div>
                  </td>
                  <td className="p-6">
                    <div className="text-white font-medium text-lg">{group.plan_name}</div>
                    <div className={`text-sm mt-1 font-bold ${isLate || group.count > 1 ? 'text-red-400' : 'text-emerald-400'}`}>
                      {statusText}
                    </div>
                  </td>
                  <td className="p-6 font-mono text-2xl font-bold">
                    <div className={isLate || group.count > 1 ? 'text-red-400' : 'text-emerald-400'}>₱{group.total_due.toLocaleString()}</div>
                    <div className="text-sm text-gray-400 mt-1 font-sans font-normal">
                      {group.count > 1 ? 'Oldest: ' : 'Due Date: '} {new Date(group.items[0].due_date).toLocaleDateString()}
                    </div>
                  </td>
                  <td className="p-6 text-right">
                    <button onClick={() => handleOpenPayment(group)} className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3 rounded-lg font-bold shadow-lg transition-colors">
                      💳 Receive Payment
                    </button>
                  </td>
                </tr>
              )})
            )}
          </tbody>
        </table>
      </div>

      {/* PAYMENT MODAL */}
      {paymentModal.isOpen && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-1000 p-4 backdrop-blur-sm">
          <div className="bg-gray-800 p-8 rounded-3xl border border-gray-700 max-w-md w-full shadow-2xl">
            <h2 className="text-2xl font-bold text-white mb-2">Process Payment</h2>
            <p className="text-gray-400 text-sm mb-6">
              Client: <strong className="text-white">{paymentModal.data.first_name} {paymentModal.data.last_name}</strong>
            </p>
            
            <form onSubmit={handleProcessPayment} className="space-y-4">
              
              {/* INVOICE SELECTION */}
              <div className="bg-gray-900/50 p-4 rounded-xl border border-gray-600 max-h-48 overflow-y-auto">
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

              {/* RESTORE CONNECTION OPTION */}
              <div className={`p-3 rounded-xl border flex items-center justify-between ${shouldRestore ? 'bg-emerald-900/20 border-emerald-500/50' : 'bg-gray-700/30 border-gray-600'}`}>
                <label className="flex items-center cursor-pointer gap-3 w-full">
                  <input 
                    type="checkbox" 
                    checked={shouldRestore} 
                    onChange={(e) => setShouldRestore(e.target.checked)}
                    className="w-5 h-5 rounded accent-emerald-500"
                  />
                  <div className="flex flex-col">
                    <span className={`text-sm font-bold ${shouldRestore ? 'text-emerald-400' : 'text-gray-400'}`}>
                      Restore Connection?
                    </span>
                    <span className="text-[10px] text-gray-500">
                      {shouldRestore ? 'Client internet will be reactivated.' : 'Client will remain disconnected.'}
                    </span>
                  </div>
                </label>
              </div>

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
    </div>
  );
}