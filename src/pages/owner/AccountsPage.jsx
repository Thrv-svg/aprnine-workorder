import { useState } from 'react';
import { EmptyState, FilterPills, LoadError, PageHeader, Spinner } from '../../components/ui';
import { api } from '../../lib/api';
import { useDialog, useToast } from '../../lib/feedback';
import { formatDateTime, formatRupiah, initial } from '../../lib/format';
import { useApi, useRefresh } from '../../lib/useApi';

const SETTING_FIELDS = [
  ['min_stitch', 'Minimal stitching / barang', 'Input di bawah angka ini ditolak (merah).'],
  ['meal_allowance', 'Uang makan per hari (Rp)', 'Per hari karyawan upload pekerjaan, termasuk Minggu.'],
  ['attendance_bonus', 'Bonus kehadiran (Rp)', 'Kalau upload penuh Senin–Sabtu dalam seminggu.'],
];

// Pengaturan: minimal stitching, uang makan, bonus kehadiran. Berlaku untuk periode yang belum ditutup.
function SettingsCard() {
  const toast = useToast();
  const { refreshAll } = useRefresh();
  const { data, error, reload } = useApi('/owner/settings');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const values = draft || data;

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body = Object.fromEntries(SETTING_FIELDS.map(([key]) => [key, values[key]]));
      const res = await api.put('/owner/settings', body);
      toast.success(res.message);
      setDraft(null);
      refreshAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card">
      <div className="card-head">
        <h2>Pengaturan gaji & input</h2>
      </div>
      <LoadError error={error} onRetry={reload} />
      {!values ? (
        !error && <Spinner />
      ) : (
        <form onSubmit={save}>
          <div className="settings-grid">
            {SETTING_FIELDS.map(([key, label, hint]) => (
              <div className="field" key={key}>
                <label htmlFor={`setting-${key}`}>{label}</label>
                <input
                  id={`setting-${key}`}
                  className="input"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={values[key]}
                  onChange={(e) => setDraft({ ...values, [key]: e.target.value })}
                  required
                />
                <p className="field-hint">{hint}</p>
              </div>
            ))}
          </div>
          <p className="muted small">
            Nominal baru berlaku untuk periode yang belum ditutup. Periode yang sudah ditutup tidak berubah.
            {data && ` Sekarang: makan ${formatRupiah(data.meal_allowance)}/hari, bonus ${formatRupiah(data.attendance_bonus)}.`}
          </p>
          <div className="card-actions">
            {draft && (
              <button type="button" className="btn btn-outline" onClick={() => setDraft(null)} disabled={saving}>
                Batal
              </button>
            )}
            <button type="submit" className="btn btn-primary" disabled={!draft || saving}>
              {saving ? 'Menyimpan...' : 'Simpan pengaturan'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

// Shift menentukan hari kerja untuk uang makan. Malam: Minggu malam - Senin subuh dihitung Senin.
function ShiftSelect({ account, onChanged }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const change = async (e) => {
    const shift = e.target.value;
    setBusy(true);
    try {
      const res = await api.post(`/owner/accounts/${account.id}/shift`, { shift });
      toast.success(`${account.name}: ${res.message.toLowerCase()}`);
      onChanged();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <select
      className="input input-sm"
      value={account.shift || 'siang'}
      onChange={change}
      disabled={busy}
      aria-label={`Shift ${account.name}`}
    >
      <option value="siang">Shift siang</option>
      <option value="malam">Shift malam</option>
    </select>
  );
}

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
        title="Akun & pengaturan"
        subtitle="Cek nama dan email Google sebelum menyetujui. 1 akun Google = 1 karyawan."
      />
      <SettingsCard />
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
                {a.approval_status === 'approved' && <ShiftSelect account={a} onChanged={reload} />}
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
