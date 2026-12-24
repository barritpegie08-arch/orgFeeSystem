import React, { useEffect, useState } from 'react';
import { api, peso, fmtDateTime } from '../../api';
import { Card, Table, Loading, Note, Chip } from '../../components/ui';
import { Icons } from '../../icons';

// Report — totals + a combined payment/expense ledger with year / semester /
// month / day filters, printable (replaces the desktop DOCX report).
export default function Report() {
  const [data, setData] = useState(null);
  const [options, setOptions] = useState(null);
  const [months, setMonths] = useState([]);
  const [filters, setFilters] = useState({ year: '', semester: '', month: '', day: '' });
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    api.get('/api/meta/options').then(setOptions).catch(() => {});
    api.get('/api/meta/periods').then((r) => setMonths(r.months)).catch(() => {});
  }, []);

  useEffect(() => {
    const qs = new URLSearchParams(filters).toString();
    api.get(`/api/auditor/report?${qs}`).then(setData).catch((e) => setMsg({ kind: 'error', text: e.message }));
  }, [filters]);

  if (!data || !options) return <Loading />;
  if (msg) return <Note kind="error">{msg.text}</Note>;

  // Days available for the chosen month (from the report rows themselves).
  const dayOptions = [...new Set(data.rows.map((r) => String(r.date).slice(0, 10)))].sort().reverse();

  return (
    <div>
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
          <div className="f">
            <label>Month</label>
            <select value={filters.month} onChange={(e) => setFilters({ ...filters, month: e.target.value })}>
              <option value="">All months</option>
              {months.map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div className="f">
            <label>Day</label>
            <select value={filters.day} onChange={(e) => setFilters({ ...filters, day: e.target.value })}>
              <option value="">All days</option>
              {dayOptions.map((d) => <option key={d}>{d}</option>)}
            </select>
          </div>
          <button className="btn primary" onClick={() => window.print()}>
            <Icons.print size={15} /> Generate Report (print / PDF)
          </button>
        </div>
      </Card>

      <div className="print-region">
        <div className="grid cols-3 no-print" style={{ marginBottom: 18 }}>
          <div className="card stat">
            <div className="icon"><Icons.wallet /></div>
            <div>
              <div className="label">Total Collected</div>
              <div className="value" style={{ color: '#15803d' }}>{peso(data.collectedTotal)}</div>
            </div>
          </div>
          <div className="card stat">
            <div className="icon red"><Icons.expense /></div>
            <div>
              <div className="label">Total Expenses</div>
              <div className="value" style={{ color: '#b91c1c' }}>{peso(data.expenseTotal)}</div>
            </div>
          </div>
          <div className="card stat">
            <div className="icon indigo"><Icons.chart /></div>
            <div>
              <div className="label">Net</div>
              <div className="value">{peso(data.net)}</div>
            </div>
          </div>
        </div>

        <Card title="Financial report" sub={filters.year || filters.month ? 'Filtered view' : 'All recorded activity'} style={{ marginBottom: 16 }}>
          <Table
            columns={[
              { label: 'Date', render: (r) => fmtDateTime(r.date) },
              {
                label: 'Type',
                render: (r) => (r.type === 'PAYMENT' ? <Chip tone="green">PAYMENT</Chip> : <Chip tone="red">EXPENSE</Chip>),
              },
              { label: 'Reference', render: (r) => r.reference },
              { label: 'Detail', render: (r) => r.detail },
              { label: 'Amount', num: true, render: (r) => peso(r.amount) },
              { label: 'School Year', render: (r) => r.academicYear },
            ]}
            rows={data.rows}
            empty="No activity for these filters."
          />
        </Card>

        <Card title="Payment lines" style={{ marginBottom: 16 }}>
          <Table
            columns={[
              { label: 'Date', render: (r) => fmtDateTime(r.date) },
              { label: 'Receipt No.', render: (r) => r.receiptNo },
              { label: 'Payer', render: (r) => r.payer },
              { label: 'Amount', num: true, render: (r) => peso(r.amount) },
            ]}
            rows={data.paymentLines}
            empty="No payments for these filters."
          />
        </Card>

        <Card title="Expense lines">
          <Table
            columns={[
              { label: 'Date', render: (r) => fmtDateTime(r.date) },
              { label: 'Reference No.', render: (r) => r.referenceNo },
              { label: 'Expense', render: (r) => r.expenseName },
              { label: 'Amount', num: true, render: (r) => peso(r.amount) },
            ]}
            rows={data.expenseLines}
            empty="No expenses for these filters."
          />
        </Card>
      </div>
    </div>
  );
}
