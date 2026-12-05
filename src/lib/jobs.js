// Status pekerjaan (alur 1 tahap) dan helper tampilannya.
// Karyawan kirim pekerjaan + foto -> menunggu verifikasi -> owner verifikasi (selesai) atau minta revisi.
export const STATUS = {
  menunggu_verifikasi: { label: 'Menunggu verifikasi', short: 'Menunggu', tone: 'purple' },
  dikerjakan: { label: 'Perlu revisi', tone: 'red' },
  selesai: { label: 'Selesai', tone: 'green' },
  // Status lama (alur 2 tahap), hanya untuk menampilkan data lama.
  diajukan: { label: 'Diajukan', tone: 'amber' },
  ditolak: { label: 'Ditolak', tone: 'red' },
};

export const STATUS_ORDER = ['menunggu_verifikasi', 'dikerjakan', 'selesai'];

export const statusLabel = (status) => STATUS[status]?.label || status;

// Masih bisa diubah/dibatalkan karyawan: belum dicek owner atau diminta revisi.
export const isEditable = (job) => ['menunggu_verifikasi', 'dikerjakan'].includes(job.status);
export const needsRevision = (job) => job.status === 'dikerjakan';

export const jobQty = (job) => job.actual_qty ?? job.target_qty;
export const jobStitch = (job) => job.actual_stitch ?? job.target_stitch;

// Langkah stepper: 1 Dikirim, 2 Dicek owner, 3 Selesai. Nilai = langkah yang sedang berjalan.
export function jobStep(job) {
  return job.status === 'selesai' ? 4 : 2;
}
