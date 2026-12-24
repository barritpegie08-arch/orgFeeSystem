import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, peso, fmtDateTime } from '../../api';
import { Card, Table, Loading, Note, Empty } from '../../components/ui';
import { Icons } from '../../icons';

// Payment Receipts — issued receipts (search + year filter); click a row to
// open the printable receipt.
export default function Receipts() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [options, setOptions] = useState(null);
  const [filters, setFilters] = useState({ search: '', year: '' });
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    api.get('/api/meta/options').then(setOptions).catch(() => {});
  }, []);

  useEffect(() => {
    const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
    api.get(`/api/treasurer/receipts${qs ? `?${qs}` : ''}`).then(setData).catch((e) => setMsg({ kind: 'error', text: e.message }));
  }, [filters]);

  if (!data) return <Loading />;
  if (msg) return <Note kind="error">{msg.text}</Note>;

  return (
    <div>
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
              {(options?.academicYears || []).map((y) => <option key={y}>{y}</option>)}
            </select>
          </div>
        </div>
      </Card>

      <Card>
        <Table
          columns={[
            { label: 'Receipt No.', render: (r) => <b>{r.receiptNo}</b> },
            { label: 'Student', render: (r) => r.studentName },
            { label: 'Total', num: true, render: (r) => peso(r.totalAmount) },
            { label: 'Received By', render: (r) => r.receivedBy },
            { label: 'Date', render: (r) => fmtDateTime(r.paymentDate) },
            {
              label: '',
              render: (r) => (
                <button className="btn ghost small" onClick={() => navigate(`/receipts/${encodeURIComponent(r.receiptNo)}`)}>
                  <Icons.receipt size={13} /> View receipt
                </button>
              ),
            },
          ]}
          rows={data.receipts}
          empty="No receipts recorded for these filters yet."
        />
      </Card>
    </div>
  );
}
