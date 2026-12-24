import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { Card, Chip, Table, Loading, Note, Modal, Field } from '../../components/ui';
import { Icons } from '../../icons';

// Account Management — every staff account, with org/role/name filters,
// password reset and activate/deactivate.
export default function Accounts() {
  const [data, setData] = useState(null);
  const [filters, setFilters] = useState({ org: '', role: '', search: '' });
  const [msg, setMsg] = useState(null);
  const [pwModal, setPwModal] = useState(null); // { username }
  const [newPw, setNewPw] = useState('');

  const load = async () => {
    const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
    setData(await api.get(`/api/superadmin/accounts${qs ? `?${qs}` : ''}`));
  };

  useEffect(() => { load().catch((e) => setMsg({ kind: 'error', text: e.message })); }, [filters]);

  if (!data) return <Loading />;

  const toggleStatus = async (acc) => {
    setMsg(null);
    try {
      const r = await api.put(`/api/superadmin/accounts/${encodeURIComponent(acc.username)}/status`, { isActive: !acc.isActive });
      setMsg({ kind: 'success', text: r.message });
      load().catch(() => {});
    } catch (e) {
      setMsg({ kind: 'error', text: e.message });
    }
  };

  const resetPassword = async () => {
    setMsg(null);
    try {
      const r = await api.put('/api/superadmin/accounts/password', { username: pwModal.username, newPassword: newPw });
      setMsg({ kind: 'success', text: r.message });
      setPwModal(null);
      setNewPw('');
    } catch (e) {
      setMsg({ kind: 'error', text: e.message });
    }
  };

  return (
    <div>
      {msg && <Note kind={msg.kind}>{msg.text}</Note>}

      <Card style={{ marginBottom: 16 }}>
        <div className="filterbar" style={{ marginBottom: 0 }}>
          <div className="f">
            <label>Organization</label>
            <select value={filters.org} onChange={(e) => setFilters({ ...filters, org: e.target.value })}>
              <option value="">All organizations</option>
              {data.filterOrgs.map((o) => <option key={o}>{o}</option>)}
            </select>
          </div>
          <div className="f">
            <label>Role</label>
            <select value={filters.role} onChange={(e) => setFilters({ ...filters, role: e.target.value })}>
              <option value="">All roles</option>
              {data.filterRoles.map((r) => <option key={r}>{r}</option>)}
            </select>
          </div>
          <div className="f" style={{ flex: 2 }}>
            <label>Search name or username</label>
            <input value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} placeholder="Type to filter…" />
          </div>
        </div>
      </Card>

      <Card>
        <Table
          columns={[
            { label: 'Organization', render: (r) => r.org },
            { label: 'Full Name', render: (r) => <b>{r.fullName}</b> },
            { label: 'Username', render: (r) => (r.username === '(no account)' ? <span style={{ color: '#94a3b8' }}>(no account)</span> : r.username) },
            { label: 'Role', render: (r) => <Chip tone="blue">{r.role}</Chip> },
            { label: 'Status', render: (r) => (r.isActive ? <Chip tone="green">ACTIVE</Chip> : <Chip tone="red">DEACTIVATED</Chip>) },
            {
              label: 'Actions',
              render: (r) => (
                <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                  <button className="btn ghost small" onClick={() => { setPwModal(r); setNewPw(''); }}>
                    <Icons.lock size={13} /> Password
                  </button>
                  {r.username !== '(no account)' && (
                    r.isActive ? (
                      <button className="btn danger small" onClick={() => toggleStatus(r)}>Deactivate</button>
                    ) : (
                      <button className="btn small primary" onClick={() => toggleStatus(r)}>Activate</button>
                    )
                  )}
                </div>
              ),
            },
          ]}
          rows={data.accounts}
          empty="No accounts match the filters."
        />
      </Card>

      {pwModal && (
        <Modal title={`Reset password — ${pwModal.username}`} onClose={() => setPwModal(null)}>
          <Field label="New password">
            <input value={newPw} onChange={(e) => setNewPw(e.target.value)} autoFocus />
          </Field>
          <div className="actions">
            <button className="btn ghost" onClick={() => setPwModal(null)}>Cancel</button>
            <button className="btn primary" onClick={resetPassword}>Save password</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
