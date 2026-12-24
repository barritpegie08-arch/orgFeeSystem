import React, { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { Card, Field, Note, Loading, Chip, Avatar } from '../components/ui';
import { fmtDateTime } from '../api';

// Me page — view and edit your own profile (new feature).
export default function Me() {
  const { user, setMustChange } = useAuth();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState(null);
  const [pwMsg, setPwMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState({ oldPassword: '', newPassword: '', confirm: '' });

  const load = async () => {
    const me = await api.get('/api/me');
    setData(me);
    setForm({
      fullName: me.profile.fullName || '',
      email: me.profile.email || '',
      phone: me.profile.phone || '',
      bio: me.profile.bio || '',
      avatarColor: me.profile.avatarColor || '#0f766e',
      student: me.student
        ? { firstName: me.student.firstName || '', lastName: me.student.lastName || '', section: me.student.section || '' }
        : null,
    });
  };

  useEffect(() => { load().catch((e) => setMsg({ kind: 'error', text: e.message })); }, []);

  if (!data || !form) return <Loading />;

  const save = async (e) => {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const r = await api.put('/api/me', form);
      setMsg({ kind: 'success', text: r.message });
      await load();
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const changePw = async (e) => {
    e.preventDefault();
    setPwMsg(null);
    if (pw.newPassword !== pw.confirm) return setPwMsg({ kind: 'error', text: 'New passwords do not match.' });
    setBusy(true);
    try {
      const r = await api.put('/api/me/password', { oldPassword: pw.oldPassword, newPassword: pw.newPassword });
      setPwMsg({ kind: 'success', text: r.message });
      setMustChange(false);
      setPw({ oldPassword: '', newPassword: '', confirm: '' });
    } catch (err) {
      setPwMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const roleTone = { ADMIN: 'blue', TREASURER: 'green', AUDITOR: 'amber', STUDENT: 'gray', SUPERADMIN: 'red' };

  return (
    <div className="grid cols-2" style={{ alignItems: 'start' }}>
      <Card title="Profile" sub="Update your personal information, then press Save.">
        {msg && <Note kind={msg.kind}>{msg.text}</Note>}
        <form onSubmit={save}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 16 }}>
            <Avatar name={form.fullName || data.user.username} color={form.avatarColor} />
            <div>
              <div style={{ fontWeight: 700 }}>{data.user.username}</div>
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <Chip tone={roleTone[data.user.role] || 'gray'}>{data.user.role}</Chip>
                {data.user.orgName && <Chip tone="blue">{data.user.orgName}</Chip>}
              </div>
            </div>
          </div>

          <Field label="Full name">
            <input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </Field>
          <div className="row">
            <Field label="Email">
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label="Phone">
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
          </div>
          <Field label="Short bio">
            <textarea value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="A sentence about you (optional)" />
          </Field>
          <Field label="Avatar color">
            <input type="color" value={form.avatarColor} onChange={(e) => setForm({ ...form, avatarColor: e.target.value })} style={{ height: 40, padding: 4, width: 80 }} />
          </Field>

          {form.student && (
            <>
              <h3 style={{ margin: '10px 0 10px', fontSize: 13, textTransform: 'uppercase', letterSpacing: 1, color: '#64748b' }}>
                Student record — {data.student.schoolId} · {data.student.department}
              </h3>
              <div className="row">
                <Field label="First name">
                  <input value={form.student.firstName} onChange={(e) => setForm({ ...form, student: { ...form.student, firstName: e.target.value } })} />
                </Field>
                <Field label="Last name">
                  <input value={form.student.lastName} onChange={(e) => setForm({ ...form, student: { ...form.student, lastName: e.target.value } })} />
                </Field>
                <Field label="Section">
                  <input value={form.student.section} onChange={(e) => setForm({ ...form, student: { ...form.student, section: e.target.value } })} />
                </Field>
              </div>
            </>
          )}

          <button className="btn primary" disabled={busy}>Save changes</button>
        </form>
      </Card>

      <div className="grid" style={{ alignContent: 'start' }}>
        <Card title="Account" sub="Login details managed by the system.">
          <div className="kv" style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 6, fontSize: 13.5 }}>
            <div style={{ color: '#64748b' }}>Username</div><div><b>{data.user.username}</b></div>
            <div style={{ color: '#64748b' }}>Role</div><div>{data.user.role}</div>
            <div style={{ color: '#64748b' }}>Organization</div><div>{data.user.orgName || '— (system-wide / student)'}</div>
            <div style={{ color: '#64748b' }}>Member since</div><div>{fmtDateTime(data.user.joined)}</div>
          </div>
        </Card>

        <Card title="Change password" sub="Minimum 4 characters; must differ from the old one.">
          {pwMsg && <Note kind={pwMsg.kind}>{pwMsg.text}</Note>}
          <form onSubmit={changePw}>
            <Field label="Old password">
              <input type="password" value={pw.oldPassword} onChange={(e) => setPw({ ...pw, oldPassword: e.target.value })} />
            </Field>
            <div className="row">
              <Field label="New password">
                <input type="password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
              </Field>
              <Field label="Confirm new password">
                <input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
              </Field>
            </div>
            <button className="btn dark" disabled={busy}>Update password</button>
          </form>
        </Card>
      </div>
    </div>
  );
}
