// Reusable UI building blocks used across every page.
import React from 'react';

export function Card({ title, sub, children, style }) {
  return (
    <div className="card" style={style}>
      {title && <h3>{title}</h3>}
      {sub && <div className="card-sub">{sub}</div>}
      {children}
    </div>
  );
}

export function Stat({ label, value, hint, tone = '', icon }) {
  return (
    <div className="card stat">
      {icon && <div className={`icon ${tone}`}>{icon}</div>}
      <div>
        <div className="label">{label}</div>
        <div className="value">{value}</div>
        {hint && <div className="hint">{hint}</div>}
      </div>
    </div>
  );
}

export function Chip({ tone = 'gray', children }) {
  return <span className={`chip ${tone}`}>{children}</span>;
}

export function StatusChip({ status }) {
  return status === 'paid'
    ? <Chip tone="green">PAID</Chip>
    : <Chip tone="red">UNPAID</Chip>;
}

export function Modal({ title, onClose, children, width }) {
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" style={width ? { maxWidth: width } : undefined}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children }) {
  return (
    <div className="field">
      {label && <label>{label}</label>}
      {children}
    </div>
  );
}

export function Note({ kind = 'info', children, onClear }) {
  if (!children) return null;
  return (
    <div className={`note ${kind}`}>
      {children}
      {onClear && (
        <button className="btn ghost small" style={{ marginLeft: 10 }} onClick={onClear}>Dismiss</button>
      )}
    </div>
  );
}

export function Loading({ text = 'Loading…' }) {
  return <div className="loading">{text}</div>;
}

export function Empty({ text = 'Nothing to show yet.' }) {
  return <div className="empty">{text}</div>;
}

export function Table({ columns, rows, empty = 'Nothing to show yet.' }) {
  if (!rows || rows.length === 0) return <div className="tablewrap"><Empty text={empty} /></div>;
  return (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            {columns.map((c, i) => (
              <th key={i} className={c.num ? 'num' : ''} style={c.width ? { width: c.width } : undefined}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={row.id ?? ri}>
              {columns.map((c, ci) => (
                <td key={ci} className={c.num ? 'num' : ''}>{c.render(row, ri)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Initials avatar with deterministic color per name. */
export function Avatar({ name = '?', color, onClick }) {
  const palette = ['#0f766e', '#4f46e5', '#b45309', '#be185d', '#15803d', '#7c3aed'];
  const initials = String(name)
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
  const idx = String(name).length % palette.length;
  return (
    <div className={`avatar ${onClick ? 'clickable' : ''}`} style={color ? { background: color } : undefined} onClick={onClick}>
      {initials || '?'}
    </div>
  );
}
