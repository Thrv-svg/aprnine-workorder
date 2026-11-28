import { formatRupiah } from '../utils/format';

export default function ProductivityChart({ data = [] }) {
  if (!data.length) {
    return <p className="empty-text">Belum ada data produktivitas pada periode ini.</p>;
  }

  const maxRaw = Math.max(...data.map((d) => Number(d.total_wage || 0)), 100000);
  const maxVal = Math.ceil(maxRaw / 25000) * 25000;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(maxVal * ratio));

  const svgWidth = 520;
  const svgHeight = 230;
  const padLeft = 56;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 36;
  const chartW = svgWidth - padLeft - padRight;
  const chartH = svgHeight - padTop - padBottom;
  const slotW = chartW / data.length;
  const barW = Math.min(44, slotW * 0.55);

  return (
    <div className="chart-wrap">
      <svg
        className="chart-svg"
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        role="img"
        aria-label="Grafik Produktivitas Karyawan"
      >
        {ticks.map((tick) => {
          const y = padTop + chartH - (tick / maxVal) * chartH;
          const label = tick === 0 ? '0' : `${Math.round(tick / 1000)}K`;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={svgWidth - padRight}
                y2={y}
                className="chart-grid-line"
              />
              <text x={padLeft - 10} y={y + 4} textAnchor="end" className="chart-axis-text">
                {label}
              </text>
            </g>
          );
        })}

        {data.map((item, idx) => {
          const val = Number(item.total_wage || 0);
          const h = (val / maxVal) * chartH;
          const x = padLeft + idx * slotW + (slotW - barW) / 2;
          const y = padTop + chartH - h;

          return (
            <g key={item.id || item.name}>
              <rect x={x} y={y} width={barW} height={Math.max(h, 2)} rx="4" className="chart-bar">
                <title>{`${item.name}: ${formatRupiah(val)} (${item.approved_jobs} pekerjaan)`}</title>
              </rect>
              <text x={x + barW / 2} y={y - 6} textAnchor="middle" className="chart-value-text">
                {`${Math.round(val / 1000)}K`}
              </text>
              <text
                x={x + barW / 2}
                y={svgHeight - 12}
                textAnchor="middle"
                className="chart-label-text"
              >
                {item.name}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}