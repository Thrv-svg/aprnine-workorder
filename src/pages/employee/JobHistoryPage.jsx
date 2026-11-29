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
import { STATUS_ORDER, hasResult } from '../../lib/jobs';
import { navigate } from '../../lib/router';
import { useApi, useRefresh } from '../../lib/useApi';
import { weekOf } from '../../lib/week';

const FILTERS = [
  ['semua', 'Semua'],
  ['diajukan', 'Diajukan'],
  ['dikerjakan', 'Dikerjakan'],
  ['menunggu_verifikasi', 'Verifikasi'],
  ['selesai', 'Selesai'],
  ['ditolak', 'Ditolak'],
];

const qtyStitch = (qty, stitch) => `${formatNumber(qty)} pcs · ${formatNumber(stitch)} stitch`;

function detailRows(job) {
  const showResult = hasResult(job) && ['menunggu_verifikasi', 'selesai'].includes(job.status);
  const sameAsTarget = job.actual_qty === job.target_qty && job.actual_stitch === job.target_stitch;
  const dateRow = {
    diajukan: ['Diajukan', job.submitted_at],
    dikerjakan: ['Disetujui', job.approved_at],
    menunggu_verifikasi: ['Hasil dikirim', job.result_at],
    selesai: ['Selesai', job.verified_at],
    ditolak: ['Ditolak', job.rejected_at],
  }[job.status];

  return [
    ['Konsumen', job.customer_name],
    ['Barang', job.item_name],
    (!showResult || !sameAsTarget) && ['Target', qtyStitch(job.target_qty, job.target_stitch)],
    showResult && ['Hasil', qtyStitch(job.actual_qty, job.actual_stitch)],
    [showResult ? 'Total nilai' : 'Perkiraan nilai', formatRupiah(job.total_work_value)],
    dateRow && [dateRow[0], formatDateTime(dateRow[1])],
    ['dikerjakan', 'selesai'].includes(job.status) && job.owner_note && ['Catatan owner', job.owner_note],
    showResult ? job.result_note && ['Catatan saya', job.result_note] : job.request_note && ['Catatan saya', job.request_note],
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
      title: 'Batalkan pengajuan?',
      message: `${job.item_name} · ${job.customer_name} akan dihapus dari daftar.`,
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

  let footer = null;
  switch (job.status) {
    case 'diajukan':
      footer = (
        <>
          <AmountBox label="Perkiraan gaji (25%)" amount={job.employee_wage} tone="amber" />
          {job.reject_reason && (
            <p className="field-hint">Diajukan ulang. Alasan penolakan sebelumnya: {job.reject_reason}</p>
          )}
          <p className="muted small">Menunggu persetujuan owner. Masih bisa diubah atau dibatalkan.</p>
          <div className="btn-pair">
            <a className="btn btn-outline" href={`#/ajukan/${job.id}`}>
              Edit
            </a>
            <button type="button" className="btn btn-outline-danger" onClick={cancelJob} disabled={busy}>
              Batalkan pengajuan
            </button>
          </div>
        </>
      );
      break;
    case 'dikerjakan':
      footer = (
        <>
          {job.revision_note && (
            <Notice tone="error" title="Owner minta revisi">
              {job.revision_note}
            </Notice>
          )}
          <AmountBox label="Perkiraan gaji (25%)" amount={job.employee_wage} tone="blue" />
          <p className="muted small">Sudah disetujui. Setelah selesai, input hasil dan foto pekerjaan.</p>
          <a className="btn btn-primary btn-block" href={`#/hasil/${job.id}`}>
            {job.revision_note ? 'Perbaiki & kirim ulang hasil' : 'Input hasil pekerjaan'}
          </a>
        </>
      );
      break;
    case 'menunggu_verifikasi':
      footer = (
        <>
          <div className="photo-amount">
            <PhotoLink job={job} />
            <AmountBox label="Gaji (25%)" amount={job.employee_wage} tone="purple" />
          </div>
          <p className="muted small">Hasil sedang diverifikasi owner. Tidak bisa diubah sementara.</p>
        </>
      );
      break;
    case 'selesai':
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
      break;
    case 'ditolak':
      footer = (
        <>
          <Notice tone="error" title="Alasan penolakan (owner)">
            {job.reject_reason}
          </Notice>
          <p className="muted small">Data lama akan terisi otomatis di form.</p>
          <a className="btn btn-primary btn-block" href={`#/ajukan/${job.id}`}>
            Ajukan ulang
          </a>
        </>
      );
      break;
    default:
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
              {filter === 'semua' ? 'Ajukan pekerjaan pertama dari menu Ajukan pekerjaan.' : 'Coba filter lain.'}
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
