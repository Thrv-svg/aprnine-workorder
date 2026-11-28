import { useEffect, useRef } from 'react';

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

export default function GoogleLoginButton({ onCredential, onError }) {
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!CLIENT_ID || CLIENT_ID.includes('GANTI_DENGAN')) {
      return;
    }

    let cancelled = false;

    const initGoogle = () => {
      if (cancelled || !window.google?.accounts?.id || !buttonRef.current) return false;

      window.google.accounts.id.initialize({
        client_id: CLIENT_ID,
        callback: (response) => {
          if (response?.credential) {
            onCredential(response.credential);
          } else {
            onError('Gagal menerima kredensial dari Google.');
          }
        },
      });

      buttonRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: 'outline',
        size: 'large',
        width: 300,
        text: 'signin_with',
        shape: 'rectangular',
        locale: 'id',
      });
      return true;
    };

    if (!initGoogle()) {
      const timer = window.setInterval(() => {
        if (initGoogle()) window.clearInterval(timer);
      }, 200);
      return () => {
        cancelled = true;
        window.clearInterval(timer);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [onCredential, onError]);

  if (!CLIENT_ID || CLIENT_ID.includes('GANTI_DENGAN')) {
    return (
      <div className="alert alert-error">
        <code>VITE_GOOGLE_CLIENT_ID</code> belum diisi di file <code>.env</code>.
      </div>
    );
  }

  return <div ref={buttonRef} className="google-btn-slot" />;
}