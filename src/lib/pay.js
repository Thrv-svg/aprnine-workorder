import { formatRupiah } from './format';

// Total yang dibayar per periode: gaji pekerjaan + uang makan + bonus kehadiran.
export const payTotal = (p) =>
  p.total_pay ?? Number(p.total_wage || 0) + Number(p.meal_amount || 0) + Number(p.bonus_amount || 0);

// "Gaji Rp.. + makan 6 hari Rp.. + bonus Rp.." (bagian yang 0 tidak ditampilkan).
export function payBreakdown(p) {
  const parts = [`Gaji ${formatRupiah(p.total_wage)}`];
  if (Number(p.meal_amount) > 0) parts.push(`makan ${p.meal_days} hari ${formatRupiah(p.meal_amount)}`);
  if (Number(p.bonus_amount) > 0) parts.push(`bonus hadir ${formatRupiah(p.bonus_amount)}`);
  return parts.join(' + ');
}
