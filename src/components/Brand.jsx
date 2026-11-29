import BrandLogo from './BrandLogo';

// Logo + nama aplikasi. `dark` = teks gelap untuk latar terang.
export default function Brand({ variant = 'full', size = 48, dark = false, showText = true }) {
  return (
    <div className={`brand ${dark ? 'brand-dark' : ''}`}>
      <BrandLogo variant={variant} size={size} />
      {showText && (
        <span className="brand-text">
          <strong>APR NINE</strong>
          <small>WORK SYSTEM</small>
        </span>
      )}
    </div>
  );
}
