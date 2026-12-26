import { useState } from 'react';
import Icon from '../../components/Icon';
import WeekPicker from '../../components/WeekPicker';
import { EmptyState, LoadError, Notice, PageHeader, Pill, Spinner } from '../../components/ui';
import { api } from '../../lib/api';
import { useDialog, useToast } from '../../lib/feedback';
import { formatDateTime, formatRupiah } from '../../lib/format';
import { mealDaysText } from '../../lib/pay';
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
            Gaji {shown.totals.total_jobs} pekerjaan {formatRupiah(shown.totals.total_wage)}, uang makan{' '}
            {formatRupiah(shown.totals.meal_amount)}, bonus kehadiran {formatRupiah(shown.totals.bonus_amount)}.
          </li>
          <li>
            Total <strong>{formatRupiah(shown.totals.total_pay)}</strong> masuk daftar Pembayaran gaji.
          </li>
          <li>
            Pekerjaan yang diverifikasi setelah ini masuk periode berikutnya, termasuk uang makan dan bonusnya.
          </li>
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
        subtitle={`Periode ${label} · gaji dari pekerjaan yang sudah diverifikasi, ditambah uang makan & bonus kehadiran`}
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
            <EmptyState title="Belum ada pekerjaan di periode ini">
              Gaji dan uang makan masuk rekap setelah pekerjaan diverifikasi.
            </EmptyState>
          ) : (
            <table className="table table-responsive">
              <thead>
                <tr>
                  <th>Karyawan</th>
                  <th>Pekerjaan</th>
                  <th className="num">Gaji kerja</th>
                  <th className="num">Uang makan</th>
                  <th className="num">Bonus hadir</th>
                  {closed && <th>Status bayar</th>}
                  <th className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {shown.rows.map((row) => (
                  <tr key={row.user_id}>
                    <td data-label="Karyawan">{row.employee_name}</td>
                    <td data-label="Pekerjaan">{row.total_jobs}</td>
                    <td data-label="Gaji kerja" className="num">
                      {formatRupiah(row.total_wage)}
                    </td>
                    <td data-label="Uang makan" className="num">
                      <span>
                        {formatRupiah(row.meal_amount)} <small className="muted">({mealDaysText(row)})</small>
                      </span>
                    </td>
                    <td data-label="Bonus hadir" className="num">
                      {row.bonus_amount > 0 ? (
                        formatRupiah(row.bonus_amount)
                      ) : (
                        <small className="muted">
                          {closed ? 'Tidak dapat' : `Sen–Sab ${row.workdays ?? 0}/6`}
                        </small>
                      )}
                    </td>
                    {closed && (
                      <td data-label="Status">
                        <Pill tone={row.payment_status === 'Sudah Dibayar' ? 'green' : 'amber'}>
                          {row.payment_status === 'Sudah Dibayar' ? 'Sudah dibayar' : 'Belum dibayar'}
                        </Pill>
                      </td>
                    )}
                    <td data-label="Total" className="num">
                      <strong>{formatRupiah(row.total_pay)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td data-label="Pekerjaan">{shown.totals.total_jobs}</td>
                  <td data-label="Gaji kerja" className="num">
                    {formatRupiah(shown.totals.total_wage)}
                  </td>
                  <td data-label="Uang makan" className="num">
                    {formatRupiah(shown.totals.meal_amount)}
                  </td>
                  <td data-label="Bonus hadir" className="num">
                    {formatRupiah(shown.totals.bonus_amount)}
                  </td>
                  {closed && <td className="hide-mobile" />}
                  <td data-label="Total" className="num">
                    {formatRupiah(shown.totals.total_pay)}
                  </td>
                </tr>
              </tfoot>
            </table>
          )}

          {shown.settings && (
            <p className="table-caption muted small">
              Uang makan {formatRupiah(shown.settings.meal_allowance)} per hari, maksimal 6 hari seminggu. Bonus
              kehadiran {formatRupiah(shown.settings.attendance_bonus)} kalau penuh Senin–Sabtu. Harinya diambil dari
              jam upload pekerjaan yang sudah diverifikasi. Shift dibaca otomatis: Minggu malam sampai Senin subuh
              dihitung hari Senin.
            </p>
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
                    gaji dan uang makannya masuk periode berikutnya.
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
