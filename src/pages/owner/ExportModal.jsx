import { useState } from 'react';
import Modal from '../../components/Modal';
import { api } from '../../lib/api';
import { useToast } from '../../lib/feedback';
import { EXPORT_COLUMNS, downloadCsv, downloadXlsx, jobsPath } from '../../lib/exportSheet';
import { recentWeeks, weekOf } from '../../lib/week';

const FORMATS = [
  ['xlsx', 'Excel (.xlsx)', 'Bisa dibuka di Excel dan Google Sheets (File → Impor).'],
  ['csv', 'CSV (.csv)', 'Format teks sederhana untuk aplikasi lain.'],
];

export default function ExportModal({ initialPeriod, employeeId = 'all', onClose }) {
  const toast = useToast();
  const weeks = recentWeeks(26);
  const [format, setFormat] = useState('xlsx');
  const [period, setPeriod] = useState(initialPeriod);
  const [onlyDone, setOnlyDone] = useState(true);
  const [busy, setBusy] = useState(false);

  const periodName = period === 'all' ? 'semua-periode' : period;

  const handleDownload = async () => {
    setBusy(true);
    try {
      const { items } = await api.get(jobsPath(period));
      const jobs = items.filter(
        (job) =>
          (!onlyDone || job.status === 'selesai') && (employeeId === 'all' || job.user_id === Number(employeeId))
      );
      if (!jobs.length) {
        toast.error('Tidak ada data untuk diekspor pada pilihan ini.');
        return;
      }
      const fileName = `aprnine-pekerjaan-${periodName}${onlyDone ? '-selesai' : ''}.${format}`;
      if (format === 'xlsx') await downloadXlsx(jobs, fileName);
      else downloadCsv(jobs, fileName);
      toast.success(`${jobs.length} baris diekspor ke ${fileName}`);
      onClose();
    } catch (err) {
      toast.error(err.message || 'Ekspor gagal');
    } finally {
      setBusy(false);
    }
  };

  // Minggu yang dipilih di halaman bisa lebih lama dari 26 minggu terakhir.
  const periodOptions =
    initialPeriod === 'all' || weeks.some((w) => w.start === initialPeriod)
      ? weeks
      : [weekOf(initialPeriod), ...weeks];

  return (
    <Modal
      title="Ekspor ke spreadsheet"
      subtitle="Pilih format dan data yang akan diekspor"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Batal
          </button>
          <button type="button" className="btn btn-success" onClick={handleDownload} disabled={busy}>
            {busy ? 'Menyiapkan...' : `Unduh .${format}`}
          </button>
        </>
      }
    >
      <div className="stack">
        <span className="label">Format</span>
        <div className="radio-cards">
          {FORMATS.map(([value, label, hint]) => (
            <label key={value} className={`radio-card ${format === value ? 'radio-card-active' : ''}`}>
              <input type="radio" name="format" value={value} checked={format === value} onChange={() => setFormat(value)} />
              <span>
                <strong>{label}</strong>
                <small>{hint}</small>
              </span>
            </label>
          ))}
        </div>

        <span className="label">Data</span>
        <div className="field-grid">
          <select className="input" value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Periode">
            {periodOptions.map((w) => (
              <option key={w.start} value={w.start}>
                {w.label}
              </option>
            ))}
            <option value="all">Semua periode</option>
          </select>
          <select
            className="input"
            value={onlyDone ? 'done' : 'all'}
            onChange={(e) => setOnlyDone(e.target.value === 'done')}
            aria-label="Status"
          >
            <option value="done">Hanya selesai</option>
            <option value="all">Semua status</option>
          </select>
        </div>
        <p className="field-hint">Kolom: {EXPORT_COLUMNS.map((c) => c.header.toLowerCase()).join(', ')}.</p>
      </div>
    </Modal>
  );
}
