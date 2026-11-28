import { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import GoogleLoginButton from './components/GoogleLoginButton';
import { compressImage } from './utils/image';
import ProductivityChart from './components/ProductivityChart';
import {
  formatDateShort,
  formatDateTime,
  formatNumber,
  formatPeriodLabel,
  formatRupiah,
} from './utils/format';

const API_BASE = import.meta.env.VITE_API_BASE_URL;
const SERVER_BASE = API_BASE.replace(/\/api\/?$/, '');
const TOKEN_KEY = 'aprnine_auth_token';

const getStoredToken = () => localStorage.getItem(TOKEN_KEY) || '';
const saveStoredToken = (token) => {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
};

const apiFetch = (url, options = {}) => {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch(url, {
    credentials: 'include',
    ...options,
    headers,
  });
};

// Respons error dari server/hosting tidak selalu JSON (mis. "Request Entity Too Large").
const readJson = async (res) => {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    if (res.status === 413) return { error: 'Ukuran foto terlalu besar. Coba foto lain.' };
    return { error: `Server sedang bermasalah (kode ${res.status}). Coba lagi sebentar.` };
  }
};

// Seperti readJson, tapi melempar error kalau server menjawab gagal.
const readOk = async (res) => {
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Kode ${res.status}`);
  return data;
};

const resolvePhotoUrl = (photoUrl) => {
  if (!photoUrl) return '';
  if (/^https?:\/\//i.test(photoUrl)) return photoUrl;
  return `${SERVER_BASE}${photoUrl}`;
};

function getInitialWeekRange() {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const toIso = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { start: toIso(monday), end: toIso(sunday), today: toIso(now) };
}

export default function App() {
  const initialDates = getInitialWeekRange();

  const [authLoading, setAuthLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);
  const [customers, setCustomers] = useState([]);

  const [startDate, setStartDate] = useState(initialDates.start);
  const [endDate, setEndDate] = useState(initialDates.end);

  const [empTab, setEmpTab] = useState('beranda');
  const [ownerTab, setOwnerTab] = useState('beranda');

  const [empDashboard, setEmpDashboard] = useState(null);
  const [empSubmissions, setEmpSubmissions] = useState({ items: [], counts: {} });
  const [empStatusFilter, setEmpStatusFilter] = useState('Semua');
  const [empPayments, setEmpPayments] = useState([]);

  const [ownerDashboard, setOwnerDashboard] = useState(null);
  const [verifySubmissions, setVerifySubmissions] = useState({ items: [], counts: {} });
  const [verifyStatusFilter, setVerifyStatusFilter] = useState('Menunggu');
  const [selectedVerifyIds, setSelectedVerifyIds] = useState([]);
  const [adminNote, setAdminNote] = useState('');

  const [recapData, setRecapData] = useState(null);
  const [paymentsList, setPaymentsList] = useState([]);
  const [paymentTabStatus, setPaymentTabStatus] = useState('Belum Dibayar');
  const [selectedPaymentIds, setSelectedPaymentIds] = useState([]);

  const [detailJob, setDetailJob] = useState(null);
  const [detailBackTab, setDetailBackTab] = useState('riwayat');

  const [formCustomerId, setFormCustomerId] = useState('');
  const [formItemName, setFormItemName] = useState('');
  const [formStitch, setFormStitch] = useState('');
  const [formQty, setFormQty] = useState('');
  const [formDate, setFormDate] = useState(initialDates.today);
  const [formPhoto, setFormPhoto] = useState(null);
  const [formPhotoPreview, setFormPhotoPreview] = useState('');
  const [jobSubmitting, setJobSubmitting] = useState(false);
  const [photoProcessing, setPhotoProcessing] = useState(false);
  const [closingPeriod, setClosingPeriod] = useState(false);
  const [photoInputKey, setPhotoInputKey] = useState(0);
  const jobSubmittingRef = useRef(false);

  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Pendaftaran karyawan baru: credential Google disimpan sementara sampai nama diisi.
  const [registration, setRegistration] = useState(null);
  const [registerName, setRegisterName] = useState('');
  const [registerSubmitting, setRegisterSubmitting] = useState(false);
  const [authNotice, setAuthNotice] = useState({ type: '', text: '' });

  const [accounts, setAccounts] = useState({ items: [], counts: {} });
  const [accountStatusFilter, setAccountStatusFilter] = useState('pending');

  const periodLabel = formatPeriodLabel(startDate, endDate);

  const showMessage = useCallback((type, text) => {
    setFeedback({ type, text });
    window.setTimeout(() => setFeedback({ type: '', text: '' }), 4500);
  }, []);

  useEffect(() => {
    apiFetch(`${API_BASE}/auth/me`)
      .then(async (res) => {
        if (!res.ok) {
          saveStoredToken('');
          return null;
        }
        const data = await readJson(res);
        return data.user || null;
      })
      .then((user) => setCurrentUser(user))
      .catch(() => setCurrentUser(null))
      .finally(() => setAuthLoading(false));
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    apiFetch(`${API_BASE}/customers`)
      .then((res) => (res.ok ? res.json() : []))
      .then((list) => {
        setCustomers(list);
        if (list.length && !formCustomerId) {
          setFormCustomerId(String(list[0].id));
        }
      })
      .catch(() => {});
  }, [currentUser]);

  const handleGoogleCredential = useCallback(
    async (credential) => {
      setAuthNotice({ type: '', text: '' });
      try {
        const res = await apiFetch(`${API_BASE}/auth/google`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ credential }),
        });
        const data = await readJson(res);
        if (res.status === 403 && data.account_status) {
          setAuthNotice({
            type: data.account_status === 'pending' ? 'info' : 'error',
            text: data.error,
          });
          return;
        }
        if (!res.ok) throw new Error(data.error || 'Login Google gagal');
        if (data.needs_registration) {
          setRegistration({ credential, email: data.email });
          setRegisterName('');
          return;
        }
        if (data.token) {
          saveStoredToken(data.token);
        }
        setCurrentUser(data.user);
        setEmpTab('beranda');
        setOwnerTab('beranda');
        showMessage('success', `Selamat datang, ${data.user.name}`);
      } catch (err) {
        showMessage('error', err.message);
      }
    },
    [showMessage]
  );

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!registration) return;
    setRegisterSubmitting(true);
    try {
      const res = await apiFetch(`${API_BASE}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential: registration.credential, name: registerName }),
      });
      const data = await readJson(res);
      if (!res.ok) {
        // Token Google kedaluwarsa: ulangi dari tombol Google.
        if (res.status === 401) setRegistration(null);
        throw new Error(data.error || 'Pendaftaran gagal');
      }
      setRegistration(null);
      setAuthNotice({ type: 'info', text: data.message });
    } catch (err) {
      showMessage('error', err.message);
    } finally {
      setRegisterSubmitting(false);
    }
  };

  const handleAccountStatus = async (account, status) => {
    const verb = status === 'approved' ? 'menyetujui' : 'menolak';
    if (!window.confirm(`Yakin ${verb} akun "${account.name}" (${account.email})?`)) return;
    try {
      const res = await apiFetch(`${API_BASE}/owner/accounts/${account.id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error || 'Gagal mengubah status akun');
      showMessage('success', data.message);
      loadOwnerData();
    } catch (err) {
      showMessage('error', err.message);
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch(`${API_BASE}/auth/logout`, { method: 'POST' });
    } catch {
      // tetap bersihkan sesi lokal walau server sedang sleep
    }
    saveStoredToken('');
    if (window.google?.accounts?.id) {
      window.google.accounts.id.disableAutoSelect();
    }
    setCurrentUser(null);
    setDetailJob(null);
  };

  // Sesi habis / akun dicabut Admin: keluar dan beri tahu alasannya.
  const handleSessionLost = useCallback(() => {
    saveStoredToken('');
    setCurrentUser(null);
    setAuthNotice({
      type: 'error',
      text: 'Sesi berakhir atau akses akun dicabut. Silakan login lagi.',
    });
  }, []);

  const loadEmployeeData = useCallback(async () => {
    try {
      const [dashRes, subRes, payRes] = await Promise.all([
        apiFetch(`${API_BASE}/employee/dashboard?start_date=${startDate}&end_date=${endDate}`),
        apiFetch(`${API_BASE}/submissions?status=${encodeURIComponent(empStatusFilter)}`),
        apiFetch(`${API_BASE}/payroll/payments`),
      ]);
      if (dashRes.status === 401) {
        handleSessionLost();
        return;
      }
      // Kalau salah satu gagal, data lama tetap dipakai (tidak ditimpa pesan error -> layar putih).
      const [dash, subs, pays] = await Promise.all([
        readOk(dashRes),
        readOk(subRes),
        readOk(payRes),
      ]);
      setEmpDashboard(dash);
      setEmpSubmissions(subs);
      setEmpPayments(pays);
    } catch (err) {
      showMessage('error', `Gagal memuat data karyawan. ${err.message || ''}`.trim());
    }
  }, [startDate, endDate, empStatusFilter, showMessage, handleSessionLost]);

  const loadOwnerData = useCallback(async ({ paymentStatus } = {}) => {
    const payStatus = paymentStatus || paymentTabStatus;
    try {
      const [dashRes, verRes, recRes, payRes, accRes] = await Promise.all([
        apiFetch(`${API_BASE}/owner/dashboard?start_date=${startDate}&end_date=${endDate}`),
        apiFetch(`${API_BASE}/submissions?status=${encodeURIComponent(verifyStatusFilter)}`),
        apiFetch(`${API_BASE}/payroll/recap?start_date=${startDate}&end_date=${endDate}`),
        apiFetch(`${API_BASE}/payroll/payments?status=${encodeURIComponent(payStatus)}`),
        apiFetch(`${API_BASE}/owner/accounts?status=${accountStatusFilter}`),
      ]);
      if (dashRes.status === 401) {
        handleSessionLost();
        return;
      }
      // Kalau salah satu gagal, data lama tetap dipakai (tidak ditimpa pesan error -> layar putih).
      const [dash, ver, rec, payData, acc] = await Promise.all([
        readOk(dashRes),
        readOk(verRes),
        readOk(recRes),
        readOk(payRes),
        readOk(accRes),
      ]);
      setOwnerDashboard(dash);
      setVerifySubmissions(ver);
      setRecapData(rec);
      setAccounts(acc);
      setPaymentsList(payData);
      if (payStatus === 'Belum Dibayar') {
        setSelectedPaymentIds(payData.map((p) => p.id));
      } else {
        setSelectedPaymentIds([]);
      }
    } catch (err) {
      showMessage('error', `Gagal memuat data Admin. ${err.message || ''}`.trim());
    }
  }, [
    startDate,
    endDate,
    verifyStatusFilter,
    paymentTabStatus,
    accountStatusFilter,
    showMessage,
    handleSessionLost,
  ]);

  useEffect(() => {
    if (!currentUser) return;
    if (currentUser.role === 'karyawan') {
      loadEmployeeData();
    } else if (currentUser.role === 'owner') {
      loadOwnerData();
    }
  }, [currentUser, loadEmployeeData, loadOwnerData]);

  const openDetail = async (id, backTo) => {
    try {
      const res = await apiFetch(`${API_BASE}/submissions/${id}`);
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memuat detail pekerjaan');
      setDetailJob(data);
      setDetailBackTab(backTo);
      if (currentUser.role === 'karyawan') setEmpTab('detail');
      else setOwnerTab('detail');
    } catch (err) {
      showMessage('error', err.message);
    }
  };

  const liveStitch = Number(formStitch || 0);
  const liveQty = Number(formQty || 0);
  const livePricePerItem = liveStitch * 0.15;
  const liveTotalValue = livePricePerItem * liveQty;
  const liveEmployeeWage = liveTotalValue * 0.25;

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoProcessing(true);
    try {
      const compressed = await compressImage(file);
      setFormPhoto(compressed);
      setFormPhotoPreview(URL.createObjectURL(compressed));
    } catch (err) {
      handleRemovePhoto();
      showMessage('error', err.message);
    } finally {
      setPhotoProcessing(false);
    }
  };

  const handleRemovePhoto = () => {
    setFormPhoto(null);
    setFormPhotoPreview('');
    // Reset input file supaya foto yang sama bisa dipilih lagi.
    setPhotoInputKey((k) => k + 1);
  };

  const handleSubmitJob = async (e) => {
    e.preventDefault();
    // Ref, bukan state: dua klik cepat bisa lolos sebelum state sempat ter-update.
    if (jobSubmittingRef.current || photoProcessing) return;
    if (!formPhoto) {
      showMessage('error', 'Foto hasil pekerjaan wajib diunggah.');
      return;
    }
    jobSubmittingRef.current = true;
    setJobSubmitting(true);
    const fd = new FormData();
    fd.append('customer_id', formCustomerId);
    fd.append('item_name', formItemName);
    fd.append('stitch_per_item', formStitch);
    fd.append('quantity_pcs', formQty);
    if (formDate) {
      fd.append('submitted_at', `${formDate} 09:00:00`);
    }
    if (formPhoto) {
      fd.append('photo', formPhoto);
    }

    try {
      const res = await apiFetch(`${API_BASE}/submissions`, { method: 'POST', body: fd });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error || 'Gagal menyimpan pekerjaan');
      setFormItemName('');
      setFormStitch('');
      setFormQty('');
      handleRemovePhoto();
      showMessage('success', data.message);
      setEmpTab('riwayat');
      loadEmployeeData();
    } catch (err) {
      showMessage('error', err.message);
    } finally {
      jobSubmittingRef.current = false;
      setJobSubmitting(false);
    }
  };

  const toggleVerifyId = (id) => {
    setSelectedVerifyIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleVerifyBulk = async (status) => {
    if (!selectedVerifyIds.length) {
      showMessage('error', 'Centang minimal 1 pekerjaan terlebih dahulu');
      return;
    }
    try {
      const res = await apiFetch(`${API_BASE}/submissions/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids: selectedVerifyIds,
          status,
          admin_note: adminNote,
        }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error || 'Gagal memverifikasi pekerjaan');
      setSelectedVerifyIds([]);
      setAdminNote('');
      showMessage('success', data.message);
      loadOwnerData();
    } catch (err) {
      showMessage('error', err.message);
    }
  };

  const handleClosePeriod = async () => {
    if (closingPeriod) return;
    if (
      !window.confirm(
        `Tutup periode ${periodLabel}? Setelah ditutup, pekerjaan di periode ini tidak bisa ditambah atau diubah.`
      )
    ) {
      return;
    }
    setClosingPeriod(true);
    try {
      const res = await apiFetch(`${API_BASE}/payroll/close-period`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          period_label: periodLabel,
          start_date: startDate,
          end_date: endDate,
        }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error || 'Gagal menutup periode');
      // Muat data dulu, baru pindah tab: kalau tidak, daftar gaji sempat tampil kosong.
      await loadOwnerData({ paymentStatus: 'Belum Dibayar' });
      setPaymentTabStatus('Belum Dibayar');
      setOwnerTab('pembayaran');
      showMessage('success', data.message);
    } catch (err) {
      showMessage('error', err.message);
    } finally {
      setClosingPeriod(false);
    }
  };

  const togglePaymentId = (id) => {
    setSelectedPaymentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedPaymentTotal = paymentsList
    .filter((p) => selectedPaymentIds.includes(p.id))
    .reduce((acc, p) => acc + Number(p.total_wage || 0), 0);

  const handleRecordPayment = async () => {
    if (!selectedPaymentIds.length) {
      showMessage('error', 'Pilih minimal 1 karyawan untuk dicatat pembayarannya');
      return;
    }
    // Semua tagihan otomatis tercentang, jadi pastikan Admin memang sudah membayar semuanya.
    const names = paymentsList
      .filter((p) => selectedPaymentIds.includes(p.id))
      .map((p) => `- ${p.employee_name} (${p.period_label}): ${formatRupiah(p.total_wage)}`)
      .join('\n');
    if (
      !window.confirm(
        `Catat sebagai SUDAH DIBAYAR?\n\n${names}\n\nTotal: ${formatRupiah(selectedPaymentTotal)}`
      )
    ) {
      return;
    }
    try {
      const res = await apiFetch(`${API_BASE}/payroll/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedPaymentIds }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error || 'Gagal mencatat pembayaran');
      setSelectedPaymentIds([]);
      showMessage('success', data.message);
      loadOwnerData();
    } catch (err) {
      showMessage('error', err.message);
    }
  };

  const renderBadgeClass = (status) => {
    if (status === 'Disetujui' || status === 'Sudah Dibayar') return 'badge badge-disetujui';
    if (status === 'Ditolak') return 'badge badge-ditolak';
    return 'badge badge-menunggu';
  };

  const renderThumb = (photoUrl) => {
    if (photoUrl) {
      return <img className="job-thumb" src={resolvePhotoUrl(photoUrl)} alt="Hasil Bordir" />;
    }
    return <div className="job-thumb-placeholder">APR NINE</div>;
  };

  if (authLoading) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <div className="auth-logo">APR NINE WORK SYSTEM</div>
          <p className="muted">Memeriksa sesi login...</p>
          <p className="muted">Jika server baru bangun, ini bisa butuh sampai 1 menit.</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <div className="auth-logo">APR NINE WORK SYSTEM</div>
          <h1>Masuk ke Sistem Kerja</h1>
          <p className="auth-desc">
            Gunakan akun Google Anda untuk masuk ke dashboard produksi &amp; penggajian APR NINE.
          </p>

          {feedback.text && (
            <div className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-success'}`}>
              {feedback.text}
            </div>
          )}

          {authNotice.text && (
            <div className={`alert ${authNotice.type === 'error' ? 'alert-error' : 'alert-success'}`}>
              {authNotice.text}
            </div>
          )}

          {registration ? (
            <form className="form-grid auth-register" onSubmit={handleRegister}>
              <p className="muted">
                Akun <strong>{registration.email}</strong> belum terdaftar. Isi nama lengkap Anda
                sebagai karyawan. Nama ini tidak bisa diubah sendiri dan akan dicek oleh Admin.
              </p>
              <div className="field">
                <label htmlFor="registerName">Nama Lengkap Karyawan *</label>
                <input
                  id="registerName"
                  className="input-control"
                  placeholder="Contoh: Budi Santoso"
                  value={registerName}
                  onChange={(e) => setRegisterName(e.target.value)}
                  minLength={3}
                  maxLength={100}
                  autoComplete="name"
                  autoFocus
                  required
                />
              </div>
              <button
                type="submit"
                className="btn btn-navy btn-full"
                disabled={registerSubmitting || registerName.trim().length < 3}
              >
                {registerSubmitting ? 'Mengirim...' : 'Daftar sebagai Karyawan'}
              </button>
              <button
                type="button"
                className="btn btn-outline btn-full"
                onClick={() => setRegistration(null)}
              >
                Batal
              </button>
            </form>
          ) : (
            <GoogleLoginButton
              onCredential={handleGoogleCredential}
              onError={(msg) => showMessage('error', msg)}
            />
          )}

          <p className="auth-policy">
            1 akun Google = 1 karyawan. Akun baru baru bisa dipakai setelah disetujui Admin.
          </p>
        </div>
      </div>
    );
  }

  const renderDetailSection = () => {
    if (!detailJob) return null;
    return (
      <section className="card">
        <div className="section-header">
          <h2>Detail Pekerjaan</h2>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() =>
              currentUser.role === 'karyawan' ? setEmpTab(detailBackTab) : setOwnerTab(detailBackTab)
            }
          >
            Kembali
          </button>
        </div>

        {detailJob.photo_url ? (
          <img
            className="detail-banner"
            src={resolvePhotoUrl(detailJob.photo_url)}
            alt={detailJob.item_name}
          />
        ) : (
          <div className="detail-banner-placeholder">FOTO HASIL PEKERJAAN — APR NINE</div>
        )}

        <table className="detail-table">
          <tbody>
            <tr>
              <td>Status</td>
              <td>
                <span className={renderBadgeClass(detailJob.status)}>{detailJob.status}</span>
              </td>
            </tr>
            <tr>
              <td>Karyawan</td>
              <td>{detailJob.employee_name}</td>
            </tr>
            <tr>
              <td>Nama Konsumen</td>
              <td>{detailJob.customer_name}</td>
            </tr>
            <tr>
              <td>Nama Barang</td>
              <td>{detailJob.item_name}</td>
            </tr>
            <tr>
              <td>Stitching / Barang</td>
              <td>{formatNumber(detailJob.stitch_per_item)}</td>
            </tr>
            <tr>
              <td>Jumlah Barang</td>
              <td>{formatNumber(detailJob.quantity_pcs)} pcs</td>
            </tr>
            <tr>
              <td>Harga / Barang (15%)</td>
              <td>{formatRupiah(detailJob.price_per_item)}</td>
            </tr>
            <tr>
              <td>Total Nilai Pekerjaan</td>
              <td>{formatRupiah(detailJob.total_work_value)}</td>
            </tr>
            <tr className="detail-row-highlight">
              <td>Gaji Karyawan (25%)</td>
              <td>{formatRupiah(detailJob.employee_wage)}</td>
            </tr>
            <tr>
              <td>Tanggal Input</td>
              <td>{formatDateTime(detailJob.submitted_at)}</td>
            </tr>
            <tr>
              <td>Tanggal Persetujuan</td>
              <td>{formatDateTime(detailJob.approved_at)}</td>
            </tr>
          </tbody>
        </table>

        <div className="note-box">
          <strong>Catatan Admin:</strong>
          <p className="muted">{detailJob.admin_note || 'Belum ada catatan admin.'}</p>
        </div>
      </section>
    );
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-block">
          <span className="brand-title">APR NINE WORK SYSTEM</span>
          <span className="brand-sub">
            {currentUser.role === 'owner' ? 'Panel Owner / Admin' : 'Panel Karyawan Produksi'}
          </span>
        </div>

        <div className="role-controls">
          <div className="user-pill">
            {currentUser.avatar_url && (
              <img
                className="user-avatar"
                src={currentUser.avatar_url}
                alt={currentUser.name}
                referrerPolicy="no-referrer"
              />
            )}
            <div className="user-meta">
              <span className="user-name">{currentUser.name}</span>
              <span className="user-role-tag">{currentUser.position}</span>
            </div>
          </div>
          <button type="button" className="role-btn" onClick={handleLogout}>
            Keluar
          </button>
        </div>
      </header>

      {feedback.text && (
        <div className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {feedback.text}
        </div>
      )}

      {currentUser.role === 'karyawan' && (
        <>
          <nav className="nav-tabs">
            <button
              type="button"
              className={`nav-tab ${empTab === 'beranda' ? 'active' : ''}`}
              onClick={() => setEmpTab('beranda')}
            >
              Beranda
            </button>
            <button
              type="button"
              className={`nav-tab ${empTab === 'input' ? 'active' : ''}`}
              onClick={() => setEmpTab('input')}
            >
              Input Pekerjaan
            </button>
            <button
              type="button"
              className={`nav-tab ${empTab === 'riwayat' || empTab === 'detail' ? 'active' : ''}`}
              onClick={() => setEmpTab('riwayat')}
            >
              Riwayat Pekerjaan
            </button>
            <button
              type="button"
              className={`nav-tab ${empTab === 'pembayaran' ? 'active' : ''}`}
              onClick={() => setEmpTab('pembayaran')}
            >
              Riwayat Pembayaran
            </button>
            <button
              type="button"
              className={`nav-tab ${empTab === 'profil' ? 'active' : ''}`}
              onClick={() => setEmpTab('profil')}
            >
              Profil Saya
            </button>
          </nav>

          {empTab === 'beranda' && (
            <section className="card">
              <div className="section-header">
                <div>
                  <h2>Halo, {currentUser.name}</h2>
                  <p className="muted">{currentUser.position}</p>
                </div>
              </div>

              <div className="period-bar">
                <strong>Periode:</strong>
                <input
                  type="date"
                  className="input-control"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
                <span>s.d.</span>
                <input
                  type="date"
                  className="input-control"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
                <span className="muted">({periodLabel})</span>
              </div>

              <div className="hero-income" onClick={() => setEmpTab('riwayat')}>
                <div>
                  <div className="hero-income-label">Pendapatan Minggu Ini ({periodLabel})</div>
                  <div className="hero-income-amount">
                    {formatRupiah(empDashboard?.stats?.approved_wage)}
                  </div>
                </div>
                <span>Lihat Riwayat &rsaquo;</span>
              </div>

              <div className="grid-2">
                <div className="stat-box stat-box-approved">
                  <span className="stat-label">Disetujui</span>
                  <span className="stat-value stat-value-green">
                    {formatRupiah(empDashboard?.stats?.approved_wage)}
                  </span>
                </div>
                <div className="stat-box stat-box-pending">
                  <span className="stat-label">Menunggu</span>
                  <span className="stat-value">
                    {formatRupiah(empDashboard?.stats?.pending_wage)}
                  </span>
                </div>
              </div>

              <div className="grid-3">
                <div className="stat-box">
                  <span className="stat-value">
                    {formatNumber(empDashboard?.stats?.approved_jobs)}
                  </span>
                  <span className="stat-label">Pekerjaan</span>
                </div>
                <div className="stat-box">
                  <span className="stat-value">
                    {formatNumber(empDashboard?.stats?.total_pcs)} pcs
                  </span>
                  <span className="stat-label">Total Barang</span>
                </div>
                <div className="stat-box">
                  <span className="stat-value">
                    {formatNumber(empDashboard?.stats?.total_stitching)}
                  </span>
                  <span className="stat-label">Total Stitching</span>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-navy btn-full"
                onClick={() => setEmpTab('input')}
              >
                + Input Pekerjaan Baru
              </button>

              <div className="verify-actions">
                <button
                  type="button"
                  className="shortcut-row"
                  onClick={() => setEmpTab('riwayat')}
                >
                  <span>Riwayat Pekerjaan</span>
                  <span>&rsaquo;</span>
                </button>
                <button
                  type="button"
                  className="shortcut-row"
                  onClick={() => setEmpTab('pembayaran')}
                >
                  <span>Riwayat Pembayaran</span>
                  <span>&rsaquo;</span>
                </button>
                <button
                  type="button"
                  className="shortcut-row"
                  onClick={() => setEmpTab('profil')}
                >
                  <span>Profil Saya</span>
                  <span>&rsaquo;</span>
                </button>
              </div>
            </section>
          )}

          {empTab === 'input' && (
            <section className="card">
              <div className="section-header">
                <h2>Input Pekerjaan</h2>
              </div>

              <form className="form-grid" onSubmit={handleSubmitJob}>
                <div className="field">
                  <label htmlFor="customer">Nama Konsumen *</label>
                  <select
                    id="customer"
                    className="select-control"
                    value={formCustomerId}
                    onChange={(e) => setFormCustomerId(e.target.value)}
                    required
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="itemName">Nama Barang *</label>
                  <input
                    id="itemName"
                    className="input-control"
                    placeholder="Contoh: Bordir Kemeja"
                    value={formItemName}
                    onChange={(e) => setFormItemName(e.target.value)}
                    required
                  />
                </div>

                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="stitchCount">Jumlah Stitching (per barang) *</label>
                    <input
                      id="stitchCount"
                      type="number"
                      min="1"
                      className="input-control"
                      placeholder="10000"
                      value={formStitch}
                      onChange={(e) => setFormStitch(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="qtyPcs">Jumlah Barang (pcs) *</label>
                    <input
                      id="qtyPcs"
                      type="number"
                      min="1"
                      className="input-control"
                      placeholder="50"
                      value={formQty}
                      onChange={(e) => setFormQty(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="jobDate">Tanggal Pekerjaan</label>
                  <input
                    id="jobDate"
                    type="date"
                    className="input-control"
                    value={formDate}
                    max={initialDates.today}
                    onChange={(e) => setFormDate(e.target.value)}
                    required
                  />
                </div>

                <div className="calc-box">
                  <h3>Perhitungan Otomatis</h3>
                  <div className="calc-row">
                    <span>Harga per Barang (15%)</span>
                    <strong>{formatRupiah(livePricePerItem)}</strong>
                  </div>
                  <div className="calc-row">
                    <span>Total Nilai Pekerjaan</span>
                    <strong>{formatRupiah(liveTotalValue)}</strong>
                  </div>
                  <div className="calc-row calc-row-highlight">
                    <span>Gaji Karyawan (25%)</span>
                    <strong>{formatRupiah(liveEmployeeWage)}</strong>
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="photoFile">Foto Hasil Pekerjaan *</label>
                  <div className="photo-upload-row">
                    <input
                      key={photoInputKey}
                      id="photoFile"
                      type="file"
                      accept="image/*"
                      className="input-control"
                      onChange={handlePhotoChange}
                      disabled={photoProcessing || jobSubmitting}
                    />
                    {photoProcessing && <span className="muted">Memproses foto...</span>}
                    {formPhotoPreview && (
                      <>
                        <img
                          className="photo-preview"
                          src={formPhotoPreview}
                          alt="Preview Hasil Pekerjaan"
                        />
                        <button
                          type="button"
                          className="btn btn-outline-danger"
                          onClick={handleRemovePhoto}
                        >
                          Hapus Foto
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn btn-crimson btn-full"
                  disabled={jobSubmitting || photoProcessing}
                >
                  {jobSubmitting ? 'Menyimpan...' : 'Simpan'}
                </button>
              </form>
            </section>
          )}

          {empTab === 'riwayat' && (
            <section className="card">
              <div className="section-header">
                <h2>Riwayat Pekerjaan</h2>
              </div>

              <div className="filter-pills">
                {['Semua', 'Disetujui', 'Menunggu', 'Ditolak'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`pill ${empStatusFilter === st ? 'active' : ''}`}
                    onClick={() => setEmpStatusFilter(st)}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="job-list">
                {empSubmissions.items.length === 0 && (
                  <p className="empty-text">Belum ada data pekerjaan pada filter ini.</p>
                )}
                {empSubmissions.items.map((item) => (
                  <div
                    key={item.id}
                    className="job-card job-card-clickable"
                    onClick={() => openDetail(item.id, 'riwayat')}
                  >
                    {renderThumb(item.photo_url)}
                    <div className="job-info">
                      <div className="job-title">{item.item_name}</div>
                      <div className="job-meta">{item.customer_name}</div>
                      <div className="job-meta">
                        {formatNumber(item.quantity_pcs)} pcs |{' '}
                        {formatNumber(item.stitch_per_item)} stitch
                      </div>
                      <div className="job-wage">{formatRupiah(item.employee_wage)}</div>
                    </div>
                    <div className="job-right">
                      <span className={renderBadgeClass(item.status)}>{item.status}</span>
                      <span className="muted">{formatDateShort(item.submitted_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {empTab === 'pembayaran' && (
            <section className="card">
              <div className="section-header">
                <h2>Riwayat Pembayaran</h2>
              </div>
              {empPayments.length === 0 ? (
                <p className="empty-text">
                  Belum ada data penggajian. Menunggu Owner menutup periode di Rekap Gaji Mingguan.
                </p>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Periode</th>
                      <th>Total Pekerjaan</th>
                      <th className="text-right">Total Gaji</th>
                      <th>Status</th>
                      <th>Tanggal Dibayar</th>
                    </tr>
                  </thead>
                  <tbody>
                    {empPayments.map((p) => (
                      <tr key={p.id}>
                        <td>{p.period_label}</td>
                        <td>{p.total_jobs}</td>
                        <td className="text-right">{formatRupiah(p.total_wage)}</td>
                        <td>
                          <span className={renderBadgeClass(p.payment_status)}>
                            {p.payment_status}
                          </span>
                        </td>
                        <td>{formatDateTime(p.paid_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}

          {empTab === 'profil' && (
            <section className="card">
              <div className="section-header">
                <h2>Profil Saya</h2>
              </div>
              <table className="detail-table">
                <tbody>
                  <tr>
                    <td>Nama Karyawan</td>
                    <td>{currentUser.name}</td>
                  </tr>
                  <tr>
                    <td>Email Google</td>
                    <td>{currentUser.email}</td>
                  </tr>
                  <tr>
                    <td>Peran Akun (Permanen)</td>
                    <td>{currentUser.position}</td>
                  </tr>
                  <tr>
                    <td>Status Akun</td>
                    <td>{currentUser.is_active ? 'Aktif' : 'Nonaktif'}</td>
                  </tr>
                </tbody>
              </table>
            </section>
          )}

          {empTab === 'detail' && renderDetailSection()}
        </>
      )}

      {currentUser.role === 'owner' && (
        <>
          <nav className="nav-tabs">
            <button
              type="button"
              className={`nav-tab ${ownerTab === 'beranda' ? 'active' : ''}`}
              onClick={() => setOwnerTab('beranda')}
            >
              Beranda
            </button>
            <button
              type="button"
              className={`nav-tab ${ownerTab === 'verifikasi' || ownerTab === 'detail' ? 'active' : ''}`}
              onClick={() => setOwnerTab('verifikasi')}
            >
              Verifikasi Pekerjaan
            </button>
            <button
              type="button"
              className={`nav-tab ${ownerTab === 'rekap' ? 'active' : ''}`}
              onClick={() => setOwnerTab('rekap')}
            >
              Rekap Gaji Mingguan
            </button>
            <button
              type="button"
              className={`nav-tab ${ownerTab === 'pembayaran' ? 'active' : ''}`}
              onClick={() => setOwnerTab('pembayaran')}
            >
              Pembayaran Gaji
            </button>
            <button
              type="button"
              className={`nav-tab ${ownerTab === 'akun' ? 'active' : ''}`}
              onClick={() => setOwnerTab('akun')}
            >
              Akun Karyawan
              {Number(accounts.counts?.pending) > 0 && ` (${accounts.counts.pending})`}
            </button>
          </nav>

          {ownerTab === 'beranda' && (
            <>
              <section className="card">
                <div className="section-header">
                  <div>
                    <h2>Halo, {currentUser.name}</h2>
                    <p className="muted">Selamat datang di dashboard Apr Nine.</p>
                  </div>
                </div>

                <div className="period-bar">
                  <strong>Periode:</strong>
                  <input
                    type="date"
                    className="input-control"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                  <span>s.d.</span>
                  <input
                    type="date"
                    className="input-control"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                  <span className="muted">({periodLabel})</span>
                </div>

                <div className="grid-4">
                  <div className="stat-box">
                    <span className="stat-value">
                      {formatNumber(ownerDashboard?.summary?.active_employees)}
                    </span>
                    <span className="stat-label">Karyawan Aktif</span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-value">
                      {formatNumber(ownerDashboard?.summary?.total_jobs)}
                    </span>
                    <span className="stat-label">Total Pekerjaan</span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-value">
                      {formatNumber(ownerDashboard?.summary?.total_pcs)} pcs
                    </span>
                    <span className="stat-label">Total Barang</span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-value">
                      {formatNumber(ownerDashboard?.summary?.total_stitching)}
                    </span>
                    <span className="stat-label">Total Stitching</span>
                  </div>
                </div>

                <div className="grid-2">
                  <div className="stat-box">
                    <span className="stat-label">Total Nilai Pekerjaan</span>
                    <span className="stat-value">
                      {formatRupiah(ownerDashboard?.summary?.total_work_value)}
                    </span>
                  </div>
                  <div className="stat-box">
                    <span className="stat-label">Total Kewajiban Gaji</span>
                    <span className="stat-value stat-value-crimson">
                      {formatRupiah(ownerDashboard?.summary?.total_wage_obligation)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  className="shortcut-row shortcut-pending"
                  onClick={() => {
                    setVerifyStatusFilter('Menunggu');
                    setOwnerTab('verifikasi');
                  }}
                >
                  <span>Pekerjaan Menunggu Persetujuan</span>
                  <strong>{ownerDashboard?.summary?.pending_count ?? 0} &rsaquo;</strong>
                </button>
              </section>

              <section className="card">
                <div className="section-header">
                  <h2>Produktivitas Karyawan (Nilai Gaji)</h2>
                </div>
                <ProductivityChart data={ownerDashboard?.productivity || []} />
              </section>
            </>
          )}

          {ownerTab === 'verifikasi' && (
            <section className="card">
              <div className="section-header">
                <h2>Verifikasi Pekerjaan</h2>
              </div>

              <div className="filter-pills">
                <button
                  type="button"
                  className={`pill ${verifyStatusFilter === 'Menunggu' ? 'active' : ''}`}
                  onClick={() => {
                    setVerifyStatusFilter('Menunggu');
                    setSelectedVerifyIds([]);
                  }}
                >
                  Menunggu ({verifySubmissions.counts?.menunggu ?? 0})
                </button>
                <button
                  type="button"
                  className={`pill ${verifyStatusFilter === 'Disetujui' ? 'active' : ''}`}
                  onClick={() => {
                    setVerifyStatusFilter('Disetujui');
                    setSelectedVerifyIds([]);
                  }}
                >
                  Disetujui ({verifySubmissions.counts?.disetujui ?? 0})
                </button>
                <button
                  type="button"
                  className={`pill ${verifyStatusFilter === 'Ditolak' ? 'active' : ''}`}
                  onClick={() => {
                    setVerifyStatusFilter('Ditolak');
                    setSelectedVerifyIds([]);
                  }}
                >
                  Ditolak ({verifySubmissions.counts?.ditolak ?? 0})
                </button>
              </div>

              <div className="job-list">
                {verifySubmissions.items.length === 0 && (
                  <p className="empty-text">Tidak ada pekerjaan pada tab {verifyStatusFilter}.</p>
                )}
                {verifySubmissions.items.map((item) => (
                  <div key={item.id} className="job-card">
                    {verifyStatusFilter === 'Menunggu' && (
                      <input
                        type="checkbox"
                        className="checkbox-lg"
                        checked={selectedVerifyIds.includes(item.id)}
                        onChange={() => toggleVerifyId(item.id)}
                        aria-label={`Pilih ${item.item_name}`}
                      />
                    )}
                    {renderThumb(item.photo_url)}
                    <div className="job-info">
                      <div className="job-title">{item.item_name}</div>
                      <div className="job-meta">
                        <strong>{item.employee_name}</strong> — {item.customer_name}
                      </div>
                      <div className="job-meta">
                        {formatNumber(item.quantity_pcs)} pcs |{' '}
                        {formatNumber(item.stitch_per_item)} stitch
                      </div>
                      <div className="job-wage">{formatRupiah(item.employee_wage)}</div>
                    </div>
                    <div className="job-right">
                      <span className={renderBadgeClass(item.status)}>{item.status}</span>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => openDetail(item.id, 'verifikasi')}
                      >
                        Detail &rsaquo;
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {verifyStatusFilter === 'Menunggu' && verifySubmissions.items.length > 0 && (
                <div className="verify-actions">
                  <input
                    className="input-control"
                    placeholder="Catatan Admin (opsional, default: Sesuai, diterima.)"
                    value={adminNote}
                    onChange={(e) => setAdminNote(e.target.value)}
                  />
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-outline-danger"
                      disabled={selectedVerifyIds.length === 0}
                      onClick={() => handleVerifyBulk('Ditolak')}
                    >
                      Tolak ({selectedVerifyIds.length})
                    </button>
                    <button
                      type="button"
                      className="btn btn-green"
                      disabled={selectedVerifyIds.length === 0}
                      onClick={() => handleVerifyBulk('Disetujui')}
                    >
                      Setujui ({selectedVerifyIds.length})
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {ownerTab === 'rekap' && (
            <section className="card">
              <div className="section-header">
                <h2>Rekap Gaji Mingguan</h2>
                {recapData?.closed_period && (
                  <span className="badge badge-disetujui">Periode Sudah Ditutup</span>
                )}
              </div>

              <div className="period-bar">
                <strong>Periode:</strong>
                <input
                  type="date"
                  className="input-control"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
                <span>s.d.</span>
                <input
                  type="date"
                  className="input-control"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
                <span className="muted">({periodLabel})</span>
              </div>

              <table className="data-table">
                <thead>
                  <tr>
                    <th>Karyawan</th>
                    <th className="text-right">Total Pekerjaan</th>
                    <th className="text-right">Total Gaji</th>
                  </tr>
                </thead>
                <tbody>
                  {(recapData?.rows || []).map((row) => (
                    <tr key={row.user_id}>
                      <td>{row.employee_name}</td>
                      <td className="text-right">{row.total_jobs}</td>
                      <td className="text-right">{formatRupiah(row.total_wage)}</td>
                    </tr>
                  ))}
                  {(!recapData?.rows || recapData.rows.length === 0) && (
                    <tr>
                      <td colSpan="3" className="empty-text">
                        Belum ada pekerjaan berstatus Disetujui pada periode ini.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr>
                    <td>Total</td>
                    <td className="text-right">{recapData?.totals?.total_jobs ?? 0}</td>
                    <td className="text-right">{formatRupiah(recapData?.totals?.total_wage)}</td>
                  </tr>
                </tfoot>
              </table>

              <div className="verify-actions">
                {recapData?.closed_period ? (
                  <>
                    <p className="muted">
                      Periode ini sudah ditutup dan daftar gajinya sudah dibuat. Pekerjaan di
                      tanggal ini tidak bisa ditambah atau diubah lagi.
                    </p>
                    <button
                      type="button"
                      className="btn btn-outline btn-full"
                      onClick={() => {
                        setPaymentTabStatus('Belum Dibayar');
                        setOwnerTab('pembayaran');
                      }}
                    >
                      Lihat Pembayaran Gaji
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-navy btn-full"
                    disabled={!recapData?.rows?.length || closingPeriod}
                    onClick={handleClosePeriod}
                  >
                    {closingPeriod ? 'Menutup periode...' : 'Tutup Periode & Buat Penggajian'}
                  </button>
                )}
              </div>
            </section>
          )}

          {ownerTab === 'pembayaran' && (
            <section className="card">
              <div className="section-header">
                <h2>Pembayaran Gaji</h2>
              </div>

              <div className="filter-pills">
                <button
                  type="button"
                  className={`pill ${paymentTabStatus === 'Belum Dibayar' ? 'active' : ''}`}
                  onClick={() => setPaymentTabStatus('Belum Dibayar')}
                >
                  Belum Dibayar
                </button>
                <button
                  type="button"
                  className={`pill ${paymentTabStatus === 'Sudah Dibayar' ? 'active' : ''}`}
                  onClick={() => setPaymentTabStatus('Sudah Dibayar')}
                >
                  Sudah Dibayar
                </button>
              </div>

              <div className="job-list">
                {paymentsList.length === 0 && (
                  <p className="empty-text">
                    {paymentTabStatus === 'Belum Dibayar'
                      ? 'Belum ada tagihan gaji. Klik "Tutup Periode & Buat Penggajian" di menu Rekap Gaji Mingguan terlebih dahulu.'
                      : 'Belum ada pembayaran gaji yang tercatat.'}
                  </p>
                )}

                {paymentsList.map((p) => (
                  <div key={p.id} className="job-card">
                    {paymentTabStatus === 'Belum Dibayar' && (
                      <input
                        type="checkbox"
                        className="checkbox-lg"
                        checked={selectedPaymentIds.includes(p.id)}
                        onChange={() => togglePaymentId(p.id)}
                        aria-label={`Pilih pembayaran ${p.employee_name}`}
                      />
                    )}
                    <div className="job-info">
                      <div className="job-title">{p.employee_name}</div>
                      <div className="job-meta">
                        Periode {p.period_label} ({p.total_jobs} pekerjaan)
                      </div>
                      {p.paid_at && (
                        <div className="job-meta">Dibayar: {formatDateTime(p.paid_at)}</div>
                      )}
                    </div>
                    <div className="job-right">
                      <div className="job-wage">{formatRupiah(p.total_wage)}</div>
                      <span className={renderBadgeClass(p.payment_status)}>{p.payment_status}</span>
                    </div>
                  </div>
                ))}
              </div>

              {paymentTabStatus === 'Belum Dibayar' && paymentsList.length > 0 && (
                <div className="payment-footer">
                  <div>
                    <span className="stat-label">Total Pembayaran</span>
                    <span className="stat-value">{formatRupiah(selectedPaymentTotal)}</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-crimson"
                    disabled={selectedPaymentIds.length === 0}
                    onClick={handleRecordPayment}
                  >
                    Catat Pembayaran ({selectedPaymentIds.length})
                  </button>
                </div>
              )}
            </section>
          )}

          {ownerTab === 'akun' && (
            <section className="card">
              <div className="section-header">
                <div>
                  <h2>Akun Karyawan</h2>
                  <p className="muted">
                    Cek nama dan email Google sebelum menyetujui. Akun yang ditolak tidak bisa
                    login atau mendaftar ulang dengan email yang sama.
                  </p>
                </div>
              </div>

              <div className="filter-pills">
                {[
                  ['pending', 'Menunggu'],
                  ['approved', 'Disetujui'],
                  ['rejected', 'Ditolak'],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={`pill ${accountStatusFilter === value ? 'active' : ''}`}
                    onClick={() => setAccountStatusFilter(value)}
                  >
                    {label} ({Number(accounts.counts?.[value] || 0)})
                  </button>
                ))}
              </div>

              <div className="job-list">
                {accounts.items.length === 0 && (
                  <p className="empty-text">
                    {accountStatusFilter === 'pending'
                      ? 'Tidak ada pendaftaran yang menunggu persetujuan.'
                      : 'Belum ada akun di daftar ini.'}
                  </p>
                )}

                {accounts.items.map((a) => (
                  <div key={a.id} className="job-card">
                    <div className="job-info">
                      <div className="job-title">{a.name}</div>
                      <div className="job-meta">{a.email}</div>
                      <div className="job-meta">Daftar: {formatDateTime(a.created_at)}</div>
                    </div>
                    <div className="job-right btn-row">
                      {a.approval_status !== 'approved' && (
                        <button
                          type="button"
                          className="btn btn-green"
                          onClick={() => handleAccountStatus(a, 'approved')}
                        >
                          Setujui
                        </button>
                      )}
                      {a.approval_status !== 'rejected' && (
                        <button
                          type="button"
                          className="btn btn-outline-danger"
                          onClick={() => handleAccountStatus(a, 'rejected')}
                        >
                          {a.approval_status === 'approved' ? 'Cabut Akses' : 'Tolak'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {ownerTab === 'detail' && renderDetailSection()}
        </>
      )}
    </div>
  );
}