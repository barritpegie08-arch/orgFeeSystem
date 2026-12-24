import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './auth';
import Layout from './components/Layout';
import Login from './pages/Login';
import ForceChangePassword from './pages/ForceChangePassword';
import Me from './pages/Me';

import SuperAdminOverview from './pages/superadmin/Overview';
import SuperAdminAccounts from './pages/superadmin/Accounts';
import SuperAdminTransactions from './pages/superadmin/Transactions';
import SuperAdminExpenses from './pages/superadmin/Expenses';

import AdminDashboard from './pages/admin/Dashboard';
import AdminFees from './pages/admin/Fees';
import AdminStaff from './pages/admin/Staff';

import TreasurerDashboard from './pages/treasurer/Dashboard';
import RecordPayment from './pages/treasurer/RecordPayment';
import TreasurerReceipts from './pages/treasurer/Receipts';
import ReceiptView from './pages/ReceiptView';

import AuditorDashboard from './pages/auditor/Dashboard';
import AuditorExpenses from './pages/auditor/Expenses';
import AuditorReport from './pages/auditor/Report';

import StudentDashboard from './pages/student/Dashboard';
import StudentFees from './pages/student/Fees';
import StudentReceipts from './pages/student/Receipts';

// Blocks a page until the right role is signed in.
function Guard({ roles, children }) {
  const { user, ready } = useAuth();
  if (!ready) return <div className="loading">Restoring session…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

// Sends each role to its home page.
function HomeRedirect() {
  const { user, ready, mustChangePassword } = useAuth();
  if (!ready) return <div className="loading">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (mustChangePassword) return <Navigate to="/force-change-password" replace />;
  const home = { SUPERADMIN: '/sa', ADMIN: '/ad', TREASURER: '/tr', AUDITOR: '/au', STUDENT: '/st' };
  return <Navigate to={home[user.role] || '/login'} replace />;
}

export default function App() {
  const { user, ready, mustChangePassword } = useAuth();

  if (!ready) return <div className="loading">Loading…</div>;

  // First-login gate: a student with the default password must change it first.
  if (user && mustChangePassword) {
    return (
      <Routes>
        <Route path="*" element={<ForceChangePassword />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={user ? <HomeRedirect /> : <Login />} />
      <Route path="/force-change-password" element={<ForceChangePassword />} />
      <Route path="/" element={<HomeRedirect />} />

      <Route element={<Guard roles={null}><Layout /></Guard>}>
        <Route path="/me" element={<Me />} />
        <Route path="/receipts/:receiptNo" element={<ReceiptView />} />

        {/* Super Admin */}
        <Route path="/sa" element={<Guard roles={['SUPERADMIN']}><SuperAdminOverview /></Guard>} />
        <Route path="/sa/accounts" element={<Guard roles={['SUPERADMIN']}><SuperAdminAccounts /></Guard>} />
        <Route path="/sa/transactions" element={<Guard roles={['SUPERADMIN']}><SuperAdminTransactions /></Guard>} />
        <Route path="/sa/expenses" element={<Guard roles={['SUPERADMIN']}><SuperAdminExpenses /></Guard>} />

        {/* Admin */}
        <Route path="/ad" element={<Guard roles={['ADMIN']}><AdminDashboard /></Guard>} />
        <Route path="/ad/fees" element={<Guard roles={['ADMIN']}><AdminFees /></Guard>} />
        <Route path="/ad/staff" element={<Guard roles={['ADMIN']}><AdminStaff /></Guard>} />

        {/* Treasurer */}
        <Route path="/tr" element={<Guard roles={['TREASURER']}><TreasurerDashboard /></Guard>} />
        <Route path="/tr/record" element={<Guard roles={['TREASURER']}><RecordPayment /></Guard>} />
        <Route path="/tr/receipts" element={<Guard roles={['TREASURER']}><TreasurerReceipts /></Guard>} />

        {/* Auditor */}
        <Route path="/au" element={<Guard roles={['AUDITOR']}><AuditorDashboard /></Guard>} />
        <Route path="/au/expenses" element={<Guard roles={['AUDITOR']}><AuditorExpenses /></Guard>} />
        <Route path="/au/report" element={<Guard roles={['AUDITOR']}><AuditorReport /></Guard>} />

        {/* Student */}
        <Route path="/st" element={<Guard roles={['STUDENT']}><StudentDashboard /></Guard>} />
        <Route path="/st/fees" element={<Guard roles={['STUDENT']}><StudentFees /></Guard>} />
        <Route path="/st/receipts" element={<Guard roles={['STUDENT']}><StudentReceipts /></Guard>} />
      </Route>

      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
