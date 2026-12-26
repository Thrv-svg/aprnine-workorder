import { formatRupiah } from './format';

// Total yang dibayar per periode: gaji pekerjaan + uang makan + bonus kehadiran.
export const payTotal = (p) =>
  p.total_pay ?? Number(p.total_wage || 0) + Number(p.meal_amount || 0) + Number(p.bonus_amount || 0);

// "6 hari", atau "6 hari + 1 susulan minggu lalu". Susulan = pekerjaan minggu lalu yang baru diverifikasi
// setelah periodenya ditutup, jadi uang makannya baru dibayar di periode ini.
export function mealDaysText(p) {
  const late = Number(p.late_days || 0);
  return `${p.meal_days - late} hari${late ? ` + ${late} susulan minggu lalu` : ''}`;
}

// "Gaji Rp.. + makan Rp.. (6 hari) + bonus Rp.." (bagian yang 0 tidak ditampilkan).
export function payBreakdown(p) {
  const parts = [`Gaji ${formatRupiah(p.total_wage)}`];
  if (Number(p.meal_amount) > 0) parts.push(`makan ${formatRupiah(p.meal_amount)} (${mealDaysText(p)})`);
  if (Number(p.bonus_amount) > 0) parts.push(`bonus hadir ${formatRupiah(p.bonus_amount)}`);
  return parts.join(' + ');
}
