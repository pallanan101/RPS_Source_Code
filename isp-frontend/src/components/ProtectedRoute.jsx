import { Navigate } from 'react-router-dom';
import { jwtDecode } from 'jwt-decode';

export default function ProtectedRoute({ children, allowedRoles }) {
  // 1. Check if they have a VIP pass at all
  const token = localStorage.getItem('token');
  const role = localStorage.getItem('role');

  if (!token) {
    // No token? Kick them to the login screen immediately
    return <Navigate to="/" replace />;
  }

  // 1.5 Check if the VIP pass is expired
  try {
    const decoded = jwtDecode(token);
    const stayLoggedIn = localStorage.getItem('stayLoggedIn') === 'true';
    if (!stayLoggedIn && decoded.exp && decoded.exp * 1000 < Date.now()) {
      localStorage.clear();
      return <Navigate to="/" replace />;
    }
  } catch (e) {
    localStorage.clear();
    return <Navigate to="/" replace />;
  }

  // 2. Check if their specific role is allowed on this page
  if (allowedRoles && !allowedRoles.includes(role)) {
    // If they have a token but the wrong role, force them to their correct home page
    // Since this app is now Admin/Tech only, we kick unauthorized roles back to login
    localStorage.clear(); // Clear the session
    return <Navigate to="/" replace />;
  }

  // 3. If they pass all checks, render the page they asked for!
  return children;
}