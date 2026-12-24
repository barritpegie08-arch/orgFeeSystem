import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, peso, fmtDateTime } from '../../api';
import { Card, Table, Loading, Note, Empty } from '../../components/ui';
import { Icons } from '../../icons';

// My Receipts — every receipt line of the signed-in student, grouped visually
// by receipt number; open one to see/print the full receipt.
export default function Receipts() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    api.get('/api/student/receipts').then(setData).catch((e) => setMsg({ kind: 'error', text: e.message }));
  }, []);

  if (msg) return <Note kind="error">{msg.text}</Note>;
  if (!data) return <Loading />;

  // Group lines by receipt number.
  const groups = [];
  const byNo = new Map();
  for (const line of data.receipts) {
    if (!byNo.has(line.receiptNo)) {
      const group = { receiptNo: line.receiptNo, date: line.paymentDate, lines: [], total: 0 };
      byNo.set(line.receiptNo, group);
      groups.push(group);
    }
    const g = byNo.get(line.receiptNo);
    g.lines.push(line);
    g.total += line.amountPaid;
  }

  return (
    <div>
      <Card>
        {groups.length === 0 ? (
          <Empty text="No receipts yet — they appear here after your treasurer records a payment." />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {groups.map((g) => (
              <div key={g.receiptNo} className="tablewrap" style={{ padding: '12px 0' }}>
                <div
                  style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '0 16px 10px', cursor: 'pointer' }}
                  onClick={() => navigate(`/receipts/${encodeURIComponent(g.receiptNo)}`)}
                >
                  <Icons.receipt size={16} />
                  <b>{g.receiptNo}</b>
                  <span style={{ color: '#64748b', fontSize: 12.5 }}>{fmtDateTime(g.date)}</span>
                  <span style={{ marginLeft: 'auto', fontWeight: 800 }}>{peso(g.total)}</span>
                  <button className="btn ghost small">View receipt</button>
                </div>
                <table>
                  <tbody>
                    {g.lines.map((line, i) => (
                      <tr key={i}>
                        <td style={{ width: '55%' }}>{line.feeName}</td>
                        <td style={{ color: '#64748b' }}>{fmtDateTime(line.paymentDate)}</td>
                        <td className="num" style={{ fontWeight: 600 }}>{peso(line.amountPaid)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
