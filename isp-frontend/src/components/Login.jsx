import { useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom'; // 👈 Add this line
import youShallNotPass from '../assets/you-shall-not-pass-lotr.gif';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [stayLoggedIn, setStayLoggedIn] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const navigate = useNavigate();
  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');

    try {
      // 1. Send the data to your Node.js backend
      const response = await axios.post('https://www.rps-mgmtools.online:16908/api/auth/login', {
        username,
        password,
        stayLoggedIn
      });

      // 2. If successful, grab the token and role from the response
      const { token, role } = response.data;

      // 3. CHECK ROLE: Only allow Admin and Tech
      if (role === 'admin' || role === 'tech') {
        localStorage.setItem('token', token);
        localStorage.setItem('role', role);
        localStorage.setItem('stayLoggedIn', stayLoggedIn ? 'true' : 'false'); // Store preference
        navigate('/admin');
      } else {
        // 🚫 BLOCK ACCESS
        setAccessDenied(true);
        localStorage.removeItem('token'); // Just in case
        localStorage.removeItem('role');
      }
    } catch (err) {
      // If the backend says "Invalid credentials", show it on the UI
      setError(err.response?.data?.error || 'Failed to connect to server');
    }
  };

  // --- RENDER ACCESS DENIED SCREEN ---
  if (accessDenied) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gray-900 p-4">
        <div className="bg-gray-800 p-8 rounded-2xl border-2 border-red-500 shadow-[0_0_50px_rgba(239,68,68,0.3)] max-w-md text-center animate-fadeIn">
            <h1 className="text-4xl font-black text-red-500 mb-4">🚫 ACCESS DENIED</h1>
            <p className="text-gray-300 mb-6 text-lg">
                This portal is for <strong>HQ Admins & Techs only</strong>.
                <br/>
                <span className="text-sm text-gray-500">Please use the dedicated Mobile App.</span>
            </p>
            <img 
                src={youShallNotPass}
                alt="You Shall Not Pass" 
                className="w-full rounded-xl border border-gray-700 mb-6 hover:scale-105 transition-transform"
            />
            <button 
                onClick={() => { setAccessDenied(false); setUsername(''); setPassword(''); }}
                className="bg-gray-700 hover:bg-gray-600 text-white px-6 py-3 rounded-xl font-bold transition-all w-full"
            >
                🔙 Back to Login
            </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-900">
      <div className="w-full max-w-md p-8 space-y-6 bg-gray-800 rounded-xl shadow-2xl border border-gray-700">
        <h2 className="text-3xl font-bold text-center text-white">RPS Management</h2>
        <p className="text-center text-gray-400">Enter your credentials to access the system</p>

        {error && (
          <div className="p-3 text-sm text-red-400 bg-red-900/50 border border-red-800 rounded">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-gray-300">Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-4 py-2 mt-1 text-white bg-gray-700 border border-gray-600 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2 mt-1 text-white bg-gray-700 border border-gray-600 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>

          <div className="flex items-center">
            <input
              id="stay-logged-in"
              type="checkbox"
              checked={stayLoggedIn}
              onChange={(e) => setStayLoggedIn(e.target.checked)}
              className="w-4 h-4 text-blue-600 bg-gray-700 border-gray-600 rounded focus:ring-blue-500 ring-offset-gray-800 focus:ring-2 cursor-pointer"
            />
            <label htmlFor="stay-logged-in" className="ml-2 text-sm font-medium text-gray-300 cursor-pointer">
              Stay Logged In
            </label>
          </div>

          <button
            type="submit"
            className="w-full px-4 py-2 font-bold text-white bg-blue-600 rounded hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors"
          >
            Sign In
          </button>
        </form>

      </div>
    </div>
  );
}