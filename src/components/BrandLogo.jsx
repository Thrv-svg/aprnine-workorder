// Logo APR NINE (versi panel merah). Vektor inline: tajam di semua ukuran, tanpa file gambar.
import {
  LOGO_PATTERN,
  LOGO_RED,
  MARK_PATH,
  PATTERN_PATH,
  WORD_BOLD,
  WORD_BOLD_WIDTH,
  WORD_LIGHT,
  WORD_LIGHT_WIDTH,
} from '../lib/logoPaths';

// Bagian panel 136x136 yang ditampilkan.
const VIEWS = {
  full: '34.5 33.25 72 72', // simbol + tulisan "apr nine" + pola latar
  mark: '48.5 35.75 44 44', // simbol saja, untuk ukuran kecil
};

function Strokes({ items, width }) {
  return (
    <g fill="none" stroke="#fff" strokeWidth={width}>
      {items.map(([Tag, attrs]) => (
        <Tag key={attrs.d || `${attrs.cx},${attrs.cy}`} {...attrs} />
      ))}
    </g>
  );
}

export default function BrandLogo({ variant = 'full', size = 48, className = '' }) {
  const full = variant === 'full';
  return (
    <svg
      className={`brand-logo ${className}`}
      width={size}
      height={size}
      viewBox={VIEWS[variant]}
      role="img"
      aria-label="APR NINE"
    >
      <rect width="136" height="136" fill={LOGO_RED} />
      {full && <path fill={LOGO_PATTERN} d={PATTERN_PATH} />}
      <path fill="#fff" d={MARK_PATH} />
      {full && (
        <>
          <Strokes items={WORD_BOLD} width={WORD_BOLD_WIDTH} />
          <Strokes items={WORD_LIGHT} width={WORD_LIGHT_WIDTH} />
        </>
      )}
    </svg>
  );
}
