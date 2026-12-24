import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { Icons } from '../icons';
import { Note } from '../components/ui';

// Login page — split-screen design (new layout, nothing like the old Swing UI).
export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!username || !password) {
      setError('Please fill in the necessary fields.');
      return;
    }
    setBusy(true);
    try {
      const data = await api.post('/api/auth/login', { username, password });
      // The server stores the JWT in an httpOnly cookie — nothing to keep here.
      login(data.user, data.mustChangePassword);
      navigate(data.mustChangePassword ? '/force-change-password' : '/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <div className="login-left">
        <h1>Organization<br />Fee System</h1>
        <p className="tag">Collect, track and audit school-organization fees in one place.</p>
        <ul>
          <li><span className="dot"><Icons.wallet size={14} /></span> Treasurers record multi-fee payments and issue receipts instantly.</li>
          <li><span className="dot"><Icons.expense size={14} /></span> Auditors log expenses and generate balanced financial reports.</li>
          <li><span className="dot"><Icons.student size={14} /></span> Students see their balance, paid fees and receipts anytime.</li>
          <li><span className="dot"><Icons.lock size={14} /></span> Every sensitive action is written to the audit trail.</li>
        </ul>
      </div>

      <div className="login-right">
        <div className="login-card">
          <form className="card" onSubmit={submit}>
            <div className="login-logo">OF</div>
            <h3 style={{ margin: '0 0 2px' }}>Welcome back</h3>
            <div className="card-sub" style={{ marginBottom: 18 }}>Sign in to your organization account.</div>

            {error && <Note kind="error">{error}</Note>}

            <div className="field">
              <label>Username</label>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. soce-admin or a school ID"
                autoFocus
              />
            </div>
            <div className="field">
              <label>Password</label>
              <input
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
              />
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 500, cursor: 'pointer', marginTop: 4 }}>
                <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} style={{ width: 'auto' }} />
                Show password
              </label>
            </div>

            <button className="btn primary" style={{ width: '100%', marginTop: 6 }} disabled={busy}>
              {busy ? 'Signing in…' : 'Login'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
