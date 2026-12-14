import { useState } from 'react';
import { Checkbox, EmptyState, FilterPills, LoadError, PageHeader, Spinner } from '../../components/ui';
import { api } from '../../lib/api';
import { useDialog, useToast } from '../../lib/feedback';
import { formatDate, formatPeriod, formatRupiah } from '../../lib/format';
import { payBreakdown, payTotal } from '../../lib/pay';
import { useApi, useRefresh } from '../../lib/useApi';

const TABS = [
  ['Belum Dibayar', 'Belum dibayar'],
  ['Sudah Dibayar', 'Riwayat pembayaran'],
];

export default function PaymentsPage() {
  const dialog = useDialog();
  const toast = useToast();
  const { refreshAll } = useRefresh();
  const [tab, setTab] = useState('Belum Dibayar');
  const [checked, setChecked] = useState([]);
  const [saving, setSaving] = useState(false);
  const { data, error, loading, reload } = useApi(`/payroll/payments?status=${encodeURIComponent(tab)}`);
  const unpaid = tab === 'Belum Dibayar';
  const rows = data || [];

  const checkedRows = unpaid ? rows.filter((p) => checked.includes(p.id)) : [];
  const total = checkedRows.reduce((sum, p) => sum + payTotal(p), 0);
  const allChecked = rows.length > 0 && checkedRows.length === rows.length;
  const toggle = (id) => setChecked((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const recordPayment = async () => {
    const ok = await dialog.confirm({
      title: 'Catat sebagai sudah dibayar?',
      message: (
        <>
          <ul className="plain-list">
            {checkedRows.map((p) => (
              <li key={p.id}>
                {p.employee_name} ({formatPeriod(p.start_date, p.end_date)}): {formatRupiah(payTotal(p))}
              </li>
            ))}
          </ul>
          <p>
            Total: <strong>{formatRupiah(total)}</strong>
          </p>
        </>
      ),
      confirmLabel: 'Catat pembayaran',
      tone: 'primary',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const res = await api.post('/payroll/pay', { ids: checkedRows.map((p) => p.id) });
      toast.success(res.message);
      setChecked([]);
      refreshAll();
    } catch (err) {
      toast.error(err.message);
      reload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="Pembayaran gaji" subtitle="Centang karyawan yang sudah dibayar" />
      <FilterPills
        options={TABS}
        value={tab}
        onChange={(key) => {
          setTab(key);
          setChecked([]);
        }}
      />
      <LoadError error={error} onRetry={reload} />

      <section className="card">
        {!data && loading && <Spinner />}
        {data && rows.length === 0 && (
          <EmptyState title={unpaid ? 'Tidak ada gaji yang belum dibayar' : 'Belum ada pembayaran tercatat'}>
            {unpaid ? 'Gaji muncul di sini setelah periode ditutup di Rekap gaji mingguan.' : null}
          </EmptyState>
        )}
        <div className="pay-list">
          {rows.map((p) => (
            <div
              key={p.id}
              className={`pay-row ${unpaid ? 'pay-row-clickable' : ''}`}
              onClick={unpaid ? () => toggle(p.id) : undefined}
            >
              {unpaid && <Checkbox checked={checked.includes(p.id)} onChange={() => toggle(p.id)} label={`Pilih ${p.employee_name}`} />}
              <div className="pay-row-main">
                <strong>{p.employee_name}</strong>
                <span>
                  Periode {formatPeriod(p.start_date, p.end_date)} · {p.total_jobs} pekerjaan
                  {!unpaid && ` · dibayar ${formatDate(p.paid_at)}`}
                </span>
                <span className="pay-breakdown">{payBreakdown(p)}</span>
              </div>
              <strong className="pay-row-amount">{formatRupiah(payTotal(p))}</strong>
            </div>
          ))}
        </div>

        {unpaid && rows.length > 0 && (
          <div className="pay-footer">
            <div>
              <span className="muted small">Total pembayaran ({checkedRows.length} dipilih)</span>
              <strong className="pay-total">{formatRupiah(total)}</strong>
              <button type="button" className="link-btn" onClick={() => setChecked(allChecked ? [] : rows.map((p) => p.id))}>
                {allChecked ? 'Batal pilih' : 'Pilih semua'}
              </button>
            </div>
            <button type="button" className="btn btn-primary" onClick={recordPayment} disabled={!checkedRows.length || saving}>
              {saving ? 'Menyimpan...' : 'Catat pembayaran'}
            </button>
          </div>
        )}
      </section>
    </>
  );
}
