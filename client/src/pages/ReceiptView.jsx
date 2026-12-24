import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, peso, fmtDateTime } from '../api';
import { Loading, Empty, Note, Chip, StatusChip } from '../components/ui';
import { Icons } from '../icons';
import { useEffect, useState } from 'react';

// Shared receipt page (used by Treasurer and Student) — print-friendly.
// The "Print" button opens the browser dialog; choosing "Save as PDF"
// replaces the old DOCX export of the desktop app.
export default function ReceiptView() {
  const { receiptNo } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    // Students and treasurers use two different endpoints; try in order.
    (async () => {
      try {
        setData(await api.get(`/api/treasurer/receipts/${encodeURIComponent(receiptNo)}`));
      } catch {
        try {
          setData(await api.get(`/api/student/receipts/${encodeURIComponent(receiptNo)}`));
        } catch (e2) {
          setError(e2.message);
        }
      }
    })();
  }, [receiptNo]);

  if (error) return <Note kind="error">{error}</Note>;
  if (!data) return <Loading />;

  const { receipt, items } = data;

  return (
    <div>
      <div className="no-print" style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
        <button className="btn ghost" onClick={() => navigate(-1)}>← Back</button>
        <button className="btn primary" onClick={() => window.print()}>
          <Icons.print size={15} /> Print / Save as PDF
        </button>
      </div>

      <div className="print-region receipt-doc">
        <div className="head">
          <div>
            <div className="org">{receipt.orgName}</div>
            <div className="code">{receipt.orgCode} · Official Payment Receipt</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontWeight: 800, fontSize: 15 }}>Receipt No.</div>
            <div>{receipt.receiptNo}</div>
            <div style={{ color: '#64748b', fontSize: 12 }}>{fmtDateTime(receipt.paymentDate)}</div>
          </div>
        </div>

        <div className="kv">
          <div className="k">Received from</div><div><b>{receipt.studentName}</b></div>
          <div className="k">School ID</div><div>{receipt.schoolId}</div>
          <div className="k">Received by</div><div>{receipt.receivedBy}</div>
        </div>

        {items.length === 0 ? (
          <Empty text="No fee lines on this receipt." />
        ) : (
          <div className="tablewrap" style={{ boxShadow: 'none' }}>
            <table>
              <thead>
                <tr>
                  <th>Fee</th><th>School Year</th><th>Semester</th><th className="num">Amount Paid</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={i}>
                    <td>{it.feeName}</td>
                    <td>{it.academicYear}</td>
                    <td>{it.semester}</td>
                    <td className="num">{peso(it.amountPaid)}</td>
                    <td><StatusChip status={it.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="total-row">
          <span>Total paid</span>
          <span>{peso(receipt.totalAmount)}</span>
        </div>

        <div className="sig">
          <div className="line">Received by (signature)</div>
          <div className="line">Student signature</div>
        </div>
      </div>
    </div>
  );
}
