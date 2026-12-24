import React, { useEffect, useState } from 'react';
import { api, peso, fmtDate } from '../../api';
import { Card, Stat, Chip, Table, Loading, Note } from '../../components/ui';
import { Icons } from '../../icons';

// Super Admin dashboard — user cards, collection total (with year / semester /
// month / week / day filters) and the per-organization summary with
// deactivate / reactivate actions.
export default function Overview() {
  const [data, setData] = useState(null);
  const [options, setOptions] = useState(null);
  const [filters, setFilters] = useState({ year: '', semester: '', month: '', week: '', day: '' });
  const [msg, setMsg] = useState(null);

  const load = async () => {
    const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
    const [ov, meta] = await Promise.all([
      api.get(`/api/superadmin/overview${qs ? `?${qs}` : ''}`),
      api.get('/api/meta/options'),
    ]);
    setData(ov);
    setOptions(meta);
  };

  useEffect(() => { load().catch((e) => setMsg({ kind: 'error', text: e.message })); }, [filters]);

  if (!data || !options) return <Loading />;
  if (msg) return <Note kind="error">{msg.text}</Note>;

  const setStatus = async (orgId, isActive, name) => {
    setMsg(null);
    try {
      const r = await api.put(`/api/superadmin/orgs/${orgId}/status`, { isActive });
      setMsg({ kind: 'success', text: `${name}: ${r.message}` });
      load().catch(() => {});
    } catch (e) {
      setMsg({ kind: 'error', text: e.message });
    }
  };

  return (
    <div>
      {msg && <Note kind={msg.kind}>{msg.text}</Note>}

      <div className="grid cols-4" style={{ marginBottom: 18 }}>
        <Stat label="Overall Users" value={data.users.total} icon={<Icons.users />} tone="indigo" hint="All accounts" />
        <Stat label="Active Users" value={data.users.active} icon={<Icons.check />} tone="" hint="Can sign in" />
        <Stat label="Deactivated Users" value={data.users.deactivated} icon={<Icons.x />} tone="red" hint="Blocked from login" />
        <Stat label="Overall Collection" value={peso(data.overallCollection)} icon={<Icons.wallet />} tone="amber" hint="Filtered receipts" />
      </div>

      <Card title="Filters" sub="Leave a filter blank to include everything." style={{ marginBottom: 18 }}>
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
            <label>Month (YYYY-MM)</label>
            <input value={filters.month} placeholder="e.g. 2026-12" onChange={(e) => setFilters({ ...filters, month: e.target.value })} />
          </div>
          <div className="f">
            <label>Week (ISO)</label>
            <input value={filters.week} placeholder="e.g. 2026-W50" onChange={(e) => setFilters({ ...filters, week: e.target.value })} />
          </div>
          <div className="f">
            <label>Day</label>
            <input type="date" value={filters.day} onChange={(e) => setFilters({ ...filters, day: e.target.value })} />
          </div>
        </div>
      </Card>

      <Card title="Organizations" sub="Collected amount honors the filters above.">
        <Table
          columns={[
            { label: 'Organization', render: (r) => <b>{r.org_name}</b> },
            { label: 'Code', render: (r) => r.org_code },
            { label: 'Department', render: (r) => r.dep_name },
            { label: 'Collected', num: true, render: (r) => peso(r.collected) },
            { label: 'Status', render: (r) => (r.is_active ? <Chip tone="green">ACTIVE</Chip> : <Chip tone="red">DEACTIVATED</Chip>) },
            {
              label: 'Actions',
              render: (r) =>
                r.is_active ? (
                  <button className="btn danger small" onClick={() => setStatus(r.org_id, false, r.org_name)}>Deactivate</button>
                ) : (
                  <button className="btn small primary" onClick={() => setStatus(r.org_id, true, r.org_name)}>Reactivate</button>
                ),
            },
          ]}
          rows={data.organizations}
          empty="No organizations yet — add one from the actions below."
        />
      </Card>
    </div>
  );
}
