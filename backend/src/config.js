import path from 'path';

// Semua pengaturan dari environment variables dikumpulkan di satu tempat.
const splitList = (value) =>
  String(value || '')
    .split(',')
    .map((item) => item.trim().replace(/\/$/, ''))
    .filter(Boolean);

export const IS_PROD = process.env.NODE_ENV === 'production';
export const IS_VERCEL = Boolean(process.env.VERCEL);

export const ALLOWED_ORIGINS = splitList(
  process.env.FRONTEND_ORIGINS || process.env.FRONTEND_ORIGIN || 'http://localhost:5174'
);

export const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID || '').trim();
// Email Google admin/owner. Boleh lebih dari satu, pisahkan dengan koma.
export const OWNER_EMAILS = splitList(process.env.OWNER_EMAIL)
  .map((email) => email.toLowerCase())
  .filter((email) => !email.includes('example.com') && !email.includes('ganti.dengan'));
export const isOwnerEmail = (email) => OWNER_EMAILS.includes(String(email || '').trim().toLowerCase());
export const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET belum diset di environment variables');
}

export const DB_CONFIG = {
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
};

export const CLOUDINARY = {
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
};
export const HAS_CLOUDINARY = Boolean(
  CLOUDINARY.cloud_name && CLOUDINARY.api_key && CLOUDINARY.api_secret
);

export const UPLOAD_DIR =
  process.env.UPLOAD_DIR || (IS_VERCEL ? '/tmp/uploads' : path.resolve('uploads'));
