import { EmptyState, LoadError, PageHeader, Pill, Spinner } from '../../components/ui';
import { formatDate, formatPeriod, formatRupiah } from '../../lib/format';
import { payBreakdown, payTotal } from '../../lib/pay';
import { useApi } from '../../lib/useApi';

export default function PaymentHistoryPage() {
  const { data, error, loading, reload } = useApi('/payroll/payments');
  const payments = data || [];
  const unpaid = payments
    .filter((p) => p.payment_status !== 'Sudah Dibayar')
    .reduce((sum, p) => sum + payTotal(p), 0);

  return (
    <>
      <PageHeader
        title="Riwayat pembayaran"
        subtitle="Gaji mingguan dari pekerjaan yang sudah diverifikasi, ditambah uang makan & bonus kehadiran"
      />
      <LoadError error={error} onRetry={reload} />
      {!data && loading && <Spinner />}

      {data && (
        <section className="card">
          {payments.length === 0 ? (
            <EmptyState title="Belum ada data gaji">
              Gaji muncul di sini setelah owner menutup periode mingguan.
            </EmptyState>
          ) : (
            <>
              {unpaid > 0 && (
                <p className="table-caption">
                  Belum dibayar: <strong>{formatRupiah(unpaid)}</strong>
                </p>
              )}
              <table className="table table-responsive">
                <thead>
                  <tr>
                    <th>Periode</th>
                    <th>Pekerjaan</th>
                    <th>Gaji</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td data-label="Periode">{formatPeriod(p.start_date, p.end_date)}</td>
                      <td data-label="Pekerjaan">{p.total_jobs}</td>
                      <td data-label="Gaji">
                        <strong>{formatRupiah(payTotal(p))}</strong>
                        <small className="pay-breakdown">{payBreakdown(p)}</small>
                      </td>
                      <td data-label="Status">
                        {p.payment_status === 'Sudah Dibayar' ? (
                          <span className="status-cell">
                            <Pill tone="green">Sudah dibayar</Pill>
                            <small className="muted">{formatDate(p.paid_at)}</small>
                          </span>
                        ) : (
                          <Pill tone="amber">Belum dibayar</Pill>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>
      )}
    </>
  );
}
