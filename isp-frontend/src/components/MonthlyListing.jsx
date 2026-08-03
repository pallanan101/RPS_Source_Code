import { useState, useEffect } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

export default function MonthlyListing() {
  const [reportData, setReportData] = useState([]);
  const [loading, setLoading] = useState(false);
  
  const currentDate = new Date();
  const [selectedYear, setSelectedYear] = useState(currentDate.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(currentDate.getMonth() + 1); // 1-12

  const navigate = useNavigate();

  const getToken = () => localStorage.getItem('token');
  const headers = { Authorization: `Bearer ${getToken()}` };

  const fetchReport = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`https://www.rps-mgmtools.online:16908/api/billing/monthly-report?year=${selectedYear}&month=${selectedMonth}`, { headers });
      setReportData(res.data);
    } catch (err) {
      alert('Failed to load monthly report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [selectedYear, selectedMonth]);

  const exportToCSV = () => {
    if (reportData.length === 0) return alert('No data to export.');
    
    const headers = ['Column1', 'Name', 'Address', 'Date Installed', 'Plan', 'Due Dates', 'Paid/Unpaid', 'Date of Payment'];
    
    const csvRows = [
      headers.join(','), // Header row
      ...reportData.map(row => {
        return [
          row.invoice_id ? `INV-${row.invoice_id.toString().padStart(4, '0')}` : 'UNBILLED',
          `"${row.first_name} ${row.last_name}"`,
          `"${row.address ? row.address.replace(/"/g, '""') : ''}"`,
          row.start_date ? new Date(row.start_date).toLocaleDateString() : 'N/A',
          `"${row.plan_name}"`,
          row.due_date ? new Date(row.due_date).toLocaleDateString() : `Day ${row.due_day}`,
          row.invoice_status.toUpperCase(),
          row.date_paid ? new Date(row.date_paid).toLocaleDateString() : 'N/A'
        ].join(',');
      })
    ].join('\n');

    // Generate Excel-compatible CSV via browser Blob
    const blob = new Blob([csvRows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Monthly_Billing_${selectedYear}_${selectedMonth}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 p-4">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row justify-between items-center bg-gray-800 p-6 rounded-2xl border border-gray-700 shadow-xl gap-4">
        <div>
          <h1 className="text-3xl font-black text-white mb-1">📅 Monthly Listing</h1>
          <p className="text-sm text-gray-400">Generate and export billing reports for specific months.</p>
        <button onClick={() => navigate('/admin/billing')} className="text-indigo-400 hover:text-white text-sm font-bold mt-2 flex items-center gap-1 transition-colors">
          ⬅️ Back to Billing
        </button>
        </div>
        
        <div className="flex items-center gap-4 w-full md:w-auto">
          <select 
            className="p-3 bg-gray-900 border border-gray-600 rounded-xl text-white outline-none focus:border-blue-500 w-full md:w-auto"
            value={selectedMonth}
            onChange={e => setSelectedMonth(e.target.value)}
          >
            {Array.from({length: 12}, (_, i) => i + 1).map(m => (
              <option key={m} value={m}>{new Date(0, m - 1).toLocaleString('default', { month: 'long' })}</option>
            ))}
          </select>
          <select 
            className="p-3 bg-gray-900 border border-gray-600 rounded-xl text-white outline-none focus:border-blue-500 w-full md:w-auto"
            value={selectedYear}
            onChange={e => setSelectedYear(e.target.value)}
          >
            {Array.from({length: 5}, (_, i) => currentDate.getFullYear() - i).map(y => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          
          <button 
            onClick={exportToCSV}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3 rounded-xl font-bold transition-all shadow-lg flex items-center gap-2 whitespace-nowrap"
          >
            📊 Export Excel
          </button>
        </div>
      </div>

      {/* TABLE */}
      <div className="bg-gray-800 border border-gray-700 rounded-2xl shadow-2xl overflow-hidden min-h-100">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-gray-300">
            <thead className="bg-gray-900/80 text-gray-400 uppercase text-xs tracking-wider border-b border-gray-700">
              <tr>
                <th className="p-4 font-bold">Column1</th>
                <th className="p-4 font-bold">Name</th>
                <th className="p-4 font-bold">Address</th>
                <th className="p-4 font-bold">Date Installed</th>
                <th className="p-4 font-bold">Plan</th>
                <th className="p-4 font-bold">Due Dates</th>
                <th className="p-4 font-bold">Paid/Unpaid</th>
                <th className="p-4 font-bold">Date of Payment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700/50">
              {loading ? (
                <tr><td colSpan="8" className="p-8 text-center animate-pulse">Loading report...</td></tr>
              ) : reportData.length === 0 ? (
                <tr><td colSpan="8" className="p-8 text-center text-gray-500">No records found for this month.</td></tr>
              ) : (
                reportData.map(row => (
                  <tr key={row.invoice_id || row.pppoe_username} className="hover:bg-gray-750 transition-colors bg-gray-800">
                    <td className="p-4 font-mono text-blue-400">{row.invoice_id ? `INV-${row.invoice_id.toString().padStart(4, '0')}` : 'UNBILLED'}</td>
                    <td className="p-4">
                      <div className="font-bold text-white text-base">{row.first_name} {row.last_name}</div>
                    </td>
                    <td className="p-4 text-gray-300 max-w-xs truncate" title={row.address}>{row.address}</td>
                    <td className="p-4 text-gray-300">{row.start_date ? new Date(row.start_date).toLocaleDateString() : 'N/A'}</td>
                    <td className="p-4">
                      <div className="text-white">{row.plan_name}</div>
                    </td>
                    <td className="p-4">{row.due_date ? new Date(row.due_date).toLocaleDateString() : `Day ${row.due_day}`}</td>
                    <td className="p-4">
                      {row.invoice_status === 'paid' ? (
                        <span className="text-emerald-400 bg-emerald-900/30 px-3 py-1 rounded text-xs font-bold border border-emerald-500/30">PAID</span>
                      ) : row.invoice_status === 'unpaid' ? (
                        <span className="text-red-400 bg-red-900/30 px-3 py-1 rounded text-xs font-bold border border-red-500/30">UNPAID</span>
                      ) : (
                        <span className="text-gray-400 bg-gray-700/50 px-3 py-1 rounded text-xs font-bold border border-gray-600">UNBILLED</span>
                      )}
                    </td>
                    <td className="p-4 text-gray-300">{row.invoice_status === 'paid' && row.date_paid ? new Date(row.date_paid).toLocaleDateString() : '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}