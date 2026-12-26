import Icon from '../../components/Icon';
import JobRow from '../../components/JobRow';
import { EmptyState, LoadError, Notice, PageHeader, Spinner } from '../../components/ui';
import { firstName, formatRupiah } from '../../lib/format';
import { STATUS, STATUS_ORDER } from '../../lib/jobs';
import { mealDaysText } from '../../lib/pay';
import { navigate } from '../../lib/router';
import { addDays } from '../../lib/week';

// Pekerjaan yang diminta revisi owner: tampilkan di paling atas supaya cepat diperbaiki.
function RevisionBanners({ revisions }) {
  if (!revisions.length) return null;
  const [first] = revisions;
  const others = revisions.length - 1;
  return (
    <Notice
      tone="error"
      title={`Owner minta revisi: ${first.item_name}`}
      action={
        <a className="btn btn-primary btn-sm" href={`#/input/${first.id}`}>
          Perbaiki <Icon name="arrowRight" size={16} />
        </a>
      }
    >
      {first.revision_note}
      {others > 0 && (
        <div>
          <a href="#/riwayat?status=dikerjakan">+{others} pekerjaan lain juga perlu revisi</a>
        </div>
      )}
    </Notice>
  );
}

const DAY_NAMES = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

// Hari masuk kerja minggu ini (hari upload yang pekerjaannya sudah diverifikasi): Senin-Sabtu penuh = bonus.
function AttendanceStrip({ week, attendance }) {
  const present = new Set(attendance.days);
  return (
    <div className="attendance-days" aria-label="Hari masuk minggu ini">
      {DAY_NAMES.map((name, i) => {
        const day = addDays(week.start, i);
        const isPresent = present.has(day);
        return (
          <span key={day} className={`attendance-day ${isPresent ? 'is-present' : ''}`} title={day}>
            {isPresent ? '✓ ' : ''}
            {name}
          </span>
        );
      })}
    </div>
  );
}

export default function HomePage({ user, summary }) {
  const { data, error, loading, reload } = summary;

  return (
    <>
      <PageHeader
        title={`Halo, ${firstName(user.name)}`}
        subtitle={user.position}
        actions={
          <a className="btn btn-primary" href="#/input">
            <Icon name="plus" size={18} /> Input pekerjaan
          </a>
        }
      />

      <LoadError error={error} onRetry={reload} />
      {!data && loading && <Spinner />}

      {data && (
        <div className="stack-lg">
          <RevisionBanners revisions={data.revisions} />

          <section className="hero-card">
            <div>
              <p className="hero-label">Pendapatan minggu ini ({data.week.label})</p>
              <p className="hero-amount">{formatRupiah(data.income.total ?? data.income.wage)}</p>
              <p className="hero-note">
                Gaji {formatRupiah(data.income.wage)} dari {data.income.jobs} pekerjaan yang sudah diverifikasi
                {data.attendance?.active && (
                  <>
                    <br />
                    Uang makan {formatRupiah(data.income.meal_amount)} ({mealDaysText(data.income)})
                    {data.income.bonus_amount > 0
                      ? ` + bonus hadir ${formatRupiah(data.income.bonus_amount)}`
                      : ` · bonus ${formatRupiah(data.attendance.attendance_bonus)} kalau masuk Senin–Sabtu (${data.attendance.workdays}/${data.attendance.full_week_days})`}
                  </>
                )}
              </p>
              {data.attendance?.active && (
                <>
                  <AttendanceStrip week={data.week} attendance={data.attendance} />
                  <p className="hero-note small">Hari dicentang setelah pekerjaannya diverifikasi owner.</p>
                </>
              )}
            </div>
            <a className="btn btn-light" href="#/riwayat?status=selesai">
              Lihat rincian
            </a>
          </section>

          <section className="status-grid">
            {STATUS_ORDER.map((status) => (
              <button
                key={status}
                type="button"
                className={`status-card tone-${STATUS[status].tone}`}
                onClick={() => navigate(`/riwayat?status=${status}`)}
              >
                <span>{STATUS[status].label}</span>
                <strong>{data.counts[status] || 0}</strong>
              </button>
            ))}
          </section>

          <section className="card">
            <div className="card-head">
              <h2>Pekerjaan terbaru</h2>
              {data.recent.length > 0 && <a href="#/riwayat">Lihat semua</a>}
            </div>
            {data.recent.length === 0 ? (
              <EmptyState
                title="Belum ada pekerjaan"
                action={
                  <a className="btn btn-primary" href="#/input">
                    Input pekerjaan pertama
                  </a>
                }
              >
                Input pekerjaan yang sudah selesai beserta fotonya.
              </EmptyState>
            ) : (
              <div className="job-list">
                {data.recent.map((job) => (
                  <JobRow key={job.id} job={job} onClick={() => navigate(`/riwayat/${job.id}`)} />
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}
