// Komponen tampilan kecil yang dipakai di banyak halaman.
import Icon from './Icon';
import { STATUS, jobStep } from '../lib/jobs';
import { photoUrl } from '../lib/api';
import { formatRupiah } from '../lib/format';

export function PageHeader({ title, subtitle, actions }) {
  return (
    <header className="page-header">
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function StatusBadge({ status, label }) {
  const meta = STATUS[status] || { label: status, tone: 'gray' };
  return <span className={`badge badge-${meta.tone}`}>{label || meta.label}</span>;
}

export function Pill({ tone = 'gray', children }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

// Kotak foto/logo di kiri setiap baris pekerjaan.
export function JobThumb({ job, size = 'md' }) {
  if (job?.photo_url) {
    return <img className={`job-thumb job-thumb-${size}`} src={photoUrl(job.photo_url)} alt="" loading="lazy" />;
  }
  return <div className={`job-thumb job-thumb-${size} job-thumb-logo`}>A</div>;
}

export function JobStepper({ job, compact = false }) {
  const current = job ? jobStep(job) : 1;
  const rejected = job?.status === 'dikerjakan' || job?.status === 'ditolak';
  const steps = ['Dikirim', rejected ? 'Perlu revisi' : 'Dicek owner', 'Selesai'];
  return (
    <ol className={`stepper ${compact ? 'stepper-compact' : ''}`}>
      {steps.map((label, i) => {
        const n = i + 1;
        const state = n < current ? 'done' : n === current ? (rejected ? 'rejected' : 'current') : 'todo';
        return (
          <li key={label} className={`step step-${state}`}>
            <span className="step-dot">{state === 'rejected' ? '✕' : n}</span>
            <span className="step-label">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function DetailRows({ rows }) {
  return (
    <dl className="detail-rows">
      {rows.filter(Boolean).map(([label, value, className]) => (
        <div key={label} className={`detail-row ${className || ''}`}>
          <dt>{label}</dt>
          <dd>{value ?? '-'}</dd>
        </div>
      ))}
    </dl>
  );
}

// Kotak berwarna "Perkiraan gaji (25%) ... Rp".
export function AmountBox({ label, amount, tone = 'blue' }) {
  return (
    <div className={`amount-box amount-${tone}`}>
      <span>{label}</span>
      <strong>{formatRupiah(amount)}</strong>
    </div>
  );
}

export function WageBreakdown({ lines, total, totalLabel }) {
  return (
    <div className="wage-breakdown">
      {lines.map(([label, value]) => (
        <div key={label} className="wage-line">
          <span>{label}</span>
          <strong>{formatRupiah(value)}</strong>
        </div>
      ))}
      <div className="wage-line wage-total">
        <span>{totalLabel}</span>
        <strong>{formatRupiah(total)}</strong>
      </div>
    </div>
  );
}

export function Notice({ tone = 'info', title, children, action }) {
  return (
    <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : undefined}>
      <div className="notice-body">
        {title && <strong className="notice-title">{title}</strong>}
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function LoadError({ error, onRetry }) {
  if (!error) return null;
  return (
    <Notice
      tone="error"
      title="Gagal memuat data"
      action={
        onRetry && (
          <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>
            <Icon name="refresh" size={16} /> Coba lagi
          </button>
        )
      }
    >
      {error.message}
    </Notice>
  );
}

export function Spinner({ label = 'Memuat...' }) {
  return (
    <div className="spinner-row" role="status">
      <span className="spinner" />
      <span>{label}</span>
    </div>
  );
}

export function FilterPills({ options, value, onChange }) {
  return (
    <div className="pills" role="tablist">
      {options.map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={value === key}
          className={`pill ${value === key ? 'pill-active' : ''}`}
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function Checkbox({ checked, onChange, label }) {
  return (
    <label className="checkbox" onClick={(e) => e.stopPropagation()}>
      <input type="checkbox" checked={checked} onChange={onChange} aria-label={label} />
      <span className="checkbox-box">
        <Icon name="check" size={14} strokeWidth={3} />
      </span>
    </label>
  );
}
