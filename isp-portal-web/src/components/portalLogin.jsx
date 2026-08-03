import { useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');

    try {
      // Hit your existing master backend
      const response = await axios.post('https://www.rps-mgmtools.online:16908/api/auth/login', {
        username,
        password
      });

      const { token, role } = response.data;

      // SECURITY CHECK: This portal ONLY allows Clients and Staff!
      if (role === 'client' || role === 'staff' || role === 'lineman' || role === 'repairman' || role === 'installer') {
        localStorage.setItem('token', token);
        localStorage.setItem('role', role);
        
        // Route them to their specific area
        if (role === 'client') {
          navigate('/client-dashboard');
        } else {
          navigate('/staff-dashboard');
        }
      } else {
        // If an Admin tries to log in here, kick them out!
        setError('Admins and Techs must use the HQ Control Center.');
        localStorage.clear();
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to connect to server');
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-900">
      <div className="w-full max-w-md p-8 space-y-6 bg-gray-800 rounded-xl shadow-2xl border border-gray-700">
        <h2 className="text-3xl font-bold text-center text-white">RPS Portal</h2>
        <p className="text-center text-gray-400">Client & Staff Access</p>

        {error && (
          <div className="p-3 text-sm text-red-400 bg-red-900/50 border border-red-800 rounded text-center font-bold">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-gray-300">Username</label>
            <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} className="w-full px-4 py-2 mt-1 text-white bg-gray-700 border border-gray-600 rounded focus:ring-2 focus:ring-blue-500 outline-none" required />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-300">Password</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-4 py-2 mt-1 text-white bg-gray-700 border border-gray-600 rounded focus:ring-2 focus:ring-blue-500 outline-none" required />
          </div>
          <button type="submit" className="w-full px-4 py-3 font-bold text-white bg-blue-600 rounded hover:bg-blue-700 transition-colors shadow-lg">
            Sign In
          </button>
        </form>
      </div>
    </div>
  );
}