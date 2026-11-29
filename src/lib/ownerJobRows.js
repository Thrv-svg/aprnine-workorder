// Baris detail pekerjaan untuk tampilan owner: [label, nilai, className?].
import { formatDateTime, formatNumber, formatRupiah } from './format';
import { hasResult } from './jobs';

const arrow = (from, to) => (from === to ? formatNumber(to) : `${formatNumber(from)} → ${formatNumber(to)}`);

// Baris detail untuk pengajuan (belum ada hasil).
export function requestRows(job) {
  return [
    ['Karyawan', job.employee_name],
    ['Konsumen', job.customer_name],
    ['Barang', job.item_name],
    ['Target stitching', `${formatNumber(job.target_stitch)} / barang`],
    ['Target jumlah', `${formatNumber(job.target_qty)} pcs`],
    ['Perkiraan nilai', formatRupiah(job.total_work_value)],
    ['Catatan karyawan', job.request_note || '-'],
    ['Diajukan', formatDateTime(job.submitted_at)],
  ];
}

// Baris detail hasil: angka diajukan -> hasil, ditandai kalau berbeda.
export function resultRows(job) {
  const qtyDiff = job.actual_qty !== job.target_qty;
  const stitchDiff = job.actual_stitch !== job.target_stitch;
  return [
    ['Karyawan', job.employee_name],
    ['Barang', `${job.item_name} · ${job.customer_name}`],
    ['Jumlah (diajukan → hasil)', `${arrow(job.target_qty, job.actual_qty)} pcs`, qtyDiff && 'detail-row-warn'],
    ['Stitching (diajukan → hasil)', arrow(job.target_stitch, job.actual_stitch), stitchDiff && 'detail-row-warn'],
    ['Total nilai', formatRupiah(job.total_work_value)],
    ['Catatan karyawan', job.result_note || '-'],
    ['Hasil dikirim', formatDateTime(job.result_at)],
  ];
}

// Semua info untuk pekerjaan yang sudah diproses (riwayat/spreadsheet).
export function historyRows(job) {
  const rows = hasResult(job) ? resultRows(job) : requestRows(job);
  return [
    ...rows,
    job.approved_at && ['Disetujui', formatDateTime(job.approved_at)],
    job.verified_at && ['Diverifikasi', formatDateTime(job.verified_at)],
    job.owner_note && ['Catatan owner', job.owner_note],
    job.status === 'ditolak' && ['Alasan penolakan', job.reject_reason],
    job.status === 'dikerjakan' && job.revision_note && ['Revisi diminta', job.revision_note],
  ];
}
