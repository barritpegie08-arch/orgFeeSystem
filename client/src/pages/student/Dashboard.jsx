import React, { useEffect, useState } from 'react';
import { api, peso } from '../../api';
import { Card, Stat, Loading, Note, Chip } from '../../components/ui';
import { Icons } from '../../icons';

// Student dashboard — the jStudents overview cards + profile summary.
export default function Dashboard() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    api.get('/api/student/dashboard').then(setData).catch((e) => setMsg({ kind: 'error', text: e.message }));
  }, []);

  if (msg) return <Note kind="error">{msg.text}</Note>;
  if (!data) return <Loading />;

  return (
    <div>
      <Card style={{ marginBottom: 18 }}>
        <div style={{ fontWeight: 800, fontSize: 17 }}>
          Welcome, {data.student?.name || 'Student'} <span style={{ color: '#0f766e' }}>👋</span>
        </div>
        <div style={{ color: '#64748b', display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
          <Chip tone="blue">{data.student?.schoolId}</Chip>
          <Chip tone="gray">{data.student?.department}</Chip>
          <Chip tone="gray">Section {data.student?.section}</Chip>
        </div>
      </Card>

      <div className="grid cols-4">
        <Stat label="Outstanding Balance" value={peso(data.outstanding)} icon={<Icons.expense />} tone={data.outstanding > 0 ? 'red' : ''} hint="Charged minus paid" />
        <Stat label="Total Paid" value={peso(data.totalPaid)} icon={<Icons.check />} tone="" hint="Across all fees" />
        <Stat label="Total Assessed" value={peso(data.totalAssessed)} icon={<Icons.fee />} tone="indigo" hint="All charges to you" />
        <Stat label="Open Fees" value={data.openFees} icon={<Icons.receipt />} tone="amber" hint="Not fully paid" />
      </div>
    </div>
  );
}
