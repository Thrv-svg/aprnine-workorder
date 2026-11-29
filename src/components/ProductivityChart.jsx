import { formatNumber, formatRupiah } from '../lib/format';

// Grafik batang gaji per karyawan (HTML/CSS, otomatis menyesuaikan lebar layar).
export default function ProductivityChart({ data = [] }) {
  if (!data.length) {
    return <p className="muted">Belum ada karyawan aktif.</p>;
  }
  const max = Math.max(...data.map((d) => Number(d.total_wage) || 0), 1);

  return (
    <div className="bar-chart" role="img" aria-label="Grafik produktivitas karyawan">
      {data.map((item) => {
        const value = Number(item.total_wage) || 0;
        return (
          <div key={item.id} className="bar-col" title={`${item.name}: ${formatRupiah(value)} (${item.jobs} pekerjaan)`}>
            <span className="bar-value">{formatNumber(value)}</span>
            <div className="bar-track">
              <div className="bar" style={{ height: `${Math.max((value / max) * 100, value ? 3 : 0)}%` }} />
            </div>
            <span className="bar-name">{item.name.split(' ')[0]}</span>
          </div>
        );
      })}
    </div>
  );
}
