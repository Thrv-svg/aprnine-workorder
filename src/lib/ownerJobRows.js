// Baris detail pekerjaan untuk tampilan owner: [label, nilai, className?].
import { formatDateTime, formatNumber, formatRupiah } from './format';
import { jobQty, jobStitch } from './jobs';

// Harga per barang = total nilai / jumlah pcs (= stitching x 15%).
function unitPrice(job) {
  const qty = jobQty(job);
  return qty > 0 ? Number(job.total_work_value) / qty : 0;
}

// Detail pekerjaan yang sedang menunggu verifikasi.
export function jobRows(job) {
  return [
    ['Karyawan', job.employee_name],
    ['Konsumen', job.customer_name],
    ['Barang', job.item_name],
    ['Stitching', `${formatNumber(jobStitch(job))} / barang`],
    ['Harga per barang', formatRupiah(unitPrice(job))],
    ['Jumlah', `${formatNumber(jobQty(job))} pcs`],
    ['Total nilai', formatRupiah(job.total_work_value)],
    ['Catatan karyawan', job.result_note || '-'],
    ['Dikirim', formatDateTime(job.result_at || job.submitted_at)],
  ];
}

// Semua info untuk pekerjaan yang sudah diproses (riwayat/spreadsheet).
export function historyRows(job) {
  return [
    ...jobRows(job),
    job.verified_at && ['Diverifikasi', formatDateTime(job.verified_at)],
    job.owner_note && job.status === 'selesai' && ['Catatan owner', job.owner_note],
    job.revision_note && ['Revisi diminta', job.revision_note],
  ];
}
