// Klien API: token login, pesan error yang ramah, dan penanganan sesi habis.
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const SERVER_BASE = API_BASE.replace(/\/api$/, '');
const TOKEN_KEY = 'aprnine_auth_token';

export const tokenStore = {
  get() {
    try {
      return localStorage.getItem(TOKEN_KEY) || '';
    } catch {
      return '';
    }
  },
  set(token) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      // mode privat: sesi tetap jalan lewat cookie
    }
  },
};

export class ApiError extends Error {
  constructor(message, status, data = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

let handleSessionLost = null;
export function onSessionLost(handler) {
  handleSessionLost = handler;
}

// Respons error dari hosting tidak selalu JSON (mis. "Request Entity Too Large").
async function parseBody(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    if (res.status === 413) return { error: 'Ukuran foto terlalu besar. Coba foto lain.' };
    return { error: `Server sedang bermasalah (kode ${res.status}). Coba lagi sebentar.` };
  }
}

async function request(path, { method = 'GET', json, form, signal } = {}) {
  const headers = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;

  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) {
    body = form;
  }

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, { method, headers, body, signal, credentials: 'include' });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError('Tidak bisa terhubung ke server. Cek koneksi internet lalu coba lagi.', 0);
  }

  const data = await parseBody(res);
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/') && handleSessionLost) handleSessionLost();
    throw new ApiError(data.error || `Permintaan gagal (kode ${res.status})`, res.status, data);
  }
  return data;
}

export const api = {
  get: (path, options) => request(path, options),
  post: (path, json = {}) => request(path, { method: 'POST', json }),
  put: (path, json = {}) => request(path, { method: 'PUT', json }),
  del: (path) => request(path, { method: 'DELETE' }),
  postForm: (path, form) => request(path, { method: 'POST', form }),
  putForm: (path, form) => request(path, { method: 'PUT', form }),
};

export function photoUrl(url) {
  if (!url) return '';
  return /^https?:\/\//i.test(url) ? url : `${SERVER_BASE}${url}`;
}
