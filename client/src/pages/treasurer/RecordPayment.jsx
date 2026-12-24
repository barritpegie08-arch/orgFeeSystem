import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, peso } from '../../api';
import { Card, Table, Loading, Note, Field, StatusChip, Chip } from '../../components/ui';
import { Icons } from '../../icons';

// Record Payment — search a student by school ID, tick the fees to settle,
// enter the exact amount tendered, save (one receipt). Same flow as JTreasurer.
export default function RecordPayment() {
  const navigate = useNavigate();
  const [options, setOptions] = useState(null);
  const [filters, setFilters] = useState({ feeName: '', year: '', semester: '' });
  const [schoolId, setSchoolId] = useState('');
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [tendered, setTendered] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/api/meta/options').then(setOptions).catch(() => {});
  }, []);

  useEffect(() => {
    if (result) {
      const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
      api
        .get(`/api/treasurer/students/${encodeURIComponent(result.schoolId)}${qs ? `?${qs}` : ''}`)
        .then(setResult)
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  const search = async (e) => {
    e.preventDefault();
    setMsg(null);
    setResult(null);
    setSelected(new Set());
    setTendered('');
    if (!schoolId.trim()) return setMsg({ kind: 'error', text: 'Enter a school ID first.' });
    try {
      const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
      const r = await api.get(`/api/treasurer/students/${encodeURIComponent(schoolId.trim())}${qs ? `?${qs}` : ''}`);
      setResult(r);
      if (r.fees.length === 0) setMsg({ kind: 'info', text: 'Student found, but no fees match the current filters.' });
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    }
  };

  const due = result
    ? result.fees.filter((f) => selected.has(f.assessmentId)).reduce((s, f) => s + f.balance, 0)
    : 0;
  const differentYears =
    result && new Set(result.fees.filter((f) => selected.has(f.assessmentId)).map((f) => f.academicYear)).size > 1;

  const toggle = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const save = async () => {
    setMsg(null);
    setBusy(true);
    try {
      const r = await api.post('/api/treasurer/payments', {
        studentId: result.student.studentId,
        assessmentIds: [...selected],
        amountTendered: Number(tendered),
      });
      navigate(`/receipts/${encodeURIComponent(r.receiptNo)}`);
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
      setBusy(false);
    }
  };

  return (
    <div>
      {msg && <Note kind={msg.kind}>{msg.text}</Note>}

      <Card style={{ marginBottom: 16 }}>
        <form onSubmit={search}>
          <div className="filterbar" style={{ marginBottom: 0 }}>
            <div className="f" style={{ flex: 1.4 }}>
              <label>School ID</label>
              <input value={schoolId} onChange={(e) => setSchoolId(e.target.value)} placeholder="e.g. 2026200301" autoFocus />
            </div>
            <div className="f">
              <label>Fee name</label>
              <select value={filters.feeName} onChange={(e) => setFilters({ ...filters, feeName: e.target.value })}>
                <option value="">All fees</option>
                {(options?.feeNames || []).map((f) => <option key={f}>{f}</option>)}
              </select>
            </div>
            <div className="f">
              <label>School year</label>
              <select value={filters.year} onChange={(e) => setFilters({ ...filters, year: e.target.value })}>
                <option value="">All years</option>
                {(options?.academicYears || []).map((y) => <option key={y}>{y}</option>)}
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
            <button className="btn primary"><Icons.search size={15} /> Search</button>
          </div>
        </form>
      </Card>

      {result && (
        <>
          <Card style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <Chip tone="blue">{result.student.schoolId}</Chip>
              <b style={{ fontSize: 16 }}>{result.student.name}</b>
              <span style={{ color: '#64748b' }}>{result.student.department}</span>
            </div>
          </Card>

          <Card title="Fees" sub="Tick the fees to settle, then enter the amount tendered below.">
            <Table
              columns={[
                {
                  label: 'Pay',
                  render: (r) =>
                    r.status === 'paid' ? (
                      <input type="checkbox" disabled />
                    ) : (
                      <input
                        type="checkbox"
                        checked={selected.has(r.assessmentId)}
                        onChange={() => toggle(r.assessmentId)}
                      />
                    ),
                },
                { label: 'Fee', render: (r) => <b>{r.feeName}</b> },
                { label: 'School Year', render: (r) => r.academicYear },
                { label: 'Semester', render: (r) => r.semester },
                { label: 'Assessed', num: true, render: (r) => peso(r.amount) },
                { label: 'Paid', num: true, render: (r) => peso(r.amountPaid) },
                { label: 'Balance', num: true, render: (r) => (r.balance > 0 ? peso(r.balance) : '—') },
                { label: 'Status', render: (r) => <StatusChip status={r.status} /> },
              ]}
              rows={result.fees}
              empty="No fees for this student in your organization."
            />

            {result.fees.length > 0 && (
              <div style={{ display: 'flex', gap: 16, alignItems: 'flex-end', marginTop: 16, flexWrap: 'wrap' }}>
                <div>
                  <div className="stat-label" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.8, color: '#64748b', fontWeight: 700 }}>
                    Total due
                  </div>
                  <div style={{ fontSize: 22, fontWeight: 800 }}>{peso(due)}</div>
                </div>
                <div style={{ width: 220 }}>
                  <Field label="Amount tendered (exact)">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={tendered}
                      onChange={(e) => setTendered(e.target.value)}
                      placeholder={due.toFixed(2)}
                      disabled={selected.size === 0}
                    />
                  </Field>
                </div>
                <button
                  className="btn primary"
                  onClick={save}
                  disabled={busy || selected.size === 0 || !tendered || differentYears}
                  title={differentYears ? 'Settle one school year at a time.' : undefined}
                >
                  {busy ? 'Saving…' : 'Save Payment'}
                </button>
                {differentYears && <Note kind="error">The selected fees belong to different school years — settle one year at a time.</Note>}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
