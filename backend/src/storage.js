import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
import { CLOUDINARY, HAS_CLOUDINARY, IS_PROD, UPLOAD_DIR } from './config.js';
import { badRequest } from './lib/http.js';

export { HAS_CLOUDINARY, UPLOAD_DIR };

if (HAS_CLOUDINARY) {
  cloudinary.config(CLOUDINARY);
} else {
  if (IS_PROD) {
    console.warn('PERINGATAN: Cloudinary belum diset. Foto disimpan di disk server dan bisa hilang.');
  }
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

export const MAX_PHOTO_MB = 5;

export const uploadPhoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_MB * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype?.startsWith('image/')) cb(null, true);
    else cb(badRequest('File foto harus berupa gambar'));
  },
}).single('photo');

// Simpan foto ke Cloudinary (online) atau folder uploads (lokal). Return URL foto.
export async function savePhoto(file) {
  if (HAS_CLOUDINARY) {
    const dataUri = `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
    const result = await cloudinary.uploader.upload(dataUri, {
      folder: 'aprnine-workorder',
      resource_type: 'image',
    });
    return result.secure_url;
  }
  const ext = path.extname(file.originalname || '').toLowerCase();
  const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
  const filename = `work-${Date.now()}-${Math.round(Math.random() * 1e6)}${safeExt}`;
  await fs.promises.writeFile(path.join(UPLOAD_DIR, filename), file.buffer);
  return `/uploads/${filename}`;
}
