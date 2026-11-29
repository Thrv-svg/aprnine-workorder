import { useState } from 'react';
import { EmptyState, FilterPills, LoadError, PageHeader, Spinner } from '../../components/ui';
import { api } from '../../lib/api';
import { useDialog, useToast } from '../../lib/feedback';
import { formatDateTime, initial } from '../../lib/format';
import { useApi, useRefresh } from '../../lib/useApi';

export default function AccountsPage() {
  const dialog = useDialog();
  const toast = useToast();
  const { refreshAll } = useRefresh();
  const [status, setStatus] = useState('pending');
  const [busyId, setBusyId] = useState(null);
  const { data, error, loading, reload } = useApi(`/owner/accounts?status=${status}`);
  const counts = data?.counts || {};

  const changeStatus = async (account, next) => {
    const approve = next === 'approved';
    const ok = await dialog.confirm({
      title: approve ? 'Setujui akun ini?' : account.approval_status === 'approved' ? 'Cabut akses akun ini?' : 'Tolak akun ini?',
      message: `${account.name} (${account.email})${approve ? ' bisa login dan mengajukan pekerjaan.' : ' tidak bisa login lagi.'}`,
      confirmLabel: approve ? 'Setujui' : 'Ya, lanjutkan',
      tone: approve ? 'success' : 'danger',
    });
    if (!ok) return;
    setBusyId(account.id);
    try {
      const res = await api.post(`/owner/accounts/${account.id}/status`, { status: next });
      toast.success(res.message);
      refreshAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const tabs = [
    ['pending', `Menunggu (${counts.pending ?? 0})`],
    ['approved', `Disetujui (${counts.approved ?? 0})`],
    ['rejected', `Ditolak (${counts.rejected ?? 0})`],
  ];

  return (
    <>
      <PageHeader
        title="Akun karyawan"
        subtitle="Cek nama dan email Google sebelum menyetujui. 1 akun Google = 1 karyawan."
      />
      <FilterPills options={tabs} value={status} onChange={setStatus} />
      <LoadError error={error} onRetry={reload} />

      <section className="card">
        {!data && loading && <Spinner />}
        {data && data.items.length === 0 && (
          <EmptyState title={status === 'pending' ? 'Tidak ada pendaftaran baru' : 'Belum ada akun di daftar ini'} />
        )}
        <div className="pay-list">
          {(data?.items || []).map((a) => (
            <div key={a.id} className="pay-row">
              {a.avatar_url ? (
                <img className="avatar avatar-md" src={a.avatar_url} alt="" referrerPolicy="no-referrer" />
              ) : (
                <span className="avatar avatar-md">{initial(a.name)}</span>
              )}
              <div className="pay-row-main">
                <strong>{a.name}</strong>
                <span>{a.email}</span>
                <span>Daftar {formatDateTime(a.created_at)}</span>
              </div>
              <div className="row-actions">
                {a.approval_status !== 'approved' && (
                  <button
                    type="button"
                    className="btn btn-success btn-sm"
                    disabled={busyId === a.id}
                    onClick={() => changeStatus(a, 'approved')}
                  >
                    Setujui
                  </button>
                )}
                {a.approval_status !== 'rejected' && (
                  <button
                    type="button"
                    className="btn btn-outline-danger btn-sm"
                    disabled={busyId === a.id}
                    onClick={() => changeStatus(a, 'rejected')}
                  >
                    {a.approval_status === 'approved' ? 'Cabut akses' : 'Tolak'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
