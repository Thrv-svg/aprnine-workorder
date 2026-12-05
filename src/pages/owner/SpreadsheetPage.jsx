import { useState } from 'react';
import Icon from '../../components/Icon';
import Modal from '../../components/Modal';
import { LoadError, PageHeader, Spinner, StatusBadge } from '../../components/ui';
import { EXPORT_LIMIT, jobsPath } from '../../lib/exportSheet';
import { formatDate, formatNumber, formatRupiah } from '../../lib/format';
import { STATUS, STATUS_ORDER, jobQty, jobStitch } from '../../lib/jobs';
import { useApi } from '../../lib/useApi';
import { useToast } from '../../lib/feedback';
import { downloadPhotosZip } from '../../lib/photos';
import { recentWeeks, weekOf } from '../../lib/week';
import ExportModal from './ExportModal';
import { JobInfo } from './JobInfo';

export default function SpreadsheetPage({ weekStart }) {
  const [period, setPeriod] = useState(weekStart);
  const [employee, setEmployee] = useState('all');
  const [status, setStatus] = useState('all');
  const [exporting, setExporting] = useState(false);
  const [detail, setDetail] = useState(null);
  const [zipProgress, setZipProgress] = useState(null);
  const toast = useToast();
  const { data, error, loading, reload } = useApi(jobsPath(period));

  const all = data?.items || [];
  const employees = [...new Map(all.map((j) => [j.user_id, j.employee_name])).entries()].sort((a, b) =>
    a[1].localeCompare(b[1])
  );
  const rows = all.filter(
    (j) => (employee === 'all' || j.user_id === Number(employee)) && (status === 'all' || j.status === status)
  );
  const sum = (pick) => rows.reduce((total, j) => total + Number(pick(j) || 0), 0);
  const doneWage = all.filter((j) => j.status === 'selesai').reduce((t, j) => t + Number(j.employee_wage), 0);

  const photoCount = rows.filter((j) => j.photo_url).length;

  // Arsip foto ke hardisk (misalnya sebelum database dibersihkan tiap bulan).
  const downloadZip = async () => {
    setZipProgress({ done: 0, total: photoCount });
    try {
      const name = `foto-aprnine-${period === 'all' ? 'semua-periode' : period}.zip`;
      const { saved, failed } = await downloadPhotosZip(rows, name, (done, total) => setZipProgress({ done, total }));
      if (failed) toast.error(`${saved} foto diunduh, ${failed} foto gagal (file tidak ditemukan).`);
      else toast.success(`${saved} foto diunduh ke ${name}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setZipProgress(null);
    }
  };

  const weeks = recentWeeks(26);
  const periodOptions = weeks.some((w) => w.start === period) || period === 'all' ? weeks : [weekOf(period), ...weeks];

  return (
    <>
      <PageHeader
        title="Spreadsheet"
        subtitle="Data seluruh pekerjaan dalam bentuk tabel, siap diekspor"
        actions={
          <>
            <button
              type="button"
              className="btn btn-outline"
              onClick={downloadZip}
              disabled={!photoCount || Boolean(zipProgress)}
              title="Unduh semua foto pada tabel ini dalam satu file ZIP"
            >
              <Icon name="image" size={18} />
              {zipProgress ? `Mengunduh foto ${zipProgress.done}/${zipProgress.total}` : `Unduh foto (.zip)`}
            </button>
            <button type="button" className="btn btn-success" onClick={() => setExporting(true)}>
              <Icon name="download" size={18} /> Ekspor .xlsx
            </button>
          </>
        }
      />

      <div className="toolbar">
        <label className="select-wrap">
          <span>Periode</span>
          <select className="input" value={period} onChange={(e) => setPeriod(e.target.value)}>
            {periodOptions.map((w) => (
              <option key={w.start} value={w.start}>
                {w.label}
              </option>
            ))}
            <option value="all">Semua periode</option>
          </select>
        </label>
        <label className="select-wrap">
          <span>Karyawan</span>
          <select className="input" value={employee} onChange={(e) => setEmployee(e.target.value)}>
            <option value="all">Semua</option>
            {employees.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="select-wrap">
          <span>Status</span>
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">Semua</option>
            {STATUS_ORDER.map((s) => (
              <option key={s} value={s}>
                {STATUS[s].label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <LoadError error={error} onRetry={reload} />
      {!data && loading && <Spinner />}

      {data && (
        <>
          <div className="sheet-wrap">
            <table className="sheet">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Tanggal</th>
                  <th>Karyawan</th>
                  <th>Konsumen</th>
                  <th>Barang</th>
                  <th className="num">Stitching</th>
                  <th className="num">Pcs</th>
                  <th className="num">Total nilai</th>
                  <th className="num">Gaji 25%</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={10} className="sheet-empty">
                      Tidak ada pekerjaan pada filter ini.
                    </td>
                  </tr>
                )}
                {rows.map((job, i) => (
                  <tr key={job.id} onClick={() => setDetail(job)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setDetail(job)}>
                    <td className="muted">{i + 1}</td>
                    <td>{formatDate(job.job_date)}</td>
                    <td>{job.employee_name}</td>
                    <td>{job.customer_name}</td>
                    <td>{job.item_name}</td>
                    <td className="num">{formatNumber(jobStitch(job))}</td>
                    <td className="num">{formatNumber(jobQty(job))}</td>
                    <td className="num">{formatNumber(job.total_work_value)}</td>
                    <td className="num">{formatNumber(job.employee_wage)}</td>
                    <td>
                      <StatusBadge status={job.status} label={STATUS[job.status]?.short} />
                    </td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={5}>Total ({rows.length} baris)</td>
                    <td />
                    <td className="num">{formatNumber(sum(jobQty))}</td>
                    <td className="num">{formatNumber(sum((j) => j.total_work_value))}</td>
                    <td className="num">{formatNumber(sum((j) => j.employee_wage))}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <p className="table-caption">
            Menampilkan {rows.length} dari {all.length} pekerjaan. Ketuk baris untuk melihat detail. Total gaji
            {period === 'all' ? '' : ' periode'} (selesai): {formatRupiah(doneWage)}.
            {all.length >= EXPORT_LIMIT && ` Data dibatasi ${formatNumber(EXPORT_LIMIT)} baris; pilih periode yang lebih kecil.`}
          </p>
        </>
      )}

      {exporting && (
        <ExportModal initialPeriod={period} employeeId={employee} onClose={() => setExporting(false)} />
      )}
      {detail && (
        <Modal title={`${detail.item_name} · ${detail.employee_name}`} onClose={() => setDetail(null)}>
          <div className="stack">
            <StatusBadge status={detail.status} />
            <JobInfo job={detail} />
            <div className="amount-box amount-blue">
              <span>Gaji (25%)</span>
              <strong>{formatRupiah(detail.employee_wage)}</strong>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
