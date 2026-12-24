import React, { useEffect, useState } from 'react';
import { api, peso, fmtDateTime } from '../../api';
import { Card, Table, Loading, Note } from '../../components/ui';

// Transactions — every payment line recorded across all organizations.
export default function Transactions() {
  const [data, setData] = useState(null);
  const [options, setOptions] = useState(null);
  const [filters, setFilters] = useState({ orgId: '0', year: '', semester: '' });
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    api.get('/api/meta/options').then(setOptions).catch(() => {});
  }, []);

  useEffect(() => {
    const qs = new URLSearchParams({ orgId: filters.orgId, year: filters.year, semester: filters.semester }).toString();
    api.get(`/api/superadmin/transactions?${qs}`).then(setData).catch((e) => setMsg({ kind: 'error', text: e.message }));
  }, [filters]);

  if (!data || !options) return <Loading />;
  if (msg) return <Note kind="error">{msg.text}</Note>;

  return (
    <div>
      <Card style={{ marginBottom: 16 }}>
        <div className="filterbar" style={{ marginBottom: 0 }}>
          <div className="f">
            <label>Organization</label>
            <select value={filters.orgId} onChange={(e) => setFilters({ ...filters, orgId: e.target.value })}>
              <option value="0">All organizations</option>
              {options.organizations.map((o) => (
                <option key={o.org_id} value={o.org_id}>{o.org_name}</option>
              ))}
            </select>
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
          <div className="f" style={{ marginLeft: 'auto' }}>
            <label>Total</label>
            <div style={{ fontWeight: 800, fontSize: 18, color: '#0f766e' }}>{peso(data.total)}</div>
          </div>
        </div>
      </Card>

      <Card>
        <Table
          columns={[
            { label: 'Student', render: (r) => <b>{r.studentName}</b> },
            { label: 'Fee', render: (r) => r.feeName },
            { label: 'Receipt No.', render: (r) => r.receiptNo },
            { label: 'Amount Paid', num: true, render: (r) => peso(r.amountPaid) },
            { label: 'Received By', render: (r) => r.receivedBy },
            { label: 'Date', render: (r) => fmtDateTime(r.paymentDate) },
            { label: 'Semester', render: (r) => r.semester },
            { label: 'School Year', render: (r) => r.academicYear },
          ]}
          rows={data.transactions}
          empty="No payments recorded for these filters yet."
        />
      </Card>
    </div>
  );
}
