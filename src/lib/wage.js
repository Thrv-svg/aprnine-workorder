// Rumus gaji (sama persis dengan backend/src/lib/wage.js):
// harga per barang = stitching x 15%, total = harga x pcs, gaji = 25% dari total.
export function calcWage(stitchPerItem, quantity) {
  const stitch = Number(stitchPerItem) || 0;
  const qty = Number(quantity) || 0;
  const pricePerItem = (stitch * 15) / 100;
  const totalWorkValue = pricePerItem * qty;
  return { pricePerItem, totalWorkValue, wage: totalWorkValue / 4 };
}
