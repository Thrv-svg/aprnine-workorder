import { badRequest } from './http.js';

export const MAX_STITCH = 1_000_000;
export const MAX_QTY = 100_000;

export function requireInt(value, { label, min = 1, max }) {
  const raw = typeof value === 'string' ? value.trim() : value;
  const num = raw === '' || raw === null || raw === undefined ? NaN : Number(raw);
  if (!Number.isInteger(num) || num < min || num > max) {
    throw badRequest(`${label} harus angka bulat ${min.toLocaleString('id-ID')} - ${max.toLocaleString('id-ID')}`);
  }
  return num;
}

// Teks dirapikan (spasi ganda dibuang). Kosong -> null kalau tidak wajib.
export function cleanText(value, { label, max, min = 1, required = false }) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (!text) {
    if (required) throw badRequest(`${label} wajib diisi`);
    return null;
  }
  if (text.length < min) throw badRequest(`${label} minimal ${min} karakter`);
  if (text.length > max) throw badRequest(`${label} maksimal ${max} karakter`);
  return text;
}

// Daftar id angka positif yang unik (maks 500).
export function requireIdList(ids, label = 'data') {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 500) {
    throw badRequest(`Pilih minimal 1 ${label}`);
  }
  const parsed = ids.map(Number);
  if (!parsed.every((id) => Number.isInteger(id) && id > 0)) {
    throw badRequest(`Daftar ${label} tidak valid`);
  }
  return [...new Set(parsed)];
}

export function requireId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw badRequest('ID tidak valid');
  return id;
}
