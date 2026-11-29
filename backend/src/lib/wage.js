// Rumus gaji APR NINE (sama persis dengan src/lib/wage.js di frontend):
//   harga per barang = stitching x 15% (rupiah)
//   total nilai      = harga per barang x jumlah pcs
//   gaji karyawan    = 25% dari total nilai
const round2 = (n) => Math.round(n * 100) / 100;

export function calcWage(stitchPerItem, quantity) {
  const pricePerItem = (stitchPerItem * 15) / 100;
  const totalWorkValue = pricePerItem * quantity;
  return {
    price_per_item: round2(pricePerItem),
    total_work_value: round2(totalWorkValue),
    employee_wage: round2(totalWorkValue / 4),
  };
}
