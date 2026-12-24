import React, { useEffect, useState } from 'react';
import { api, peso } from '../../api';
import { Card, Loading, Note, Field } from '../../components/ui';
import { Icons } from '../../icons';

// Record Expenses — name + amount + semester + school year. The API
// generates the unique reference number (desktop app behaviour).
export default function Expenses() {
  const [options, setOptions] = useState(null);
  const [form, setForm] = useState({ name: '', amount: '', semester: '1st Semester', academicYear: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get('/api/meta/options')
      .then((o) => {
        setOptions(o);
        setForm((f) => ({ ...f, semester: o.currentSemester, academicYear: o.currentYear }));
      })
      .catch((e) => setMsg({ kind: 'error', text: e.message }));
  }, []);

  if (!options) return <Loading />;

  const submit = async (e) => {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const r = await api.post('/api/auditor/expenses', form);
      setMsg({ kind: 'success', text: r.message });
      setForm((f) => ({ ...f, name: '', amount: '' }));
    } catch (err) {
      setMsg({ kind: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 620 }}>
      {msg && <Note kind={msg.kind}>{msg.text}</Note>}
      <Card title="New expense" sub="Record spending on behalf of your organization.">
        <form onSubmit={submit}>
          <Field label="Expense name">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Christmas party expense" autoFocus required />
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
          <button className="btn primary" disabled={busy}>
            <Icons.plus size={15} /> {busy ? 'Saving…' : 'Record Expense'}
          </button>
        </form>
      </Card>

      <Card title="Where to see it" style={{ marginTop: 16 }}>
        <div style={{ fontSize: 13.5, color: '#475569' }}>
          New expenses appear on the Auditor Dashboard and in the Super Admin's Expenses tab.
          The reference number (like <b>EXP-12345678-123</b>) is generated automatically and is
          unique per expense.
        </div>
      </Card>
    </div>
  );
}
