// Langkah 1: ajukan pekerjaan ke owner (juga dipakai untuk edit & ajukan ulang).
import { useRef, useState } from 'react';
import Icon from '../../components/Icon';
import { SuccessModal } from '../../components/Modal';
import { JobStepper, LoadError, Notice, PageHeader, Spinner, WageBreakdown } from '../../components/ui';
import { api } from '../../lib/api';
import { useToast } from '../../lib/feedback';
import { useApi, useRefresh } from '../../lib/useApi';
import { navigate } from '../../lib/router';
import { calcWage } from '../../lib/wage';
import { statusLabel } from '../../lib/jobs';

const MAX_STITCH = 1_000_000;
const MAX_QTY = 100_000;

const toForm = (job) => ({
  customer_name: job?.customer_name || '',
  item_name: job?.item_name || '',
  target_stitch: job ? String(job.target_stitch) : '',
  target_qty: job ? String(job.target_qty) : '',
  note: job?.request_note || '',
});

const isWholeNumber = (value, max) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= max;

const TEXT = {
  new: {
    title: 'Ajukan pekerjaan',
    subtitle: 'Langkah 1: ajukan dulu ke owner. Hasil kerja diinput setelah pekerjaan disetujui dan selesai.',
    button: 'Ajukan ke owner',
  },
  edit: {
    title: 'Edit pengajuan',
    subtitle: 'Pengajuan belum diproses owner, jadi masih bisa diubah.',
    button: 'Simpan perubahan',
  },
  resubmit: {
    title: 'Ajukan ulang',
    subtitle: 'Data lama sudah terisi. Perbaiki sesuai alasan penolakan, lalu ajukan lagi.',
    button: 'Ajukan ulang ke owner',
  },
};

function JobRequestForm({ initialMode, job, customerNames }) {
  const toast = useToast();
  // Mode dikunci saat form dibuka: setelah ajukan ulang, status job berubah tapi teks tetap.
  const [mode] = useState(initialMode);
  const { refreshAll } = useRefresh();
  const [form, setForm] = useState(() => toForm(job));
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(null);
  const submittingRef = useRef(false);
  const text = TEXT[mode];

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const estimate = calcWage(form.target_stitch, form.target_qty);
  const stitchInvalid = form.target_stitch !== '' && !isWholeNumber(form.target_stitch, MAX_STITCH);
  const qtyInvalid = form.target_qty !== '' && !isWholeNumber(form.target_qty, MAX_QTY);

  const handleSubmit = async (e) => {
    e.preventDefault();
    // Ref, bukan state: dua ketukan cepat bisa lolos sebelum state ter-update.
    if (submittingRef.current) return;
    if (!isWholeNumber(form.target_stitch, MAX_STITCH) || !isWholeNumber(form.target_qty, MAX_QTY)) {
      toast.error('Target stitching dan jumlah barang harus angka bulat lebih dari 0.');
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const body = {
        ...form,
        target_stitch: Number(form.target_stitch),
        target_qty: Number(form.target_qty),
      };
      const data = mode === 'new' ? await api.post('/me/jobs', body) : await api.put(`/me/jobs/${job.id}`, body);
      refreshAll();
      if (mode === 'edit') {
        toast.success(data.message);
        navigate(`/riwayat/${data.job.id}`);
      } else {
        setSuccess(data.job);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const startAnother = () => {
    setSuccess(null);
    if (mode === 'new') {
      // Konsumen dibiarkan: biasanya beberapa barang untuk konsumen yang sama.
      setForm((f) => ({ ...toForm(null), customer_name: f.customer_name }));
    } else {
      navigate('/ajukan');
    }
  };

  return (
    <>
      <PageHeader title={text.title} subtitle={text.subtitle} />

      {mode === 'resubmit' && job.reject_reason && (
        <Notice tone="error" title="Alasan penolakan (owner)">
          {job.reject_reason}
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
              <label htmlFor="stitch">Target stitching / barang *</label>
              <input
                id="stitch"
                className={`input ${stitchInvalid ? 'input-invalid' : ''}`}
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                placeholder="10000"
                value={form.target_stitch}
                onChange={set('target_stitch')}
                required
              />
              {stitchInvalid && <p className="field-error">Angka bulat 1 - 1.000.000</p>}
            </div>
            <div className="field">
              <label htmlFor="qty">Target jumlah barang (pcs) *</label>
              <input
                id="qty"
                className={`input ${qtyInvalid ? 'input-invalid' : ''}`}
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                placeholder="50"
                value={form.target_qty}
                onChange={set('target_qty')}
                required
              />
              {qtyInvalid && <p className="field-error">Angka bulat 1 - 100.000</p>}
            </div>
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
            <h2 className="card-title">Perkiraan gaji</h2>
            <WageBreakdown
              lines={[
                ['Harga per barang (15%)', estimate.pricePerItem],
                ['Perkiraan nilai', estimate.totalWorkValue],
              ]}
              totalLabel="Perkiraan gaji (25%)"
              total={estimate.wage}
            />
          </section>

          <section className="card">
            <h2 className="card-title">Alur pekerjaan</h2>
            {/* Setelah diajukan, langkah berikutnya adalah persetujuan owner. */}
            <JobStepper job={{ status: 'diajukan' }} />
            <p className="muted small">Setelah owner setuju, kerjakan lalu input hasilnya.</p>
          </section>

          <button
            type="submit"
            className="btn btn-primary btn-block btn-lg"
            disabled={submitting || !form.customer_name.trim() || !form.item_name.trim()}
          >
            {submitting ? 'Mengirim...' : text.button}
          </button>
        </aside>
      </form>

      {success && (
        <SuccessModal
          title={mode === 'resubmit' ? 'Pekerjaan berhasil diajukan ulang' : 'Pekerjaan berhasil diajukan'}
          subtitle={`${success.item_name} · ${success.customer_name}`}
          message="Menunggu persetujuan owner. Setelah disetujui, kerjakan dan input hasilnya."
          onClose={startAnother}
          actions={
            <>
              <button type="button" className="btn btn-outline" onClick={startAnother}>
                Ajukan lagi
              </button>
              <button type="button" className="btn btn-primary" onClick={() => navigate(`/riwayat/${success.id}`)}>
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
  const customerNames = (customers.data || []).map((c) => c.name);

  if (!jobId) return <JobRequestForm initialMode="new" customerNames={customerNames} />;

  if (!existing.data) {
    return (
      <>
        <PageHeader title="Ajukan pekerjaan" />
        {existing.loading ? <Spinner /> : <LoadError error={existing.error} onRetry={existing.reload} />}
      </>
    );
  }

  const job = existing.data;
  if (!['diajukan', 'ditolak'].includes(job.status)) {
    return (
      <>
        <PageHeader title="Pengajuan tidak bisa diubah" />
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
    <JobRequestForm initialMode={job.status === 'ditolak' ? 'resubmit' : 'edit'} job={job} customerNames={customerNames} />
  );
}
