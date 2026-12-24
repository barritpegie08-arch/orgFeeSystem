import React, { useEffect, useState } from 'react';
import { api, peso, fmtDateTime } from '../../api';
import { Card, Stat, Table, Loading, Note } from '../../components/ui';
import { Icons } from '../../icons';

// Treasurer dashboard — the same five cards + recent payments of JTreasurer.
export default function Dashboard() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    api.get('/api/treasurer/dashboard').then(setData).catch((e) => setMsg({ kind: 'error', text: e.message }));
  }, []);

  if (msg) return <Note kind="error">{msg.text}</Note>;
  if (!data) return <Loading />;

  return (
    <div>
      <div className="grid cols-4" style={{ marginBottom: 18 }}>
        <Stat label="Collected Today" value={peso(data.collectedToday)} icon={<Icons.wallet />} tone="" hint={`${data.receiptsToday} receipt(s) · ${data.studentsToday} student(s)`} />
        <Stat label="Paid Students" value={data.paidStudents} icon={<Icons.check />} tone="indigo" hint={`of ${data.enrolledStudents} with fees`} />
        <Stat label="Outstanding" value={data.outstanding} icon={<Icons.expense />} tone="red" hint="fee rows not fully paid" />
        <Stat label="Total Collection" value={peso(data.totalCollected)} icon={<Icons.chart />} tone="amber" hint={`${data.receiptsTotal} receipt(s) recorded`} />
      </div>

      <Card title="Recent payments" sub="The five most recent receipts of your organization.">
        <Table
          columns={[
            { label: 'Student', render: (r) => <b>{r.studentName}</b> },
            { label: 'Receipt No.', render: (r) => r.receiptNo },
            { label: 'Total', num: true, render: (r) => peso(r.totalAmount) },
            { label: 'Received By', render: (r) => r.receivedBy },
            { label: 'Date', render: (r) => fmtDateTime(r.paymentDate) },
          ]}
          rows={data.recentPayments}
          empty="No payments recorded yet — head to Record Payment."
        />
      </Card>
    </div>
  );
}
