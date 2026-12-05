// Unduh foto hasil pekerjaan ke perangkat: satu per satu, atau semuanya dalam satu file ZIP
// (untuk arsip ke hardisk sebelum database dibersihkan).
import { photoUrl } from './api';

const safe = (text) =>
  String(text || '')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 40) || 'foto';

export function photoFileName(job) {
  const url = job.photo_url || '';
  const ext = (url.match(/\.(jpe?g|png|webp|gif)(?:\?|$)/i)?.[1] || 'jpg').toLowerCase();
  return `${job.job_date || 'tanpa-tanggal'}_${safe(job.employee_name)}_${safe(job.item_name)}_${job.id}.${ext}`;
}

async function fetchPhoto(job) {
  const url = photoUrl(job.photo_url);
  // Foto lokal (/uploads) butuh cookie login; foto Cloudinary publik.
  const sameServer = !/^https?:\/\//i.test(job.photo_url);
  const res = await fetch(url, { credentials: sameServer ? 'include' : 'omit' });
  if (!res.ok) throw new Error(`Foto ${job.item_name} gagal diunduh (kode ${res.status})`);
  return res.blob();
}

function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadPhoto(job) {
  saveBlob(await fetchPhoto(job), photoFileName(job));
}

// onProgress(selesai, total). Foto yang gagal dilewati dan dilaporkan di akhir.
export async function downloadPhotosZip(jobs, zipName, onProgress) {
  const { zipSync } = await import('fflate');
  const withPhoto = jobs.filter((job) => job.photo_url);
  const files = {};
  const failed = [];
  for (let i = 0; i < withPhoto.length; i += 1) {
    const job = withPhoto[i];
    try {
      const blob = await fetchPhoto(job);
      // JPEG sudah terkompres: simpan tanpa kompres ulang (level 0) supaya cepat.
      files[photoFileName(job)] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
    } catch {
      failed.push(job);
    }
    onProgress?.(i + 1, withPhoto.length);
  }
  const saved = Object.keys(files).length;
  if (!saved) throw new Error('Tidak ada foto yang bisa diunduh.');
  saveBlob(new Blob([zipSync(files)], { type: 'application/zip' }), zipName);
  return { saved, failed: failed.length };
}
