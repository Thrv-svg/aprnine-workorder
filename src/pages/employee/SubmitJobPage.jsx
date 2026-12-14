// Input pekerjaan + foto sekaligus (alur 1 tahap). Dipakai juga untuk edit dan perbaikan revisi.
import { useRef, useState } from 'react';
import Icon from '../../components/Icon';
import PhotoField from '../../components/PhotoField';
import { SuccessModal } from '../../components/Modal';
import { LoadError, Notice, PageHeader, Spinner, WageBreakdown } from '../../components/ui';
import { api } from '../../lib/api';
import { useToast } from '../../lib/feedback';
import { formatNumber } from '../../lib/format';
import { isEditable, statusLabel } from '../../lib/jobs';
import { navigate } from '../../lib/router';
import { useApi, useRefresh } from '../../lib/useApi';
import { calcWage } from '../../lib/wage';

const MAX_STITCH = 1_000_000;
const MAX_QTY = 100_000;

const TEXT = {
  new: {
    title: 'Input pekerjaan',
    subtitle: 'Isi data pekerjaan yang sudah selesai beserta fotonya. Owner akan mengecek lalu memverifikasi.',
    button: 'Kirim ke owner',
  },
  edit: {
    title: 'Edit pekerjaan',
    subtitle: 'Pekerjaan belum dicek owner, jadi masih bisa diubah.',
    button: 'Simpan perubahan',
  },
  revision: {
    title: 'Perbaiki pekerjaan',
    subtitle: 'Perbaiki sesuai catatan owner, lalu kirim ulang.',
    button: 'Kirim ulang ke owner',
  },
};

const toForm = (job) => ({
  customer_name: job?.customer_name || '',
  item_name: job?.item_name || '',
  stitch: job ? String(job.actual_stitch ?? job.target_stitch) : '',
  qty: job ? String(job.actual_qty ?? job.target_qty) : '',
  note: job?.result_note || '',
});

const isWholeNumber = (value, max, min = 1) =>
  /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max;

function JobForm({ initialMode, job, customerNames, minStitch = 1 }) {
  const toast = useToast();
  const { refreshAll } = useRefresh();
  // Mode dikunci saat form dibuka, supaya teks tidak berubah setelah status pekerjaan berubah.
  const [mode] = useState(initialMode);
  const [form, setForm] = useState(() => toForm(job));
  const [photo, setPhoto] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(null);
  const submittingRef = useRef(false);
  const text = TEXT[mode];

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const wage = calcWage(form.stitch, form.qty);
  const stitchInvalid = form.stitch !== '' && !isWholeNumber(form.stitch, MAX_STITCH, minStitch);
  const stitchTooLow = stitchInvalid && /^\d+$/.test(form.stitch) && Number(form.stitch) < minStitch;
  const qtyInvalid = form.qty !== '' && !isWholeNumber(form.qty, MAX_QTY);
  const needsPhoto = !photo && !job?.photo_url;
  const incomplete = !form.customer_name.trim() || !form.item_name.trim();

  const handleSubmit = async (e) => {
    e.preventDefault();
    // Ref, bukan state: dua ketukan cepat bisa lolos sebelum state ter-update.
    if (submittingRef.current || photoBusy) return;
    if (!isWholeNumber(form.stitch, MAX_STITCH, minStitch)) {
      toast.error(`Stitching per barang minimal ${formatNumber(minStitch)}.`);
      return;
    }
    if (!isWholeNumber(form.qty, MAX_QTY)) {
      toast.error('Jumlah barang harus angka bulat lebih dari 0.');
      return;
    }
    if (needsPhoto) {
      toast.error('Foto hasil pekerjaan wajib diunggah.');
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    const body = new FormData();
    body.append('customer_name', form.customer_name);
    body.append('item_name', form.item_name);
    body.append('stitch_per_item', form.stitch);
    body.append('quantity_pcs', form.qty);
    body.append('note', form.note);
    if (photo) body.append('photo', photo);
    try {
      const data =
        mode === 'new'
          ? await api.postForm('/me/jobs', body)
          : await api.putForm(`/me/jobs/${job.id}`, body);
      if (mode === 'edit') {
        toast.success(data.message);
        refreshAll();
        navigate(`/riwayat/${data.job.id}`);
      } else {
        setSent(data.job);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const inputAgain = () => {
    setSent(null);
    refreshAll();
    if (mode !== 'new') {
      navigate('/input');
      return;
    }
    // Konsumen dibiarkan: biasanya beberapa barang untuk konsumen yang sama.
    setForm((f) => ({ ...toForm(null), customer_name: f.customer_name }));
    setPhoto(null);
  };

  const leave = (to) => {
    refreshAll();
    navigate(to);
  };

  return (
    <>
      <PageHeader title={text.title} subtitle={text.subtitle} />

      {mode === 'revision' && job.revision_note && (
        <Notice tone="error" title="Catatan revisi dari owner">
          {job.revision_note}
        </Notice>
      )}

      <form className="form-layout" onSubmit={handleSubmit} noValidate>
        <section className="card form-card">
          <div className="field">
            <label htmlFor="customer">Nama konsumen *</label>
            <input
              id="customer"
              className="input"
              list="customer-options"
              placeholder="Contoh: CV Maju Jaya"
              value={form.customer_name}
              onChange={set('customer_name')}
              maxLength={120}
              autoComplete="off"
              required
            />
            <datalist id="customer-options">
              {customerNames.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>

          <div className="field">
            <label htmlFor="item">Nama barang *</label>
            <input
              id="item"
              className="input"
              placeholder="Contoh: Bordir Kemeja"
              value={form.item_name}
              onChange={set('item_name')}
              maxLength={150}
              required
            />
          </div>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="stitch">Stitching / barang *</label>
              <input
                id="stitch"
                className={`input ${stitchInvalid ? 'input-invalid' : ''}`}
                type="number"
                inputMode="numeric"
                min={minStitch}
                step="1"
                placeholder="10000"
                value={form.stitch}
                onChange={set('stitch')}
                aria-invalid={stitchInvalid}
                required
              />
              {stitchInvalid ? (
                <p className="field-error">
                  {stitchTooLow
                    ? `Minimal ${formatNumber(minStitch)} stitching`
                    : `Angka bulat ${formatNumber(minStitch)} - 1.000.000`}
                </p>
              ) : (
                minStitch > 1 && <p className="field-hint">Minimal {formatNumber(minStitch)}</p>
              )}
            </div>
            <div className="field">
              <label htmlFor="qty">Jumlah barang (pcs) *</label>
              <input
                id="qty"
                className={`input ${qtyInvalid ? 'input-invalid' : ''}`}
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                placeholder="50"
                value={form.qty}
                onChange={set('qty')}
                required
              />
              {qtyInvalid && <p className="field-error">Angka bulat 1 - 100.000</p>}
            </div>
          </div>

          <div className="field">
            <span className="label">Foto hasil pekerjaan *</span>
            <PhotoField
              file={photo}
              onChange={setPhoto}
              existingUrl={job?.photo_url}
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
              placeholder="Contoh: ada revisi dari konsumen"
              value={form.note}
              onChange={set('note')}
              maxLength={500}
            />
          </div>
        </section>

        <aside className="form-side">
          <section className="card">
            <h2 className="card-title">Perhitungan otomatis</h2>
            <WageBreakdown
              lines={[
                ['Harga per barang (15%)', wage.pricePerItem],
                ['Total nilai pekerjaan', wage.totalWorkValue],
              ]}
              totalLabel="Gaji karyawan (25%)"
              total={wage.wage}
            />
          </section>
          <Notice tone="purple">Gaji masuk rekap setelah owner memverifikasi pekerjaan ini.</Notice>
          <button
            type="submit"
            className="btn btn-primary btn-block btn-lg"
            disabled={submitting || photoBusy || needsPhoto || incomplete}
          >
            {submitting ? 'Mengirim...' : text.button}
          </button>
          {needsPhoto && <p className="field-hint center">Tambahkan foto dulu untuk mengirim.</p>}
        </aside>
      </form>

      {sent && (
        <SuccessModal
          tone="purple"
          title={mode === 'revision' ? 'Perbaikan terkirim' : 'Pekerjaan terkirim'}
          subtitle={`${sent.item_name} · ${sent.customer_name} · ${formatNumber(sent.actual_qty)} pcs`}
          message="Menunggu verifikasi owner."
          onClose={() => leave(`/riwayat/${sent.id}`)}
          actions={
            <>
              <button type="button" className="btn btn-outline" onClick={inputAgain}>
                Input lagi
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

export default function SubmitJobPage({ jobId }) {
  const existing = useApi(jobId ? `/me/jobs/${jobId}` : null, { enabled: Boolean(jobId) });
  const customers = useApi('/customers');
  const settings = useApi('/settings');
  const customerNames = (customers.data || []).map((c) => c.name);
  const minStitch = settings.data?.min_stitch || 1;

  if (!jobId) return <JobForm initialMode="new" customerNames={customerNames} minStitch={minStitch} />;

  if (!existing.data) {
    return (
      <>
        <PageHeader title={TEXT.new.title} />
        {existing.loading ? <Spinner /> : <LoadError error={existing.error} onRetry={existing.reload} />}
      </>
    );
  }

  const job = existing.data;
  if (!isEditable(job)) {
    return (
      <>
        <PageHeader title="Pekerjaan tidak bisa diubah" />
        <Notice
          tone="warning"
          action={
            <a className="btn btn-outline btn-sm" href={`#/riwayat/${job.id}`}>
              <Icon name="arrowLeft" size={16} /> Lihat detail
            </a>
          }
        >
          {job.item_name} sudah berstatus "{statusLabel(job.status)}" sehingga tidak bisa diubah lagi.
        </Notice>
      </>
    );
  }

  return (
    <JobForm
      initialMode={job.status === 'dikerjakan' ? 'revision' : 'edit'}
      job={job}
      customerNames={customerNames}
      minStitch={minStitch}
    />
  );
}
