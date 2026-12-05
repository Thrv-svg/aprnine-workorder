// Verifikasi: ACC/tolak pengajuan, lalu verifikasi atau minta revisi hasil pekerjaan.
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
import { navigate } from '../../lib/router';
import { useApi, useAutoReload, useRefresh } from '../../lib/useApi';
import { requestRows, resultRows } from '../../lib/ownerJobRows';
import { JobInfo, JobPhoto } from './JobInfo';

const TABS = {
  pengajuan: { path: '/owner/jobs?status=diajukan&sort=oldest_request', empty: 'Tidak ada pengajuan baru.' },
  hasil: { path: '/owner/jobs?status=menunggu_verifikasi&sort=oldest_result', empty: 'Tidak ada hasil yang menunggu verifikasi.' },
  riwayat: {
    path: '/owner/jobs?status=dikerjakan,selesai,ditolak&sort=recent&limit=200',
    empty: 'Belum ada pekerjaan yang diproses.',
  },
};

function RequestActions({ job, onDone }) {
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

  const reject = async () => {
    const reason = await dialog.askText({
      title: 'Tolak pengajuan',
      subtitle: `${job.item_name} · oleh ${job.employee_name}`,
      label: 'Alasan penolakan',
      placeholder: 'Contoh: jumlah stitching tidak sesuai. Mohon cek ulang lalu ajukan kembali.',
      hint: 'Alasan ini akan terlihat oleh karyawan.',
      confirmLabel: 'Tolak pengajuan',
      tone: 'danger',
    });
    if (reason) run(() => api.post(`/owner/jobs/${job.id}/reject`, { reason }));
  };

  return (
    <>
      {job.reject_reason && (
        <Notice tone="warning" title="Pengajuan ulang">
          Ditolak sebelumnya: {job.reject_reason}
        </Notice>
      )}
      <AmountBox label="Perkiraan gaji (25%)" amount={job.employee_wage} tone="blue" />
      <div className="field">
        <label htmlFor="owner-note">Catatan untuk karyawan (opsional)</label>
        <input
          id="owner-note"
          className="input"
          placeholder="Silakan dikerjakan."
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <p className="muted small">Jika disetujui, karyawan bisa mengerjakan lalu input hasil.</p>
      <div className="btn-pair">
        <button type="button" className="btn btn-outline-danger" onClick={reject} disabled={busy}>
          Tolak
        </button>
        <button
          type="button"
          className="btn btn-success"
          disabled={busy}
          onClick={() => run(() => api.post('/owner/jobs/approve', { ids: [job.id], note: note || 'Silakan dikerjakan.' }))}
        >
          Setujui
        </button>
      </div>
    </>
  );
}

function ResultActions({ job, onDone }) {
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
      placeholder: 'Contoh: foto kurang jelas, jumlah tidak sesuai.',
      hint: 'Karyawan melihat catatan ini, memperbaiki, lalu mengirim ulang hasil.',
      confirmLabel: 'Kirim permintaan revisi',
      tone: 'danger',
    });
    if (reason) run(() => api.post(`/owner/jobs/${job.id}/revision`, { reason }));
  };

  const verify = async () => {
    const ok = await dialog.confirm({
      title: 'Verifikasi hasil?',
      message: `${job.item_name} oleh ${job.employee_name} (${formatRupiah(job.employee_wage)}) akan masuk rekap gaji dan tidak bisa diubah lagi.`,
      confirmLabel: 'Verifikasi hasil',
      tone: 'success',
    });
    if (ok) run(() => api.post(`/owner/jobs/${job.id}/verify`, { note }));
  };

  return (
    <>
      {job.revision_note && (
        <Notice tone="info" title="Hasil revisi">
          Permintaan sebelumnya: {job.revision_note}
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
      <div className="btn-pair">
        <button type="button" className="btn btn-outline-danger" onClick={askRevision} disabled={busy}>
          Minta revisi
        </button>
        <button type="button" className="btn btn-success" onClick={verify} disabled={busy}>
          Verifikasi hasil
        </button>
      </div>
    </>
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
      {tab === 'pengajuan' && (
        <>
          <DetailRows rows={requestRows(job)} />
          <div className="detail-footer">
            <RequestActions key={job.id} job={job} onDone={onDone} />
          </div>
        </>
      )}
      {tab === 'hasil' && (
        <>
          <JobPhoto job={job} large />
          <DetailRows rows={resultRows(job)} />
          <div className="detail-footer">
            <ResultActions key={job.id} job={job} onDone={onDone} />
          </div>
        </>
      )}
      {tab === 'riwayat' && (
        <>
          <JobInfo job={job} />
          <AmountBox
            label={job.status === 'selesai' ? 'Gaji karyawan (25%)' : 'Perkiraan gaji (25%)'}
            amount={job.employee_wage}
            tone={job.status === 'selesai' ? 'green' : 'blue'}
          />
        </>
      )}
    </section>
  );
}

export default function VerificationPage({ tab: rawTab, jobId, counts }) {
  const tab = TABS[rawTab] ? rawTab : 'pengajuan';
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

  const approveChecked = async () => {
    const picked = items.filter((job) => checkedIds.includes(job.id));
    const ok = await dialog.confirm({
      title: `Setujui ${picked.length} pengajuan?`,
      message: (
        <ul className="plain-list">
          {picked.slice(0, 6).map((job) => (
            <li key={job.id}>
              {job.item_name} · {job.employee_name}
            </li>
          ))}
          {picked.length > 6 && <li>dan {picked.length - 6} lainnya</li>}
        </ul>
      ),
      confirmLabel: 'Setujui semua',
      tone: 'success',
    });
    if (!ok) return;
    setBulkBusy(true);
    try {
      const data = await api.post('/owner/jobs/approve', { ids: checkedIds, note: 'Silakan dikerjakan.' });
      toast.success(data.message);
      setChecked([]);
      refreshAll();
      navigate('/verifikasi/pengajuan', { replace: true });
    } catch (err) {
      toast.error(err.message);
      refreshAll();
    } finally {
      setBulkBusy(false);
    }
  };

  // Tab yang sedang dibuka memakai jumlah dari daftarnya sendiri (selalu cocok dengan isinya).
  const countFor = (key, fallback) => (key === tab && list.data ? items.length : fallback ?? 0);
  const tabOptions = [
    ['pengajuan', `Pengajuan (${countFor('pengajuan', counts.requests)})`],
    ['hasil', `Hasil pekerjaan (${countFor('hasil', counts.results)})`],
    ['riwayat', 'Riwayat'],
  ];

  return (
    <>
      <PageHeader title="Verifikasi" subtitle="Setujui pengajuan, lalu verifikasi hasil pekerjaan karyawan" />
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
                onCheck={tab === 'pengajuan' ? () => toggle(job.id) : undefined}
              />
            ))}
          </div>
          {tab === 'pengajuan' && items.length > 0 && (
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
                onClick={approveChecked}
              >
                Setujui yang dipilih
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
                  : 'Ketuk salah satu pekerjaan untuk melihat detail dan memprosesnya.'}
              </EmptyState>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
