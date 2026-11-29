import { JobThumb, StatusBadge, Checkbox } from './ui';
import { formatNumber, formatRupiah } from '../lib/format';
import { jobQty } from '../lib/jobs';

// Satu baris pekerjaan di daftar. `meta` = teks kecil di bawah nama barang.
export default function JobRow({ job, meta, selected, onClick, checked, onCheck, showStatus = true }) {
  const subtitle = meta ?? `${job.customer_name} · ${formatNumber(jobQty(job))} pcs`;
  return (
    <div
      role="button"
      tabIndex={0}
      className={`job-row ${selected ? 'job-row-selected' : ''}`}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick?.();
        }
      }}
    >
      {onCheck && <Checkbox checked={checked} onChange={onCheck} label={`Pilih ${job.item_name}`} />}
      <JobThumb job={job} />
      <div className="job-row-main">
        <strong>{job.item_name}</strong>
        <span>{subtitle}</span>
      </div>
      <div className="job-row-side">
        {showStatus && <StatusBadge status={job.status} />}
        <strong>{formatRupiah(job.employee_wage)}</strong>
      </div>
    </div>
  );
}
