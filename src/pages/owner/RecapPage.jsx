import { useState } from 'react';
import Icon from '../../components/Icon';
import WeekPicker from '../../components/WeekPicker';
import { EmptyState, LoadError, Notice, PageHeader, Pill, Spinner } from '../../components/ui';
import { api } from '../../lib/api';
import { useDialog, useToast } from '../../lib/feedback';
import { formatDateTime, formatRupiah } from '../../lib/format';
import { navigate } from '../../lib/router';
import { useApi, useRefresh } from '../../lib/useApi';
import { weekOf } from '../../lib/week';
import ExportModal from './ExportModal';

export default function RecapPage({ weekStart, onWeekChange }) {
  const dialog = useDialog();
  const toast = useToast();
  const { refreshAll } = useRefresh();
  const { data, error, loading, reload } = useApi(`/payroll/recap?start=${weekStart}`);
  const [closing, setClosing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const label = weekOf(weekStart).label;
  const shown = data?.period.start === weekStart ? data : null;

  const closePeriod = async () => {
    const ok = await dialog.confirm({
      title: `Tutup periode ${label}?`,
      message: (
        <ul className="plain-list">
          <li>
            {shown.totals.total_jobs} pekerjaan, total gaji <strong>{formatRupiah(shown.totals.total_wage)}</strong>,
            masuk daftar Pembayaran gaji.
          </li>
          <li>Pekerjaan yang diverifikasi setelah ini otomatis masuk periode berikutnya.</li>
        </ul>
      ),
      confirmLabel: 'Tutup periode',
      tone: 'navy',
    });
    if (!ok) return;
    setClosing(true);
    try {
      const res = await api.post('/payroll/close-period', { start_date: weekStart });
      toast.success(res.message);
      refreshAll();
      navigate('/pembayaran');
    } catch (err) {
      toast.error(err.message);
      reload();
    } finally {
      setClosing(false);
    }
  };

  const closed = shown?.closed_period;

  return (
    <>
      <PageHeader
        title="Rekap gaji mingguan"
        subtitle={`Periode ${label} · hanya pekerjaan yang sudah diverifikasi`}
        actions={
          <>
            <WeekPicker start={weekStart} onChange={onWeekChange} />
            <button type="button" className="btn btn-outline" onClick={() => setExporting(true)}>
              <Icon name="download" size={18} /> Ekspor spreadsheet
            </button>
          </>
        }
      />
      <LoadError error={error} onRetry={reload} />
      {!shown && loading && <Spinner />}

      {shown && (
        <section className="card">
          {shown.rows.length === 0 ? (
            <EmptyState title="Belum ada pekerjaan selesai di periode ini">
              Gaji masuk rekap setelah hasil pekerjaan diverifikasi.
            </EmptyState>
          ) : (
            <table className="table table-responsive">
              <thead>
                <tr>
                  <th>Karyawan</th>
                  <th>Total pekerjaan</th>
                  {closed && <th>Status bayar</th>}
                  <th className="num">Total gaji</th>
                </tr>
              </thead>
              <tbody>
                {shown.rows.map((row) => (
                  <tr key={row.user_id}>
                    <td data-label="Karyawan">{row.employee_name}</td>
                    <td data-label="Pekerjaan">{row.total_jobs}</td>
                    {closed && (
                      <td data-label="Status">
                        <Pill tone={row.payment_status === 'Sudah Dibayar' ? 'green' : 'amber'}>
                          {row.payment_status === 'Sudah Dibayar' ? 'Sudah dibayar' : 'Belum dibayar'}
                        </Pill>
                      </td>
                    )}
                    <td data-label="Total gaji" className="num">
                      {formatRupiah(row.total_wage)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td data-label="Pekerjaan">{shown.totals.total_jobs}</td>
                  {closed && <td className="hide-mobile" />}
                  <td data-label="Total gaji" className="num">
                    {formatRupiah(shown.totals.total_wage)}
                  </td>
                </tr>
              </tfoot>
            </table>
          )}

          <div className="card-actions">
            {closed ? (
              <Notice
                tone="success"
                title="Periode ini sudah ditutup"
                action={
                  <a className="btn btn-outline btn-sm" href="#/pembayaran">
                    Lihat pembayaran gaji
                  </a>
                }
              >
                Ditutup {formatDateTime(closed.created_at)}. Pekerjaan yang diverifikasi setelahnya masuk periode
                berikutnya.
              </Notice>
            ) : shown.is_future ? (
              <p className="muted">Periode ini belum dimulai.</p>
            ) : (
              <>
                {shown.waiting_results > 0 && (
                  <Notice
                    tone="warning"
                    action={
                      <a className="btn btn-outline btn-sm" href="#/verifikasi/menunggu">
                        Verifikasi dulu
                      </a>
                    }
                  >
                    Masih ada {shown.waiting_results} pekerjaan menunggu verifikasi. Kalau periode ditutup sekarang,
                    pekerjaan itu masuk periode berikutnya.
                  </Notice>
                )}
                <button
                  type="button"
                  className="btn btn-navy"
                  onClick={closePeriod}
                  disabled={closing || shown.rows.length === 0}
                >
                  <Icon name="check" size={18} /> {closing ? 'Menutup periode...' : 'Tutup periode & buat penggajian'}
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {exporting && <ExportModal initialPeriod={weekStart} onClose={() => setExporting(false)} />}
    </>
  );
}
