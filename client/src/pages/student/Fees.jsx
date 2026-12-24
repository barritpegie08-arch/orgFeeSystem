import React, { useEffect, useState } from 'react';
import { api, peso } from '../../api';
import { Card, Table, Loading, Note, StatusChip } from '../../components/ui';

// My Fees — three views like the desktop app: all, unpaid, paid.
export default function Fees() {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('all');
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    api.get(`/api/student/fees?status=${status}`).then(setData).catch((e) => setMsg({ kind: 'error', text: e.message }));
  }, [status]);

  if (msg) return <Note kind="error">{msg.text}</Note>;
  if (!data) return <Loading />;

  const tabs = [
    ['all', 'My Balance'],
    ['unpaid', 'Unpaid Fees'],
    ['paid', 'Paid Fees'],
  ];

  return (
    <div>
      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          {tabs.map(([value, label]) => (
            <button key={value} className={`btn small ${status === value ? 'dark' : 'ghost'}`} onClick={() => setStatus(value)}>
              {label}
            </button>
          ))}
        </div>
      </Card>

      <Card>
        <Table
          columns={[
            { label: 'Fee', render: (r) => <b>{r.feeName}</b> },
            { label: 'Organization', render: (r) => r.orgName },
            { label: 'School Year', render: (r) => r.academicYear },
            { label: 'Semester', render: (r) => r.semester },
            { label: 'Assessed', num: true, render: (r) => peso(r.amount) },
            { label: 'Paid', num: true, render: (r) => peso(r.amountPaid) },
            { label: 'Balance', num: true, render: (r) => (r.balance > 0 ? peso(r.balance) : '—') },
            { label: 'Status', render: (r) => <StatusChip status={r.status} /> },
          ]}
          rows={data.fees}
          empty="No fees here — you are all settled!"
        />
      </Card>
    </div>
  );
}
