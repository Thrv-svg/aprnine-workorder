import ProductivityChart from '../../components/ProductivityChart';
import WeekPicker from '../../components/WeekPicker';
import { LoadError, PageHeader, Spinner } from '../../components/ui';
import { firstName, formatNumber, formatRupiah } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { weekOf } from '../../lib/week';

function ActionCard({ count, title, subtitle, href, button, tone }) {
  return (
    <div className={`card action-card ${count ? '' : 'action-card-done'}`}>
      <div>
        <strong className="action-title">
          {count} {title}
        </strong>
        <span className="muted">{count ? subtitle : 'Tidak ada yang menunggu'}</span>
      </div>
      <a className={`btn btn-${tone}`} href={href}>
        {button}
      </a>
    </div>
  );
}

export default function DashboardPage({ user, weekStart, onWeekChange, counts }) {
  const { data, error, loading, reload } = useApi(`/owner/dashboard?start=${weekStart}`);
  const s = data?.summary;

  return (
    <>
      <PageHeader
        title={`Halo, ${firstName(user.name)}`}
        subtitle={`Periode ${weekOf(weekStart).label}`}
        actions={<WeekPicker start={weekStart} onChange={onWeekChange} />}
      />
      <LoadError error={error} onRetry={reload} />

      <div className="stack-lg">
        {!data && loading && <Spinner />}
        {s && (
          <div className="kpi-grid">
            <div className="card kpi">
              <strong>{formatNumber(s.active_employees)}</strong>
              <span>Karyawan aktif</span>
            </div>
            <div className="card kpi">
              <strong>{formatNumber(s.total_jobs)}</strong>
              <span>Total pekerjaan</span>
            </div>
            <div className="card kpi">
              <strong>{formatNumber(s.completed_jobs)}</strong>
              <span>Selesai (terverifikasi)</span>
            </div>
          </div>
        )}

        <div className="action-grid">
          <ActionCard
            count={counts.requests || 0}
            title="pengajuan baru"
            subtitle="Menunggu persetujuan"
            href="#/verifikasi/pengajuan"
            button="Tinjau"
            tone="primary"
          />
          <ActionCard
            count={counts.results || 0}
            title="hasil pekerjaan"
            subtitle="Menunggu verifikasi"
            href="#/verifikasi/hasil"
            button="Verifikasi"
            tone="navy"
          />
          {counts.unpaid_payments > 0 && (
            <ActionCard
              count={counts.unpaid_payments}
              title="gaji belum dibayar"
              subtitle={`Total ${formatRupiah(counts.unpaid_amount)}`}
              href="#/pembayaran"
              button="Bayar"
              tone="primary"
            />
          )}
          {counts.pending_accounts > 0 && (
            <ActionCard
              count={counts.pending_accounts}
              title="akun baru"
              subtitle="Menunggu persetujuan akun"
              href="#/akun"
              button="Lihat"
              tone="outline"
            />
          )}
        </div>

        {s && (
          <>
            <div className="money-grid">
              <div className="money-card money-blue">
                <span>Total nilai pekerjaan (selesai)</span>
                <strong>{formatRupiah(s.total_work_value)}</strong>
              </div>
              <div className="money-card money-red">
                <span>Total kewajiban gaji (25%)</span>
                <strong>{formatRupiah(s.total_wage)}</strong>
              </div>
            </div>

            <section className="card">
              <h2 className="card-title">Produktivitas karyawan (gaji periode ini)</h2>
              <ProductivityChart data={data.productivity} />
            </section>
          </>
        )}
      </div>
    </>
  );
}
