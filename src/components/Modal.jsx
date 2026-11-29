import { useEffect, useRef } from 'react';
import Icon from './Icon';

export default function Modal({ title, subtitle, children, footer, onClose, size = 'md', icon }) {
  const cardRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  // Hanya saat modal dibuka: fokus ke isian pertama, kunci scroll halaman, Esc untuk menutup.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onCloseRef.current?.();
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const first = cardRef.current?.querySelector('[data-autofocus], textarea, input, select');
    (first || cardRef.current)?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal-card modal-${size}`} role="dialog" aria-modal="true" ref={cardRef} tabIndex={-1}>
        {onClose && (
          <button type="button" className="modal-close" onClick={onClose} aria-label="Tutup">
            <Icon name="x" size={18} />
          </button>
        )}
        {icon}
        {title && <h2 className="modal-title">{title}</h2>}
        {subtitle && <p className="modal-subtitle">{subtitle}</p>}
        {children}
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

// Modal konfirmasi berhasil (centang hijau/ungu) dengan dua tombol aksi.
export function SuccessModal({ title, subtitle, message, tone = 'green', actions, onClose }) {
  return (
    <Modal
      onClose={onClose}
      size="sm"
      icon={
        <div className={`success-icon success-${tone}`}>
          <Icon name="check" size={30} strokeWidth={2.5} />
        </div>
      }
    >
      <div className="success-text">
        <h2 className="modal-title">{title}</h2>
        {subtitle && <p className="modal-subtitle">{subtitle}</p>}
        {message && <p className="muted">{message}</p>}
      </div>
      <div className="modal-footer modal-footer-center">{actions}</div>
    </Modal>
  );
}
