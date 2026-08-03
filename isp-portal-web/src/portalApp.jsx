import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Login from './components/Login';
import ClientDashboard from './components/ClientDashboard';
import StaffDashboard from './components/StaffDashboard';
import StaffRegistration from './components/StaffRegistration';

export default function App() {
  return (
    <Router>
      <Routes>
        {/* Public Login */}
        <Route path="/" element={<Login />} />
        
        {/* Protected Areas */}
        <Route path="/client-dashboard" element={<ClientDashboard />} />
        <Route path="/staff-dashboard" element={<StaffDashboard />} />
        <Route path="/staff-register" element={<StaffRegistration />} />
      </Routes>
    </Router>
  );
}