import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { Note } from '../components/ui';

// Shown when must_change_password = 1 (fresh student accounts use the default
// password "password"). The app stays on this screen until the password is
// changed — same behaviour as the desktop app's forced change.
export default function ForceChangePassword() {
  const { user, setMustChange, logout } = useAuth();
  const navigate = useNavigate();
  const [oldPw, setOld] = useState('');
  const [newPw, setNew] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const strength = (pw) => {
    let s = 0;
    if (pw.length >= 4) s++;
    if (pw.length >= 8) s++;
    if (/[0-9]/.test(pw) && /[a-zA-Z]/.test(pw)) s++;
    return s;
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!oldPw || !newPw || !confirm) return setError('Fill in all three password fields.');
    if (newPw !== confirm) return setError('New password and confirmation do not match.');
    setBusy(true);
    try {
      await api.put('/api/me/password', { oldPassword: oldPw, newPassword: newPw });
      setMustChange(false);
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-right" style={{ minHeight: '100vh' }}>
      <form className="login-card card" style={{ padding: 30 }} onSubmit={submit}>
        <h3 style={{ margin: '0 0 4px' }}>Change your password</h3>
        <div className="card-sub" style={{ marginBottom: 16 }}>
          Signed in as <b>{user?.username}</b>. For security, set a new password before continuing.
        </div>
        {error && <Note kind="error">{error}</Note>}

        <div className="field">
          <label>Old / current password</label>
          <input type="password" value={oldPw} onChange={(e) => setOld(e.target.value)} autoFocus />
        </div>
        <div className="field">
          <label>New password</label>
          <input type="password" value={newPw} onChange={(e) => setNew(e.target.value)} />
          <div className="pw-meter">
            {[0, 1, 2].map((i) => (
              <span key={i} className={strength(newPw) > i ? 'on' : ''} />
            ))}
          </div>
        </div>
        <div className="field">
          <label>Confirm new password</label>
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn primary" style={{ flex: 1 }} disabled={busy}>
            {busy ? 'Saving…' : 'Save new password'}
          </button>
          <button type="button" className="btn ghost" onClick={() => { logout(); navigate('/login'); }}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
