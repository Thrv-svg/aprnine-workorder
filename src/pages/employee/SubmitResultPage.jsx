// Langkah 2: input hasil pekerjaan yang sudah di-ACC (juga untuk kirim ulang setelah revisi).
import { useRef, useState } from 'react';
import Icon from '../../components/Icon';
import JobRow from '../../components/JobRow';
import PhotoField from '../../components/PhotoField';
import { SuccessModal } from '../../components/Modal';
import {
  EmptyState,
  JobThumb,
  LoadError,
  Notice,
  PageHeader,
  Spinner,
  StatusBadge,
  WageBreakdown,
} from '../../components/ui';
import { api } from '../../lib/api';
import { useToast } from '../../lib/feedback';
import { formatDate, formatNumber } from '../../lib/format';
import { statusLabel } from '../../lib/jobs';
import { navigate } from '../../lib/router';
import { useApi, useRefresh } from '../../lib/useApi';
import { calcWage } from '../../lib/wage';

const HEADER = {
  title: 'Input hasil pekerjaan',
  subtitle: 'Langkah 2: pekerjaan sudah selesai? Masukkan hasilnya agar owner bisa memverifikasi.',
};

const isWholeNumber = (value, max) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= max;

function ResultForm({ initialJob }) {
  const toast = useToast();
  const { refreshAll } = useRefresh();
  // Data dibekukan saat halaman dibuka, supaya muat ulang otomatis tidak menghapus isian.
  const [job] = useState(initialJob);
  const [qty, setQty] = useState(String(job.actual_qty ?? job.target_qty));
  const [stitch, setStitch] = useState(String(job.actual_stitch ?? job.target_stitch));
  const [note, setNote] = useState(job.result_note || '');
  const [photo, setPhoto] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(null);
  const submittingRef = useRef(false);

  if (job.status !== 'dikerjakan') {
    return (
      <>
        <PageHeader {...HEADER} />
        <Notice
          tone="warning"
          action={
            <a className="btn btn-outline btn-sm" href={`#/riwayat/${job.id}`}>
              Lihat detail
            </a>
          }
        >
          {job.item_name} berstatus "{statusLabel(job.status)}". Hasil hanya bisa diinput untuk pekerjaan yang
          sudah disetujui owner.
        </Notice>
      </>
    );
  }

  const result = calcWage(stitch, qty);
  const qtyValid = isWholeNumber(qty, 100_000);
  const stitchValid = isWholeNumber(stitch, 1_000_000);
  const differs = qtyValid && stitchValid && (Number(qty) !== job.target_qty || Number(stitch) !== job.target_stitch);
  const needsPhoto = !photo && !job.photo_url;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current || photoBusy) return;
    if (!qtyValid || !stitchValid) {
      toast.error('Jumlah barang dan stitching harus angka bulat lebih dari 0.');
      return;
    }
    if (needsPhoto) {
      toast.error('Foto hasil pekerjaan wajib diunggah.');
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    const form = new FormData();
    form.append('actual_qty', qty);
    form.append('actual_stitch', stitch);
    form.append('note', note);
    if (photo) form.append('photo', photo);
    try {
      const data = await api.postForm(`/me/jobs/${job.id}/result`, form);
      setSent(data.job);
    } catch (err) {
      toast.error(err.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const leave = (to) => {
    refreshAll();
    navigate(to);
  };

  return (
    <>
      <PageHeader {...HEADER} />

      <form className="form-layout" onSubmit={handleSubmit} noValidate>
        <section className="card form-card">
          <div className="job-summary">
            <JobThumb job={{}} />
            <div className="job-summary-text">
              <strong>
                {job.item_name} · {job.customer_name}
              </strong>
              <span>
                Disetujui {formatDate(job.approved_at)} · target {formatNumber(job.target_qty)} pcs ·{' '}
                {formatNumber(job.target_stitch)} stitch
              </span>
            </div>
            <StatusBadge status={job.status} />
          </div>

          {job.revision_note && (
            <Notice tone="error" title="Owner minta revisi">
              {job.revision_note}
            </Notice>
          )}

          <div className="field-grid">
            <div className="field">
              <label htmlFor="qty">Jumlah barang selesai (pcs) *</label>
              <input
                id="qty"
                className={`input ${qty && !qtyValid ? 'input-invalid' : ''}`}
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="stitch">Stitching / barang (aktual) *</label>
              <input
                id="stitch"
                className={`input ${stitch && !stitchValid ? 'input-invalid' : ''}`}
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={stitch}
                onChange={(e) => setStitch(e.target.value)}
                required
              />
            </div>
          </div>
          {differs && (
            <p className="field-hint hint-warning">
              Berbeda dari target ({formatNumber(job.target_qty)} pcs · {formatNumber(job.target_stitch)} stitch).
              Jelaskan di catatan kalau perlu.
            </p>
          )}

          <div className="field">
            <span className="label">Foto hasil pekerjaan *</span>
            <PhotoField
              file={photo}
              onChange={setPhoto}
              existingUrl={job.photo_url}
              onBusyChange={setPhotoBusy}
              onError={toast.error}
              disabled={submitting}
            />
          </div>

          <div className="field">
            <label htmlFor="note">Catatan untuk owner (opsional)</label>
            <textarea
              id="note"
              className="input"
              rows={3}
              placeholder="Contoh: selesai lebih cepat"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
            />
          </div>
        </section>

        <aside className="form-side">
          <section className="card">
            <h2 className="card-title">Perhitungan otomatis</h2>
            <WageBreakdown
              lines={[
                ['Harga per barang (15%)', result.pricePerItem],
                ['Total nilai pekerjaan', result.totalWorkValue],
              ]}
              totalLabel="Gaji karyawan (25%)"
              total={result.wage}
            />
          </section>
          <Notice tone="purple">Gaji masuk rekap setelah owner memverifikasi hasil.</Notice>
          <button
            type="submit"
            className="btn btn-primary btn-block btn-lg"
            disabled={submitting || photoBusy || needsPhoto}
          >
            {submitting ? 'Mengirim...' : job.revision_note ? 'Kirim ulang hasil ke owner' : 'Kirim hasil ke owner'}
          </button>
          {needsPhoto && <p className="field-hint center">Tambahkan foto dulu untuk mengirim.</p>}
        </aside>
      </form>

      {sent && (
        <SuccessModal
          tone="purple"
          title="Hasil berhasil dikirim"
          subtitle={`${sent.item_name} · ${formatNumber(sent.actual_qty)} pcs`}
          message="Menunggu verifikasi owner."
          onClose={() => leave(`/riwayat/${sent.id}`)}
          actions={
            <>
              <button type="button" className="btn btn-outline" onClick={() => leave('/beranda')}>
                Ke beranda
              </button>
              <button type="button" className="btn btn-primary" onClick={() => leave(`/riwayat/${sent.id}`)}>
                Lihat riwayat
              </button>
            </>
          }
        />
      )}
    </>
  );
}

// Tanpa id: pilih dari pekerjaan yang sedang dikerjakan.
function PickJob({ summary }) {
  const jobs = summary.data?.in_progress || [];
  return (
    <>
      <PageHeader {...HEADER} />
      <section className="card">
        <h2 className="card-title">Pilih pekerjaan</h2>
        {!summary.data && summary.loading && <Spinner />}
        {summary.data && jobs.length === 0 ? (
          <EmptyState
            title="Belum ada pekerjaan yang disetujui"
            action={
              <a className="btn btn-primary" href="#/ajukan">
                <Icon name="plus" size={18} /> Ajukan pekerjaan
              </a>
            }
          >
            Hasil diinput setelah pengajuan disetujui owner.
          </EmptyState>
        ) : (
          <div className="job-list">
            {jobs.map((job) => (
              <JobRow key={job.id} job={job} onClick={() => navigate(`/hasil/${job.id}`)} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}

export default function SubmitResultPage({ jobId, summary }) {
  const existing = useApi(jobId ? `/me/jobs/${jobId}` : null, { enabled: Boolean(jobId) });
  if (!jobId) return <PickJob summary={summary} />;
  if (!existing.data) {
    return (
      <>
        <PageHeader {...HEADER} />
        {existing.loading ? <Spinner /> : <LoadError error={existing.error} onRetry={existing.reload} />}
      </>
    );
  }
  return <ResultForm initialJob={existing.data} />;
}
