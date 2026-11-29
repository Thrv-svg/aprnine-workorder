// Status pekerjaan alur 2 tahap dan helper tampilannya.
export const STATUS = {
  diajukan: { label: 'Diajukan', tone: 'amber' },
  dikerjakan: { label: 'Dikerjakan', tone: 'blue' },
  menunggu_verifikasi: { label: 'Menunggu verifikasi', short: 'Verifikasi', tone: 'purple' },
  selesai: { label: 'Selesai', tone: 'green' },
  ditolak: { label: 'Ditolak', tone: 'red' },
};

export const STATUS_ORDER = ['diajukan', 'dikerjakan', 'menunggu_verifikasi', 'selesai', 'ditolak'];

export const statusLabel = (status) => STATUS[status]?.label || status;

// Angka hasil kalau sudah ada, kalau belum angka target.
export const jobQty = (job) => job.actual_qty ?? job.target_qty;
export const jobStitch = (job) => job.actual_stitch ?? job.target_stitch;
export const hasResult = (job) => job.actual_qty !== null && job.actual_qty !== undefined;

// Langkah stepper: 1 Diajukan, 2 Disetujui, 3 Hasil dikirim, 4 Selesai.
export function jobStep(job) {
  switch (job.status) {
    case 'diajukan':
    case 'ditolak':
      return 2;
    case 'dikerjakan':
      return 3;
    case 'menunggu_verifikasi':
      return 4;
    default:
      return 5;
  }
}
