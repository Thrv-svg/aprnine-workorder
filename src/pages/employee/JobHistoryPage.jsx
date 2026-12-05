import { useState } from 'react';
import Icon from '../../components/Icon';
import JobRow from '../../components/JobRow';
import {
  AmountBox,
  DetailRows,
  EmptyState,
  FilterPills,
  JobStepper,
  LoadError,
  Notice,
  PageHeader,
  Spinner,
} from '../../components/ui';
import { api, photoUrl } from '../../lib/api';
import { useDialog, useToast } from '../../lib/feedback';
import { formatDateTime, formatNumber, formatRupiah } from '../../lib/format';
import { STATUS_ORDER, jobQty, jobStitch } from '../../lib/jobs';
import { navigate } from '../../lib/router';
import { useApi, useRefresh } from '../../lib/useApi';
import { weekOf } from '../../lib/week';

const FILTERS = [
  ['semua', 'Semua'],
  ['menunggu_verifikasi', 'Menunggu'],
  ['dikerjakan', 'Perlu revisi'],
  ['selesai', 'Selesai'],
];

function detailRows(job) {
  const dateRow =
    job.status === 'selesai' ? ['Diverifikasi', job.verified_at] : ['Dikirim', job.result_at || job.submitted_at];
  return [
    ['Konsumen', job.customer_name],
    ['Barang', job.item_name],
    ['Jumlah', `${formatNumber(jobQty(job))} pcs · ${formatNumber(jobStitch(job))} stitch`],
    ['Total nilai', formatRupiah(job.total_work_value)],
    [dateRow[0], formatDateTime(dateRow[1])],
    job.status === 'selesai' && job.owner_note && ['Catatan owner', job.owner_note],
    job.result_note && ['Catatan saya', job.result_note],
  ];
}

function PhotoLink({ job }) {
  if (!job.photo_url) return null;
  return (
    <a className="photo-link" href={photoUrl(job.photo_url)} target="_blank" rel="noreferrer" title="Buka foto">
      <img src={photoUrl(job.photo_url)} alt={`Foto ${job.item_name}`} />
    </a>
  );
}

function JobDetail({ job, onBack }) {
  const dialog = useDialog();
  const toast = useToast();
  const { refreshAll } = useRefresh();
  const [busy, setBusy] = useState(false);

  const cancelJob = async () => {
    const ok = await dialog.confirm({
      title: 'Batalkan pekerjaan ini?',
      message: `${job.item_name} · ${job.customer_name} akan dihapus dan tidak dihitung gaji.`,
      confirmLabel: 'Ya, batalkan',
      cancelLabel: 'Tidak',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(true);
    try {
      const data = await api.del(`/me/jobs/${job.id}`);
      toast.success(data.message);
      refreshAll();
      navigate('/riwayat');
    } catch (err) {
      toast.error(err.message);
      refreshAll();
    } finally {
      setBusy(false);
    }
  };

  const cancelButton = (
    <button type="button" className="btn btn-outline-danger" onClick={cancelJob} disabled={busy}>
      Batalkan
    </button>
  );

  let footer = null;
  if (job.status === 'menunggu_verifikasi') {
    footer = (
      <>
        <div className="photo-amount">
          <PhotoLink job={job} />
          <AmountBox label="Gaji (25%)" amount={job.employee_wage} tone="purple" />
        </div>
        <p className="muted small">Menunggu dicek owner. Selama belum diverifikasi, masih bisa diubah atau dibatalkan.</p>
        <div className="btn-pair">
          <a className="btn btn-outline" href={`#/input/${job.id}`}>
            Edit
          </a>
          {cancelButton}
        </div>
      </>
    );
  } else if (job.status === 'dikerjakan') {
    footer = (
      <>
        <Notice tone="error" title="Owner minta revisi">
          {job.revision_note}
        </Notice>
        <div className="photo-amount">
          <PhotoLink job={job} />
          <AmountBox label="Gaji (25%)" amount={job.employee_wage} tone="blue" />
        </div>
        <div className="btn-pair">
          <a className="btn btn-primary" href={`#/input/${job.id}`}>
            Perbaiki &amp; kirim ulang
          </a>
          {cancelButton}
        </div>
      </>
    );
  } else if (job.status === 'selesai') {
    footer = (
      <>
        <div className="photo-amount">
          <PhotoLink job={job} />
          <AmountBox label="Gaji karyawan (25%)" amount={job.employee_wage} tone="green" />
        </div>
        <p className="muted small">
          Sudah diverifikasi dan masuk rekap gaji periode {job.work_date ? weekOf(job.work_date).label : '-'}.
        </p>
      </>
    );
  }

  return (
    <section className="card detail-card">
      <button type="button" className="back-link" onClick={onBack}>
        <Icon name="arrowLeft" size={16} /> Kembali ke daftar
      </button>
      <h2 className="card-title">Detail pekerjaan</h2>
      <JobStepper job={job} />
      <DetailRows rows={detailRows(job)} />
      <div className="detail-footer">{footer}</div>
    </section>
  );
}

export default function JobHistoryPage({ jobId, statusFilter }) {
  const filter = STATUS_ORDER.includes(statusFilter) ? statusFilter : 'semua';
  const list = useApi(`/me/jobs${filter === 'semua' ? '' : `?status=${filter}`}`);
  const items = list.data?.items || [];
  const selectedId = jobId ? Number(jobId) : null;
  const fromList = items.find((job) => job.id === selectedId);
  // Pekerjaan yang dibuka dari beranda bisa saja tidak ada di filter aktif.
  const single = useApi(selectedId ? `/me/jobs/${selectedId}` : null, { enabled: Boolean(selectedId && list.data && !fromList) });
  const selected = fromList || (single.data?.id === selectedId ? single.data : null);
  const query = filter === 'semua' ? '' : `?status=${filter}`;

  return (
    <>
      <PageHeader title="Riwayat pekerjaan" subtitle="Pantau status setiap pekerjaan" />
      <FilterPills
        options={FILTERS}
        value={filter}
        onChange={(key) => navigate(`/riwayat${key === 'semua' ? '' : `?status=${key}`}`)}
      />
      <LoadError error={list.error} onRetry={list.reload} />

      <div className={`split ${selectedId ? 'split-has-detail' : ''}`}>
        <section className="card split-list">
          {!list.data && list.loading && <Spinner />}
          {list.data && items.length === 0 && (
            <EmptyState title="Belum ada pekerjaan di sini">
              {filter === 'semua' ? 'Input pekerjaan pertama dari menu Input pekerjaan.' : 'Coba filter lain.'}
            </EmptyState>
          )}
          <div className="job-list">
            {items.map((job) => (
              <JobRow
                key={job.id}
                job={job}
                selected={job.id === selectedId}
                onClick={() => navigate(`/riwayat/${job.id}${query}`)}
              />
            ))}
          </div>
        </section>

        <div className="split-detail">
          {selected ? (
            <JobDetail job={selected} onBack={() => navigate(`/riwayat${query}`)} />
          ) : selectedId && (single.loading || list.loading) ? (
            <section className="card">
              <Spinner />
            </section>
          ) : selectedId ? (
            <section className="card">
              <EmptyState title="Pekerjaan tidak ditemukan">Mungkin sudah dibatalkan.</EmptyState>
            </section>
          ) : (
            <section className="card detail-placeholder">
              <EmptyState title="Pilih pekerjaan">Ketuk salah satu pekerjaan untuk melihat detail dan aksinya.</EmptyState>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
