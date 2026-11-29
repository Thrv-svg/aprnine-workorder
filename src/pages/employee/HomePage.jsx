import Icon from '../../components/Icon';
import JobRow from '../../components/JobRow';
import { EmptyState, LoadError, Notice, PageHeader, Spinner } from '../../components/ui';
import { firstName, formatRupiah } from '../../lib/format';
import { STATUS, STATUS_ORDER } from '../../lib/jobs';
import { navigate } from '../../lib/router';

function ActionBanners({ inProgress, latestRejected }) {
  const revision = inProgress.find((job) => job.revision_note);
  const banners = [];

  if (revision) {
    banners.push(
      <Notice
        key="revisi"
        tone="error"
        title={`Owner minta revisi: ${revision.item_name}`}
        action={
          <a className="btn btn-primary btn-sm" href={`#/hasil/${revision.id}`}>
            Perbaiki hasil <Icon name="arrowRight" size={16} />
          </a>
        }
      >
        {revision.revision_note}
      </Notice>
    );
  }

  const approved = inProgress.filter((job) => job !== revision);
  if (approved.length) {
    const [first] = approved;
    const others = approved.length - 1;
    banners.push(
      <Notice
        key="dikerjakan"
        tone="info"
        title={`${first.item_name} sudah disetujui. Kerjakan, lalu input hasilnya di sini.`}
        action={
          <a className="btn btn-navy btn-sm" href={`#/hasil/${first.id}`}>
            Input hasil <Icon name="arrowRight" size={16} />
          </a>
        }
      >
        {others > 0 && (
          <a href="#/riwayat?status=dikerjakan">+{others} pekerjaan lain juga menunggu input hasil</a>
        )}
      </Notice>
    );
  }

  if (latestRejected) {
    banners.push(
      <Notice
        key="ditolak"
        tone="warning"
        title={`Pengajuan ${latestRejected.item_name} ditolak owner.`}
        action={
          <a className="btn btn-outline btn-sm" href={`#/riwayat/${latestRejected.id}`}>
            Lihat alasan
          </a>
        }
      />
    );
  }

  return banners.length ? <div className="stack">{banners}</div> : null;
}

export default function HomePage({ user, summary }) {
  const { data, error, loading, reload } = summary;

  return (
    <>
      <PageHeader
        title={`Halo, ${firstName(user.name)}`}
        subtitle={user.position}
        actions={
          <a className="btn btn-primary" href="#/ajukan">
            <Icon name="plus" size={18} /> Ajukan pekerjaan baru
          </a>
        }
      />

      <LoadError error={error} onRetry={reload} />
      {!data && loading && <Spinner />}

      {data && (
        <div className="stack-lg">
          <ActionBanners inProgress={data.in_progress} latestRejected={data.latest_rejected} />

          <section className="hero-card">
            <div>
              <p className="hero-label">Pendapatan minggu ini ({data.week.label})</p>
              <p className="hero-amount">{formatRupiah(data.income.wage)}</p>
              <p className="hero-note">Dari {data.income.jobs} pekerjaan yang sudah diverifikasi</p>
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
                  <a className="btn btn-primary" href="#/ajukan">
                    Ajukan pekerjaan pertama
                  </a>
                }
              >
                Mulai dengan mengajukan pekerjaan ke owner.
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
