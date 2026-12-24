import React, { useEffect, useState } from 'react';
import { api, peso } from '../../api';
import { Card, Stat, Chip, Loading, Note } from '../../components/ui';
import { Icons } from '../../icons';

// Admin dashboard — organization banner + three cards (same data as the
// desktop JAdmin dashboard).
export default function Dashboard() {
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    api.get('/api/admin/dashboard').then(setData).catch((e) => setMsg({ kind: 'error', text: e.message }));
  }, []);

  if (msg) return <Note kind="error">{msg.text}</Note>;
  if (!data) return <Loading />;

  return (
    <div>
      <Card style={{ marginBottom: 18 }}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <div className="avatar" style={{ width: 48, height: 48, borderRadius: 13, fontSize: 16 }}>
            {data.org.org_code}
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 17 }}>{data.org.org_name}</div>
            <div style={{ color: '#64748b', fontSize: 13 }}>
              <Chip tone={data.org.dep_name === 'GENERAL' ? 'gray' : 'blue'}>{data.org.dep_name}</Chip>{' '}
              {data.org.description}
            </div>
          </div>
        </div>
      </Card>

      <div className="grid cols-3">
        <Stat label="Staff" value={data.staffCount} icon={<Icons.users />} tone="indigo" hint="Members with accounts" />
        <Stat label="Total Collected" value={peso(data.totalCollected)} icon={<Icons.wallet />} tone="" hint="Sum of receipt totals" />
        <Stat label="Students Enrolled" value={data.enrolledStudents} icon={<Icons.student />} tone="amber" hint="Reachable by this organization" />
      </div>
    </div>
  );
}
