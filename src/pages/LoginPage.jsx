import { useCallback, useState } from 'react';
import GoogleLoginButton from '../components/GoogleLoginButton';
import { Notice } from '../components/ui';
import { api, tokenStore } from '../lib/api';
import { useToast } from '../lib/feedback';

export default function LoginPage({ onLoggedIn, notice }) {
  const toast = useToast();
  const [message, setMessage] = useState(notice);
  // Akun Google baru: credential disimpan sementara sampai nama karyawan diisi.
  const [registration, setRegistration] = useState(null);
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleCredential = useCallback(
    async (credential) => {
      setMessage(null);
      try {
        const data = await api.post('/auth/google', { credential });
        if (data.needs_registration) {
          setRegistration({ credential, email: data.email });
          setName('');
          return;
        }
        tokenStore.set(data.token);
        onLoggedIn(data.user);
      } catch (err) {
        if (err.data?.account_status) {
          setMessage({ tone: err.data.account_status === 'pending' ? 'info' : 'error', text: err.message });
        } else {
          toast.error(err.message);
        }
      }
    },
    [onLoggedIn, toast]
  );

  const handleGoogleError = useCallback((msg) => toast.error(msg), [toast]);

  const handleRegister = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const data = await api.post('/auth/register', { credential: registration.credential, name });
      setRegistration(null);
      setMessage({ tone: 'info', text: data.message });
    } catch (err) {
      if (err.status === 401) setRegistration(null); // token Google kedaluwarsa: ulangi login
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <section className="login-hero">
        <div className="brand">
          <span className="brand-logo">A</span>
          <span className="brand-text">
            <strong>APR NINE</strong>
            <small>WORK SYSTEM</small>
          </span>
        </div>
        <div className="login-hero-text">
          <h2>Catat pekerjaan bordir, pantau gaji mingguan.</h2>
          <ol>
            <li>Ajukan pekerjaan ke owner</li>
            <li>Kerjakan setelah disetujui</li>
            <li>Kirim hasil + foto</li>
            <li>Gaji masuk rekap setelah diverifikasi</li>
          </ol>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="brand brand-dark login-card-brand">
            <span className="brand-logo">A</span>
            <span className="brand-text">
              <strong>APR NINE</strong>
              <small>WORK SYSTEM</small>
            </span>
          </div>
          <h1>{registration ? 'Daftar sebagai karyawan' : 'Masuk'}</h1>
          <p className="muted">
            {registration
              ? 'Akun Google ini belum terdaftar. Isi nama lengkap Anda.'
              : 'Gunakan akun Google untuk masuk ke sistem kerja APR NINE.'}
          </p>

          {message?.text && <Notice tone={message.tone}>{message.text}</Notice>}

          {registration ? (
            <form className="stack" onSubmit={handleRegister}>
              <p className="field-hint">
                Akun: <strong>{registration.email}</strong>. Nama tidak bisa diubah sendiri dan akan dicek
                Owner sebelum akun aktif.
              </p>
              <div className="field">
                <label htmlFor="registerName">Nama lengkap karyawan *</label>
                <input
                  id="registerName"
                  className="input"
                  placeholder="Contoh: Budi Santoso"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  minLength={3}
                  maxLength={100}
                  autoComplete="name"
                  autoFocus
                  required
                />
              </div>
              <button type="submit" className="btn btn-primary btn-block" disabled={submitting || name.trim().length < 3}>
                {submitting ? 'Mengirim...' : 'Daftar'}
              </button>
              <button type="button" className="btn btn-outline btn-block" onClick={() => setRegistration(null)}>
                Batal
              </button>
            </form>
          ) : (
            <GoogleLoginButton onCredential={handleCredential} onError={handleGoogleError} />
          )}

          <p className="login-policy">1 akun Google = 1 karyawan. Akun baru bisa dipakai setelah disetujui Owner.</p>
        </div>
      </section>
    </div>
  );
}
