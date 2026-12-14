// Verifikasi: owner mengecek pekerjaan + foto, lalu verifikasi (bisa banyak sekaligus) atau minta revisi.
import { useState } from 'react';
import Icon from '../../components/Icon';
import JobRow from '../../components/JobRow';
import {
  AmountBox,
  DetailRows,
  EmptyState,
  FilterPills,
  LoadError,
  Notice,
  PageHeader,
  Spinner,
  StatusBadge,
} from '../../components/ui';
import { api } from '../../lib/api';
import { useDialog, useToast } from '../../lib/feedback';
import { formatRupiah } from '../../lib/format';
import { jobRows } from '../../lib/ownerJobRows';
import { navigate } from '../../lib/router';
import { useApi, useAutoReload, useRefresh } from '../../lib/useApi';
import { JobInfo, JobPhoto } from './JobInfo';

const TABS = {
  menunggu: { path: '/owner/jobs?status=menunggu_verifikasi&sort=oldest_result', empty: 'Tidak ada pekerjaan yang menunggu verifikasi.' },
  riwayat: { path: '/owner/jobs?status=dikerjakan,selesai&sort=recent&limit=200', empty: 'Belum ada pekerjaan yang diproses.' },
};

const pickedList = (jobs) => (
  <ul className="plain-list">
    {jobs.slice(0, 6).map((job) => (
      <li key={job.id}>
        {job.item_name} · {job.employee_name} ({formatRupiah(job.employee_wage)})
      </li>
    ))}
    {jobs.length > 6 && <li>dan {jobs.length - 6} lainnya</li>}
  </ul>
);

function VerifyActions({ job, onDone }) {
  const dialog = useDialog();
  const toast = useToast();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (request) => {
    setBusy(true);
    try {
      const data = await request();
      toast.success(data.message);
      onDone();
    } catch (err) {
      toast.error(err.message);
      if (err.status === 409) onDone();
    } finally {
      setBusy(false);
    }
  };

  const askRevision = async () => {
    const reason = await dialog.askText({
      title: 'Minta revisi',
      subtitle: `${job.item_name} · oleh ${job.employee_name}`,
      label: 'Yang perlu diperbaiki',
      placeholder: 'Contoh: foto kurang jelas, jumlah pcs tidak sesuai.',
      hint: 'Karyawan melihat catatan ini, memperbaiki, lalu mengirim ulang.',
      confirmLabel: 'Kirim permintaan revisi',
      tone: 'danger',
    });
    if (reason) run(() => api.post(`/owner/jobs/${job.id}/revision`, { reason }));
  };

  const verify = async () => {
    const ok = await dialog.confirm({
      title: 'Verifikasi pekerjaan ini?',
      message: `${job.item_name} oleh ${job.employee_name} (${formatRupiah(job.employee_wage)}) masuk rekap gaji. Kalau ternyata salah, verifikasi masih bisa dibatalkan selama periodenya belum ditutup.`,
      confirmLabel: 'Verifikasi',
      tone: 'success',
    });
    if (ok) run(() => api.post('/owner/jobs/verify', { ids: [job.id], note }));
  };

  return (
    <>
      {job.revision_note && (
        <Notice tone="info" title="Kiriman perbaikan">
          Revisi yang diminta sebelumnya: {job.revision_note}
        </Notice>
      )}
      <AmountBox label="Gaji karyawan (25%)" amount={job.employee_wage} tone="blue" />
      <div className="field">
        <label htmlFor="verify-note">Catatan untuk karyawan (opsional)</label>
        <input
          id="verify-note"
          className="input"
          placeholder="Sesuai, diterima."
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <p className="muted small">Cek fisik barang dulu. Kalau sesuai, verifikasi; kalau tidak, minta revisi.</p>
      <div className="btn-pair">
        <button type="button" className="btn btn-outline-danger" onClick={askRevision} disabled={busy}>
          Minta revisi
        </button>
        <button type="button" className="btn btn-success" onClick={verify} disabled={busy}>
          Verifikasi
        </button>
      </div>
    </>
  );
}

// Batalkan verifikasi: pekerjaan Selesai dikembalikan ke karyawan (Perlu revisi).
// Hanya bisa selama periode gajinya belum ditutup.
function UnverifyAction({ job }) {
  const dialog = useDialog();
  const { refreshAll } = useRefresh();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  if (job.period_closed) {
    return (
      <p className="muted small">
        Periode gaji pekerjaan ini sudah ditutup, jadi verifikasinya tidak bisa dibatalkan lagi.
      </p>
    );
  }

  const unverify = async () => {
    const reason = await dialog.askText({
      title: 'Batalkan verifikasi?',
      subtitle: `${job.item_name} · oleh ${job.employee_name}`,
      label: 'Yang perlu diperbaiki',
      placeholder: 'Contoh: jumlah pcs ternyata kurang, foto bukan barang ini.',
      hint: `Gaji ${formatRupiah(job.employee_wage)} keluar dari rekap. Karyawan memperbaiki lalu mengirim ulang.`,
      confirmLabel: 'Batalkan verifikasi',
      tone: 'danger',
    });
    if (!reason) return;
    setBusy(true);
    try {
      const data = await api.post(`/owner/jobs/${job.id}/unverify`, { reason });
      toast.success(data.message);
      refreshAll();
    } catch (err) {
      toast.error(err.message);
      if (err.status === 409) refreshAll();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="detail-footer">
      <p className="muted small">Salah verifikasi? Kembalikan ke karyawan untuk diperbaiki.</p>
      <button type="button" className="btn btn-outline-danger" onClick={unverify} disabled={busy}>
        <Icon name="arrowLeft" size={16} /> {busy ? 'Membatalkan...' : 'Batalkan verifikasi'}
      </button>
    </div>
  );
}

function Detail({ tab, job, onDone, onBack }) {
  return (
    <section className="card detail-card">
      <button type="button" className="back-link" onClick={onBack}>
        <Icon name="arrowLeft" size={16} /> Kembali ke daftar
      </button>
      <div className="card-head">
        <h2 className="card-title">Detail pekerjaan</h2>
        {tab === 'riwayat' && <StatusBadge status={job.status} />}
      </div>
      {tab === 'menunggu' ? (
        <>
          <JobPhoto job={job} />
          <DetailRows rows={jobRows(job)} />
          <div className="detail-footer">
            <VerifyActions key={job.id} job={job} onDone={onDone} />
          </div>
        </>
      ) : (
        <>
          <JobInfo job={job} />
          <AmountBox label="Gaji karyawan (25%)" amount={job.employee_wage} tone={job.status === 'selesai' ? 'green' : 'blue'} />
          {job.status === 'selesai' && <UnverifyAction key={job.id} job={job} />}
        </>
      )}
    </section>
  );
}

export default function VerificationPage({ tab: rawTab, jobId }) {
  const tab = TABS[rawTab] ? rawTab : 'menunggu';
  const dialog = useDialog();
  const toast = useToast();
  const { refreshAll } = useRefresh();
  const list = useApi(TABS[tab].path);
  useAutoReload(list.reload, { key: tab });
  const items = list.data?.items || [];
  const selectedId = jobId ? Number(jobId) : null;
  const selected = items.find((job) => job.id === selectedId) || null;
  const [checked, setChecked] = useState([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  const waiting = tab === 'menunggu';
  const checkedIds = checked.filter((id) => items.some((job) => job.id === id));
  const toggle = (id) => setChecked((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const allChecked = items.length > 0 && checkedIds.length === items.length;

  // Setelah memproses satu pekerjaan, langsung buka pekerjaan berikutnya di antrean.
  const afterAction = () => {
    const index = items.findIndex((job) => job.id === selectedId);
    const next = items[index + 1] || items[index - 1];
    refreshAll();
    navigate(next && next.id !== selectedId ? `/verifikasi/${tab}/${next.id}` : `/verifikasi/${tab}`, { replace: true });
  };

  const verifyChecked = async () => {
    const picked = items.filter((job) => checkedIds.includes(job.id));
    const ok = await dialog.confirm({
      title: `Verifikasi ${picked.length} pekerjaan?`,
      message: pickedList(picked),
      confirmLabel: 'Verifikasi semua',
      tone: 'success',
    });
    if (!ok) return;
    setBulkBusy(true);
    try {
      const data = await api.post('/owner/jobs/verify', { ids: checkedIds });
      toast.success(data.message);
      setChecked([]);
      refreshAll();
      navigate('/verifikasi/menunggu', { replace: true });
    } catch (err) {
      toast.error(err.message);
      refreshAll();
    } finally {
      setBulkBusy(false);
    }
  };

  const tabOptions = [
    ['menunggu', waiting && list.data ? `Menunggu verifikasi (${items.length})` : 'Menunggu verifikasi'],
    ['riwayat', 'Riwayat'],
  ];

  return (
    <>
      <PageHeader title="Verifikasi" subtitle="Cek pekerjaan dan foto dari karyawan, lalu verifikasi atau minta revisi" />
      <FilterPills options={tabOptions} value={tab} onChange={(key) => navigate(`/verifikasi/${key}`)} />
      <LoadError error={list.error} onRetry={list.reload} />

      <div className={`split ${selectedId ? 'split-has-detail' : ''}`}>
        <section className="card split-list">
          {!list.data && list.loading && <Spinner />}
          {list.data && items.length === 0 && <EmptyState title={TABS[tab].empty} />}
          <div className="job-list">
            {items.map((job) => (
              <JobRow
                key={job.id}
                job={job}
                meta={`${job.customer_name} · ${job.employee_name}`}
                selected={job.id === selectedId}
                onClick={() => navigate(`/verifikasi/${tab}/${job.id}`)}
                checked={checkedIds.includes(job.id)}
                onCheck={waiting ? () => toggle(job.id) : undefined}
              />
            ))}
          </div>
          {waiting && items.length > 0 && (
            <div className="bulk-bar">
              <div>
                <strong>{checkedIds.length} dipilih</strong>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setChecked(allChecked ? [] : items.map((job) => job.id))}
                >
                  {allChecked ? 'Batal pilih' : 'Pilih semua'}
                </button>
              </div>
              <button
                type="button"
                className="btn btn-success"
                disabled={!checkedIds.length || bulkBusy}
                onClick={verifyChecked}
              >
                Verifikasi yang dipilih
              </button>
            </div>
          )}
        </section>

        <div className="split-detail">
          {selected ? (
            <Detail tab={tab} job={selected} onDone={afterAction} onBack={() => navigate(`/verifikasi/${tab}`)} />
          ) : selectedId && list.loading ? (
            <section className="card">
              <Spinner />
            </section>
          ) : (
            <section className="card detail-placeholder">
              <EmptyState title={selectedId ? 'Pekerjaan sudah diproses' : 'Pilih pekerjaan'}>
                {selectedId
                  ? 'Pekerjaan ini sudah tidak ada di antrean. Cek tab Riwayat.'
                  : 'Ketuk salah satu pekerjaan untuk melihat foto dan memprosesnya.'}
              </EmptyState>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
