import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api';

// refreshKey naik setiap ada perubahan data atau aplikasi dibuka lagi -> semua data dimuat ulang.
export const RefreshContext = createContext({ refreshKey: 0, refreshAll: () => {} });
export const useRefresh = () => useContext(RefreshContext);

// Ambil data GET. Saat dimuat ulang (path sama) atau gagal, data lama tetap ditampilkan;
// saat path berganti, data path lama tidak ikut tampil.
export function useApi(path, { enabled = true } = {}) {
  const { refreshKey } = useRefresh();
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState({ key: null, path: null, data: null, error: null });
  const active = Boolean(enabled && path);
  const requestKey = active ? `${path}#${refreshKey}#${version}` : null;

  useEffect(() => {
    if (!requestKey) return undefined;
    const controller = new AbortController();
    api
      .get(path, { signal: controller.signal })
      .then((data) => setResult({ key: requestKey, path, data, error: null }))
      .catch((error) => {
        if (error.name === 'AbortError') return;
        setResult((prev) => ({ key: requestKey, path, data: prev.path === path ? prev.data : null, error }));
      });
    return () => controller.abort();
  }, [path, requestKey]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return {
    data: result.path === path ? result.data : null,
    error: result.path === path ? result.error : null,
    loading: active && result.key !== requestKey,
    reload,
  };
}
