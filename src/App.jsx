import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './styles.css';
import FeedbackProvider from './components/FeedbackProvider';
import { Spinner } from './components/ui';
import LoginPage from './pages/LoginPage';
import EmployeeApp from './pages/employee/EmployeeApp';
import OwnerApp from './pages/owner/OwnerApp';
import { api, onSessionLost, tokenStore } from './lib/api';
import { RefreshContext } from './lib/useApi';
import { navigate } from './lib/router';

const REFRESH_ON_FOCUS_MS = 15_000;

export default function App() {
  const [refreshKey, setRefreshKey] = useState(0);
  const lastRefresh = useRef(0);

  const refreshAll = useCallback(() => {
    lastRefresh.current = Date.now();
    setRefreshKey((k) => k + 1);
  }, []);

  // Data bisa diubah dari HP/komputer lain: muat ulang saat aplikasi dibuka kembali.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRefresh.current > REFRESH_ON_FOCUS_MS) {
        refreshAll();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refreshAll]);

  const refreshValue = useMemo(() => ({ refreshKey, refreshAll }), [refreshKey, refreshAll]);

  return (
    <RefreshContext.Provider value={refreshValue}>
      <FeedbackProvider>
        <Root />
      </FeedbackProvider>
    </RefreshContext.Provider>
  );
}

function Root() {
  const [status, setStatus] = useState('loading'); // loading | ready | offline
  const [user, setUser] = useState(null);
  const [notice, setNotice] = useState(null);

  const checkSession = useCallback(() => {
    api
      .get('/auth/me')
      .then((data) => setUser(data.user))
      .catch((err) => {
        if (err.status === 0) {
          setStatus('offline');
          return;
        }
        tokenStore.set('');
        setUser(null);
      })
      .finally(() => setStatus((s) => (s === 'offline' ? s : 'ready')));
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  useEffect(() => {
    onSessionLost(() => {
      tokenStore.set('');
      setUser(null);
      setNotice({ tone: 'error', text: 'Sesi berakhir atau akses akun dicabut. Silakan login lagi.' });
    });
  }, []);

  const handleLoggedIn = (loggedInUser) => {
    setNotice(null);
    setUser(loggedInUser);
    navigate(loggedInUser.role === 'owner' ? '/dashboard' : '/beranda', { replace: true });
  };

  const handleLogout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // tetap keluar walau server tidak bisa dihubungi
    }
    tokenStore.set('');
    window.google?.accounts?.id?.disableAutoSelect();
    setUser(null);
    navigate('/', { replace: true });
  };

  if (status !== 'ready') {
    return (
      <div className="splash">
        <div className="brand brand-dark">
          <span className="brand-logo">A</span>
          <span className="brand-text">
            <strong>APR NINE</strong>
            <small>WORK SYSTEM</small>
          </span>
        </div>
        {status === 'loading' ? (
          <Spinner label="Memeriksa sesi login..." />
        ) : (
          <>
            <p className="muted">Tidak bisa terhubung ke server. Cek koneksi internet.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setStatus('loading');
                checkSession();
              }}
            >
              Coba lagi
            </button>
          </>
        )}
      </div>
    );
  }

  if (!user) return <LoginPage onLoggedIn={handleLoggedIn} notice={notice} />;
  if (user.role === 'owner') return <OwnerApp user={user} onLogout={handleLogout} />;
  return <EmployeeApp user={user} onLogout={handleLogout} />;
}
