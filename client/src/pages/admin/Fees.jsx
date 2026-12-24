import React, { useEffect, useState } from 'react';
import { api, peso } from '../../api';
import { Card, Table, Loading, Note, Modal, Field, StatusChip } from '../../components/ui';
import { Icons } from '../../icons';

// Fees — list every assessment of this organization (search + filters) and
// the "Add Student Fee" dialog from the desktop JAdmin frame.
export default function Fees() {
  const [data, setData] = useState(null);
  const [options, setOptions] = useState(null);
  const [filters, setFilters] = useState({ search: '', year: '', semester: '' });
  const [msg, setMsg] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ feeName: '', amount: '', semester: '1st Semester', academicYear: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/api/meta/options').then(setOptions).catch(() => {});
  }, []);

  const load = async () => {
    const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
    setData(await api.get(`/api/admin/fees${qs ? `?${qs}` : ''}`));
  };

  useEffect(() => { load().catch((e) => setMsg({ kind: 'error', text: e.message })); }, [filters]);

  if (!data || !options) return <Loading />;

  const addFee = async (e) => {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const r = await api.post('/api/admin/fees', form);
      setMsg({ kind: 'success', text: r.message });
      setShowAdd(false);
      setForm({ feeName: '', amount: '', semester: '1st Semester', academicYear: '' });
      load().catch(() => {});
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {msg && <Note kind={msg.kind}>{msg.text}</Note>}

      <Card style={{ marginBottom: 16 }}>
        <div className="filterbar" style={{ marginBottom: 0 }}>
          <div className="f" style={{ flex: 2 }}>
            <label>Search student name</label>
            <input value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} placeholder="Type a student's name…" />
          </div>
          <div className="f">
            <label>School Year</label>
            <select value={filters.year} onChange={(e) => setFilters({ ...filters, year: e.target.value })}>
              <option value="">All years</option>
              {options.academicYears.map((y) => <option key={y}>{y}</option>)}
            </select>
          </div>
          <div className="f">
            <label>Semester</label>
            <select value={filters.semester} onChange={(e) => setFilters({ ...filters, semester: e.target.value })}>
              <option value="">All semesters</option>
              <option>1st Semester</option>
              <option>2nd Semester</option>
            </select>
          </div>
          <button className="btn primary" onClick={() => setShowAdd(true)}>
            <Icons.plus size={15} /> Add Student Fee
          </button>
        </div>
      </Card>

      <Card>
        <Table
          columns={[
            { label: 'Student', render: (r) => <b>{r.studentName}</b> },
            { label: 'Fee', render: (r) => r.feeName },
            { label: 'Department', render: (r) => r.department },
            { label: 'School Year', render: (r) => r.academicYear },
            { label: 'Semester', render: (r) => r.semester },
            { label: 'Assessed', num: true, render: (r) => peso(r.amount) },
            { label: 'Paid', num: true, render: (r) => peso(r.amountPaid) },
            { label: 'Status', render: (r) => <StatusChip status={r.status} /> },
          ]}
          rows={data.fees}
          empty="No fees recorded for these filters yet."
        />
      </Card>

      {showAdd && (
        <Modal title="Add Student Fee" onClose={() => setShowAdd(false)}>
          <form onSubmit={addFee}>
            <Note kind="info">
              Creates/updates the fee template for your organization, then charges every eligible
              student (department orgs charge only their department; school-wide orgs charge everyone).
              Students without this fee yet are charged — "Miscellaneous" can be charged repeatedly.
            </Note>
            <Field label="Fee name">
              <input value={form.feeName} onChange={(e) => setForm({ ...form, feeName: e.target.value })} autoFocus required />
            </Field>
            <div className="row">
              <Field label="Amount ₱">
                <input type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
              </Field>
              <Field label="Semester">
                <select value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })}>
                  <option>1st Semester</option>
                  <option>2nd Semester</option>
                </select>
              </Field>
              <Field label="School year">
                <select value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} required>
                  <option value="">Select…</option>
                  {options.academicYears.map((y) => <option key={y}>{y}</option>)}
                </select>
              </Field>
            </div>
            <div className="actions">
              <button type="button" className="btn ghost" onClick={() => setShowAdd(false)}>Cancel</button>
              <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save & charge students'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
