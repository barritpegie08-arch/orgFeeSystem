import React, { useEffect, useState } from 'react';
import { api, peso, fmtDateTime } from '../../api';
import { Card, Stat, Table, Loading, Note } from '../../components/ui';
import { Icons } from '../../icons';

// Auditor dashboard — collected vs spent vs balance (with year/semester
// filters) and the org's expense table (same as jAuditor).
export default function Dashboard() {
  const [data, setData] = useState(null);
  const [options, setOptions] = useState(null);
  const [filters, setFilters] = useState({ year: '', semester: '' });
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    api.get('/api/meta/options').then(setOptions).catch(() => {});
  }, []);

  useEffect(() => {
    const qs = new URLSearchParams(filters).toString();
    api.get(`/api/auditor/dashboard?${qs}`).then(setData).catch((e) => setMsg({ kind: 'error', text: e.message }));
  }, [filters]);

  if (!data || !options) return <Loading />;
  if (msg) return <Note kind="error">{msg.text}</Note>;

  return (
    <div>
      <div className="grid cols-3" style={{ marginBottom: 18 }}>
        <Stat label="Total Collected" value={peso(data.collectedTotal)} icon={<Icons.wallet />} tone="" hint="Receipts (filtered)" />
        <Stat label="Total Expense" value={peso(data.expenseTotal)} icon={<Icons.expense />} tone="red" hint="Recorded spending" />
        <Stat label="Balance Left" value={peso(data.balance)} icon={<Icons.chart />} tone={data.balance < 0 ? 'red' : 'indigo'} hint="Collected − spent" />
      </div>

      <Card style={{ marginBottom: 16 }}>
        <div className="filterbar" style={{ marginBottom: 0 }}>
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
        </div>
      </Card>

      <Card title="Expenses" sub="Recorded by the auditors of your organization.">
        <Table
          columns={[
            { label: 'Expense', render: (r) => <b>{r.expenseName}</b> },
            { label: 'Reference No.', render: (r) => r.referenceNo },
            { label: 'Recorded By', render: (r) => r.recordedBy },
            { label: 'Amount', num: true, render: (r) => peso(r.amount) },
            { label: 'Date', render: (r) => fmtDateTime(r.expenseDate) },
            { label: 'Semester', render: (r) => r.semester },
            { label: 'School Year', render: (r) => r.academicYear },
          ]}
          rows={data.expenses}
          empty="No expenses recorded for these filters yet."
        />
      </Card>
    </div>
  );
}
