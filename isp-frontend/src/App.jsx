
import { HashRouter as Router, Routes, Route } from 'react-router-dom';
import Login from './components/Login';
import ProtectedRoute from './components/ProtectedRoute';
import ClientDashboard from './components/ClientDashboard';
import ModemEncoding from './components/ModemEncoding';
import AdminLayout from './components/AdminLayout';
import NapBoxes from './components/NapBoxes'; // 👈 NEW IMPORT
import ClientRegistration from './components/ClientRegistration';
import SubscriptionPlans from './components/SubscriptionPlans';
import RecordISP from './components/RecordISP';
import Billing from './components/Billing';
import MonthlyListing from './components/MonthlyListing';
import MikrotikDashboard from './components/MikrotikDashboard';
import ClientUsage from './components/ClientUsage';
import StaffDashboard from './components/StaffDashboard';
import ClientProfile from './components/ClientProfile';
import SupportDesk from './components/SupportDesk';
// --- TEMPORARY PLACEHOLDER PAGES ---
const ClientPortal = () => <div className="min-h-screen p-10 text-white bg-gray-900"><h1 className="text-3xl">👤 Client Portal</h1><p>Your bills and plan details go here.</p></div>;
const StaffProfile = () => <div className="min-h-screen p-10 text-white bg-gray-900"><h1 className="text-3xl">👷 Staff Portal</h1><p>Installations and pending jobs go here.</p></div>;
// -----------------------------------

export default function App() {
 

  return (
    <Router>
      <Routes>
        {/* Public Route */}
        <Route path="/" element={<Login />} />



         
        <Route 
          path="/admin/support" 
          element={
            <ProtectedRoute allowedRoles={['admin', 'tech']}>
              <AdminLayout>
                <SupportDesk />
              </AdminLayout>
            </ProtectedRoute>
          } 
        />




        {/* Protected Admin Routes */}
        <Route 
          path="/admin" 
          element={
            <ProtectedRoute allowedRoles={['admin', 'tech']}>
              <AdminLayout>
                <ClientDashboard />
              </AdminLayout>
            </ProtectedRoute>
          } 
        />
        
        <Route 
          path="/admin/client/:id" 
          element={
            <ProtectedRoute allowedRoles={['admin', 'tech']}>
              <AdminLayout>
                <ClientProfile />
              </AdminLayout>
            </ProtectedRoute>
          } 
        />
          
<Route 
  path="/admin/mikrotik/clients" 
  element={
    <ProtectedRoute allowedRoles={['admin', 'tech']}>
      <AdminLayout>
        <ClientUsage />
      </AdminLayout>
    </ProtectedRoute>
  } 
/>


                
        <Route 
          path="/admin/plans" 
          element={
            <ProtectedRoute allowedRoles={['admin', 'tech']}>
              <AdminLayout>
                <SubscriptionPlans />
              </AdminLayout>
            </ProtectedRoute>
          } 
        />
        
        <Route 
          path="/admin/staff" 
          element={
            <ProtectedRoute allowedRoles={['admin', 'tech']}>
              <AdminLayout>
                <StaffDashboard />
              </AdminLayout>
            </ProtectedRoute>
          } 
        />




<Route 
  path="/admin/mikrotik" 
  element={
    <ProtectedRoute allowedRoles={['admin', 'tech']}>
      <AdminLayout>
        <MikrotikDashboard />
      </AdminLayout>
    </ProtectedRoute>
  } 
/>

<Route 
  path="/tech/record-isp" 
  element={
    <ProtectedRoute allowedRoles={['tech']}>
      <AdminLayout>
        <RecordISP />
      </AdminLayout>
    </ProtectedRoute>
  } 
/>
<Route 
  path="/admin/billing" 
  element={
    <ProtectedRoute allowedRoles={['admin', 'tech']}>
      <AdminLayout>
        <Billing />
      </AdminLayout>
    </ProtectedRoute>
  } 
/>
        <Route 
          path="/admin/monthly-listing" 
          element={
            <ProtectedRoute allowedRoles={['admin', 'tech']}>
              <AdminLayout>
                <MonthlyListing />
              </AdminLayout>
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/admin/register" 
          element={
            <ProtectedRoute allowedRoles={['admin', 'tech']}>
              <AdminLayout>
                <ClientRegistration />
              </AdminLayout>
            </ProtectedRoute>
          } 
        />


        {/* 👇 FIXED: Now protected, wrapped in layout, and matches sidebar path! */}
        <Route 
          path="/admin/network" 
          element={
            <ProtectedRoute allowedRoles={['admin', 'tech']}>
              <AdminLayout>
                <ModemEncoding />
              </AdminLayout>
            </ProtectedRoute>
          } 
        />
        {/* 👇 NEW: GIS Dashboard / NAP Boxes Route */}
        <Route 
          path="/admin/nap-boxes" 
          element={
            <ProtectedRoute allowedRoles={['admin', 'tech']}>
              <AdminLayout>
                <NapBoxes />
              </AdminLayout>
            </ProtectedRoute>
          } 
        />

        {/* Protected Client/Staff Routes */}
        <Route 
          path="/client-profile" 
          element={
            <ProtectedRoute allowedRoles={['client']}>
              <ClientPortal />
            </ProtectedRoute>
          } 
        />

        <Route 
          path="/staff-profile" 
          element={
            <ProtectedRoute allowedRoles={['lineman', 'repairman']}>
              <StaffProfile />
            </ProtectedRoute>
          } 
        />
      </Routes>
    </Router>
  );
}