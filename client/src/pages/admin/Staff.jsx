import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { Card, Table, Loading, Note, Modal, Field, Chip } from '../../components/ui';
import { Icons } from '../../icons';

// Staff & Accounts — org members with logins; remove accounts; the
// "Add User & Staff" dialog (with optional School ID lookup) from JAdmin.
export default function Staff() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: '', schoolId: '', role: 'TREASURER', username: '', password: '', confirm: '' });
  const [lookup, setLookup] = useState(null); // found student name

  const load = async () => {
    setData(await api.get('/api/admin/members'));
  };

  useEffect(() => { load().catch((e) => setMsg({ kind: 'error', text: e.message })); }, []);

  if (!data) return <Loading />;

  // Typing a school ID previews the student's name (same as the desktop app).
  const lookupStudent = async (schoolId) => {
    setForm((f) => ({ ...f, schoolId }));
    setLookup(null);
    if (!schoolId.trim()) return;
    try {
      const r = await api.get(`/api/admin/students/${encodeURIComponent(schoolId.trim())}`);
      setLookup(r.student?.fullName || null);
    } catch {
      setLookup(null);
    }
  };

  const addMember = async (e) => {
    e.preventDefault();
    setMsg(null);
    if (form.password !== form.confirm) return setMsg({ kind: 'error', text: 'Password and confirmation do not match.' });
    setBusy(true);
    try {
      const r = await api.post('/api/admin/members', {
        name: form.name,
        schoolId: form.schoolId,
        role: form.role,
        username: form.username,
        password: form.password,
      });
      setMsg({ kind: 'success', text: r.message });
      setShowAdd(false);
      setForm({ name: '', schoolId: '', role: 'TREASURER', username: '', password: '', confirm: '' });
      setLookup(null);
      load().catch(() => {});
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (m) => {
    setMsg(null);
    if (!window.confirm(`Remove account "${m.username}" (${m.fullName})? This cannot be undone.`)) return;
    try {
      const r = await api.del(`/api/admin/members/${m.userId}`);
      setMsg({ kind: 'success', text: r.message });
      load().catch(() => {});
    } catch (e) {
      setMsg({ kind: 'error', text: e.message });
    }
  };

  return (
    <div>
      {msg && <Note kind={msg.kind}>{msg.text}</Note>}

      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
          <div>
            <h3>Staff accounts</h3>
            <div className="card-sub">Members of your organization. Students are managed by the Super Admin.</div>
          </div>
          <button className="btn primary" onClick={() => setShowAdd(true)}>
            <Icons.plus size={15} /> Add User & Staff
          </button>
        </div>

        <Table
          columns={[
            { label: 'Full Name', render: (r) => <b>{r.fullName}</b> },
            { label: 'Username', render: (r) => r.username },
            { label: 'Role', render: (r) => <Chip tone="blue">{r.role}</Chip> },
            {
              label: 'Status',
              render: (r) =>
                r.isActive === null ? <Chip tone="gray">NO ACCOUNT</Chip> : r.isActive ? <Chip tone="green">ACTIVE</Chip> : <Chip tone="red">DEACTIVATED</Chip>,
            },
            {
              label: 'Actions',
              render: (r) => (
                <button className="btn danger small" onClick={() => remove(r)} disabled={!r.userId}>
                  <Icons.trash size={13} /> Remove
                </button>
              ),
            },
          ]}
          rows={data.members}
          empty="No staff members yet."
        />
      </Card>

      {showAdd && (
        <Modal title="Add User & Staff" onClose={() => setShowAdd(false)}>
          <form onSubmit={addMember}>
            <Field label="Name">
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus required />
            </Field>
            <Field label="School ID (optional — links the member to a student record)">
              <input value={form.schoolId} onChange={(e) => lookupStudent(e.target.value)} placeholder="e.g. 2026200301" />
              {lookup && <Note kind="success">Found student: {lookup}</Note>}
            </Field>
            <div className="row">
              <Field label="Role">
                <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  <option>ADMIN</option>
                  <option>TREASURER</option>
                  <option>AUDITOR</option>
                </select>
              </Field>
              <Field label="Username">
                <input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
              </Field>
            </div>
            <div className="row">
              <Field label="Password">
                <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
              </Field>
              <Field label="Confirm password">
                <input type="password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} required />
              </Field>
            </div>
            <div className="actions">
              <button type="button" className="btn ghost" onClick={() => setShowAdd(false)}>Cancel</button>
              <button className="btn primary" disabled={busy}>{busy ? 'Creating…' : 'Add user'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
