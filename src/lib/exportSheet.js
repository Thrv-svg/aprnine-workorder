// Ekspor data pekerjaan ke Excel (.xlsx) atau CSV. Dibuat di browser, tanpa server.
import { formatDate } from './format';
import { jobQty, jobStitch, statusLabel } from './jobs';
import { weekOf } from './week';

export const EXPORT_LIMIT = 5000;

// Path API daftar pekerjaan untuk satu minggu (tanggal Senin) atau 'all' = semua periode.
export function jobsPath(period) {
  const base = `/owner/jobs?sort=date&limit=${EXPORT_LIMIT}`;
  if (period === 'all') return base;
  const { start, end } = weekOf(period);
  return `${base}&start=${start}&end=${end}`;
}

export const EXPORT_COLUMNS = [
  { header: 'No', width: 5, value: (_job, i) => i + 1, number: true },
  { header: 'Tanggal', width: 13, value: (job) => formatDate(job.job_date) },
  { header: 'Karyawan', width: 18, value: (job) => job.employee_name },
  { header: 'Konsumen', width: 22, value: (job) => job.customer_name },
  { header: 'Barang', width: 24, value: (job) => job.item_name },
  { header: 'Stitching', width: 11, value: (job) => jobStitch(job), number: true },
  { header: 'Pcs', width: 8, value: (job) => jobQty(job), number: true },
  { header: 'Total nilai', width: 14, value: (job) => Number(job.total_work_value), number: true },
  { header: 'Gaji 25%', width: 13, value: (job) => Number(job.employee_wage), number: true },
  { header: 'Status', width: 20, value: (job) => statusLabel(job.status) },
];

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

const csvCell = (value) => {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function downloadCsv(jobs, fileName) {
  const lines = [
    EXPORT_COLUMNS.map((c) => c.header),
    ...jobs.map((job, i) => EXPORT_COLUMNS.map((c) => c.value(job, i))),
  ].map((row) => row.map(csvCell).join(','));
  // BOM supaya huruf non-ASCII terbaca benar di Excel.
  saveBlob(new Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' }), fileName);
}

export async function downloadXlsx(jobs, fileName) {
  const { default: writeExcelFile } = await import('write-excel-file/browser');
  const header = EXPORT_COLUMNS.map((c) => ({
    value: c.header,
    fontWeight: 'bold',
    backgroundColor: '#E8EEF8',
    align: c.number ? 'right' : 'left',
  }));
  const rows = jobs.map((job, i) =>
    EXPORT_COLUMNS.map((c) => {
      const value = c.value(job, i);
      return c.number ? { value: Number(value) || 0, type: Number, format: '#,##0' } : { value: String(value ?? '') };
    })
  );
  const sum = (key) => jobs.reduce((total, job) => total + Number(key(job) || 0), 0);
  const totalRow = EXPORT_COLUMNS.map((c, i) => {
    const style = { fontWeight: 'bold', backgroundColor: '#E2F4E8' };
    if (i === 4) return { ...style, value: `Total (${jobs.length} baris)` };
    if (c.header === 'Pcs') return { ...style, value: sum(jobQty), type: Number, format: '#,##0' };
    if (c.header === 'Total nilai') return { ...style, value: sum((j) => j.total_work_value), type: Number, format: '#,##0' };
    if (c.header === 'Gaji 25%') return { ...style, value: sum((j) => j.employee_wage), type: Number, format: '#,##0' };
    return { ...style, value: '' };
  });

  const blob = await writeExcelFile([header, ...rows, totalRow], {
    sheet: 'Pekerjaan',
    columns: EXPORT_COLUMNS.map((c) => ({ width: c.width })),
    stickyRowsCount: 1,
  }).toBlob();
  saveBlob(blob, fileName);
}
