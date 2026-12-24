// App shell: dark sidebar navigation + top bar. This is the web layout,
// intentionally different from the old desktop (Swing) window design.
import React from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth';
import { Avatar } from './ui';
import { Icons } from '../icons';

const ROLE_LABEL = {
  SUPERADMIN: 'Super Administrator',
  ADMIN: 'Administrator',
  TREASURER: 'Treasurer',
  AUDITOR: 'Auditor',
  STUDENT: 'Student',
};

const NAV = {
  SUPERADMIN: [
    { to: '/sa', icon: Icons.dashboard, label: 'Dashboard', end: true },
    { to: '/sa/accounts', icon: Icons.users, label: 'Account Management' },
    { to: '/sa/transactions', icon: Icons.swap, label: 'Transactions' },
    { to: '/sa/expenses', icon: Icons.expense, label: 'Expenses' },
  ],
  ADMIN: [
    { to: '/ad', icon: Icons.dashboard, label: 'Dashboard', end: true },
    { to: '/ad/fees', icon: Icons.fee, label: 'Fees' },
    { to: '/ad/staff', icon: Icons.users, label: 'Staff & Accounts' },
  ],
  TREASURER: [
    { to: '/tr', icon: Icons.dashboard, label: 'Dashboard', end: true },
    { to: '/tr/record', icon: Icons.wallet, label: 'Record Payment' },
    { to: '/tr/receipts', icon: Icons.receipt, label: 'Payment Receipts' },
  ],
  AUDITOR: [
    { to: '/au', icon: Icons.dashboard, label: 'Dashboard', end: true },
    { to: '/au/expenses', icon: Icons.expense, label: 'Record Expenses' },
    { to: '/au/report', icon: Icons.chart, label: 'Report' },
  ],
  STUDENT: [
    { to: '/st', icon: Icons.dashboard, label: 'My Balance', end: true },
    { to: '/st/fees', icon: Icons.fee, label: 'My Fees' },
    { to: '/st/receipts', icon: Icons.receipt, label: 'My Receipts' },
  ],
};

const TITLES = {
  '/sa': ['Super Admin', 'System-wide overview of users, organizations and collections'],
  '/sa/accounts': ['Account Management', 'All member accounts, passwords and activation'],
  '/sa/transactions': ['Transactions', 'Every recorded payment across all organizations'],
  '/sa/expenses': ['Expenses', 'Every recorded expense across all organizations'],
  '/ad': ['Organization Dashboard', 'Your organization at a glance'],
  '/ad/fees': ['Fees', 'Fee templates and per-student assessments'],
  '/ad/staff': ['Staff & Accounts', 'Member accounts of your organization'],
  '/tr': ['Treasurer Dashboard', 'Collections today and overall'],
  '/tr/record': ['Record Payment', 'Search a student and settle fees'],
  '/tr/receipts': ['Payment Receipts', 'Issued receipts with printable copies'],
  '/au': ['Auditor Dashboard', 'Collected, spent, and balance left'],
  '/au/expenses': ['Record Expenses', 'Log organization spending'],
  '/au/report': ['Financial Report', 'Payments and expenses, filterable and printable'],
  '/st': ['My Balance', 'Your fees, payments and receipts'],
  '/st/fees': ['My Fees', 'What is charged, paid, and still open'],
  '/st/receipts': ['My Receipts', 'Proof of payments you have made'],
  '/me': ['My Profile', 'View and edit your account information'],
};

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const items = NAV[user.role] || [];
  const [title, sub] = TITLES[location.pathname] || ['OrgFee System', ''];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="logo">OF</div>
          <div>OrgFee System</div>
        </div>
        <div className="org-line">{user.orgName || 'System-wide administration'}</div>
        <nav className="nav">
          <div className="section">Menu</div>
          {items.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? 'active' : '')}>
              <item.icon /> {item.label}
            </NavLink>
          ))}
          <div className="spacer" />
          <div className="whoami">
            <Avatar name={user.fullName || user.username} />
            <div>
              <div className="name">{user.fullName || user.username}</div>
              <div className="role">{ROLE_LABEL[user.role] || user.role}</div>
            </div>
          </div>
        </nav>
      </aside>

      <div className="main">
        <header className="topbar">
          <div>
            <h1>{title}</h1>
            {sub && <div className="sub">{sub}</div>}
          </div>
          <div className="right userchip">
            <div className="meta">
              <div className="n">{user.fullName || user.username}</div>
              <div className="r">{ROLE_LABEL[user.role] || user.role}</div>
            </div>
            <Avatar name={user.fullName || user.username} onClick={() => navigate('/me')} />
            <button className="btn ghost small" onClick={() => { logout(); navigate('/login'); }}>
              <Icons.logout size={14} /> Logout
            </button>
          </div>
        </header>
        <div className="content">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
