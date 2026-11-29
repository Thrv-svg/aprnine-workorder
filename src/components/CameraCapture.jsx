// Kamera di dalam aplikasi: jelaskan dulu, minta izin kamera, lalu potret langsung.
// Kalau izin ditolak / browser tidak mendukung, `onFallback` membuka aplikasi kamera bawaan HP.
import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from './Icon';

const DENIED =
  'Izin kamera ditolak. Ketuk ikon gembok/pengaturan di samping alamat web → Izin → Kamera → Izinkan, lalu coba lagi.';
const ERROR_MESSAGES = {
  NotAllowedError: DENIED,
  SecurityError: DENIED,
  NotFoundError: 'Kamera tidak ditemukan di perangkat ini.',
  OverconstrainedError: 'Kamera tidak ditemukan di perangkat ini.',
  NotReadableError: 'Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu, lalu coba lagi.',
};

const cameraSupported = () => Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia);

// 'granted' kalau izin sudah pernah diberikan, supaya penjelasan tidak muncul berulang.
async function cameraPermission() {
  try {
    const status = await navigator.permissions.query({ name: 'camera' });
    return status.state;
  } catch {
    return 'prompt';
  }
}

export default function CameraCapture({ onCapture, onClose, onFallback }) {
  const [step, setStep] = useState(() => (cameraSupported() ? 'checking' : 'unsupported'));
  const [request, setRequest] = useState(0); // naik = buka (ulang) kamera
  const [facing, setFacing] = useState('environment');
  const [error, setError] = useState('');
  const [shot, setShot] = useState(null);
  const [canSwitch, setCanSwitch] = useState(false);
  const videoRef = useRef(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  const startCamera = useCallback(() => {
    setStep('starting');
    setRequest((n) => n + 1);
  }, []);

  // Langkah awal: kalau izin sudah ada langsung buka kamera, kalau belum tampilkan penjelasan.
  useEffect(() => {
    if (step !== 'checking') return undefined;
    let alive = true;
    cameraPermission().then((state) => {
      if (!alive) return;
      if (state === 'granted') startCamera();
      else setStep(state === 'denied' ? 'denied' : 'intro');
    });
    return () => {
      alive = false;
    };
  }, [step, startCamera]);

  // Nyalakan kamera. Dimatikan lagi saat ganti kamera, ditutup, atau komponen hilang.
  useEffect(() => {
    if (!request) return undefined;
    let cancelled = false;
    let stream = null;
    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } },
        audio: false,
      })
      .then(async (media) => {
        stream = media;
        if (cancelled) return;
        const video = videoRef.current;
        video.srcObject = media;
        await video.play().catch(() => {});
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (cancelled) return;
        setCanSwitch(devices.filter((d) => d.kind === 'videoinput').length > 1);
        setStep('live');
      })
      .catch((err) => {
        if (cancelled) return;
        setError(ERROR_MESSAGES[err.name] || `Kamera tidak bisa dibuka (${err.name || err.message}).`);
        setStep('error');
      });
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [request, facing]);

  // Kunci scroll halaman dan tombol Esc selama kamera terbuka.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && onCloseRef.current();
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => () => shot && URL.revokeObjectURL(shot.url), [shot]);

  const takePhoto = () => {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `foto-${Date.now()}.jpg`, { type: 'image/jpeg' });
        setShot({ file, url: URL.createObjectURL(blob) });
        setStep('review');
      },
      'image/jpeg',
      0.92
    );
  };

  const switchCamera = () => {
    setFacing((f) => (f === 'environment' ? 'user' : 'environment'));
    setStep('starting');
  };

  const retake = () => {
    setShot(null);
    setStep('live');
    videoRef.current?.play().catch(() => {});
  };

  const showVideo = step === 'starting' || step === 'live';
  const fallbackButton = (
    <button type="button" className="btn btn-light" onClick={onFallback}>
      <Icon name="camera" size={18} /> Pakai aplikasi kamera HP
    </button>
  );

  return (
    <div className="camera" role="dialog" aria-modal="true" aria-label="Kamera">
      <div className="camera-top">
        <span>{step === 'review' ? 'Cek hasil foto' : 'Foto hasil pekerjaan'}</span>
        <button type="button" className="camera-icon-btn" onClick={onClose} aria-label="Tutup kamera">
          <Icon name="x" size={22} />
        </button>
      </div>

      <div className="camera-stage">
        <video
          ref={videoRef}
          playsInline
          muted
          className={facing === 'user' ? 'camera-mirror' : ''}
          style={{ display: showVideo ? 'block' : 'none' }}
        />
        {step === 'review' && shot && <img src={shot.url} alt="Hasil foto" />}
        {(step === 'checking' || step === 'starting') && (
          <div className="camera-panel">
            <span className="spinner spinner-light" />
            <p>Membuka kamera...</p>
          </div>
        )}
        {step === 'intro' && (
          <div className="camera-panel">
            <div className="camera-panel-icon">
              <Icon name="camera" size={34} />
            </div>
            <h2>Izinkan akses kamera</h2>
            <p>
              Untuk memotret hasil pekerjaan langsung dari aplikasi, browser akan meminta izin kamera. Pilih{' '}
              <strong>Izinkan</strong> / <strong>Allow</strong>.
            </p>
            <button type="button" className="btn btn-primary btn-lg" onClick={startCamera}>
              Izinkan kamera
            </button>
            <button type="button" className="btn btn-ghost-light" onClick={onClose}>
              Nanti saja
            </button>
          </div>
        )}
        {(step === 'error' || step === 'denied' || step === 'unsupported') && (
          <div className="camera-panel">
            <div className="camera-panel-icon camera-panel-icon-warn">
              <Icon name="alert" size={32} />
            </div>
            <h2>{step === 'unsupported' ? 'Kamera tidak tersedia di sini' : 'Kamera tidak bisa dibuka'}</h2>
            <p>
              {step === 'unsupported'
                ? 'Browser ini tidak mendukung kamera di dalam aplikasi. Pakai aplikasi kamera HP sebagai gantinya.'
                : step === 'denied'
                  ? DENIED
                  : error}
            </p>
            {step !== 'unsupported' && (
              <button type="button" className="btn btn-primary" onClick={startCamera}>
                Coba lagi
              </button>
            )}
            {fallbackButton}
          </div>
        )}
      </div>

      {step === 'live' && (
        <div className="camera-bar">
          <button type="button" className="camera-text-btn" onClick={onClose}>
            Batal
          </button>
          <button type="button" className="shutter" onClick={takePhoto} aria-label="Ambil foto" />
          {canSwitch ? (
            <button type="button" className="camera-icon-btn" onClick={switchCamera} aria-label="Ganti kamera depan/belakang">
              <Icon name="flip" size={24} />
            </button>
          ) : (
            <span className="camera-bar-spacer" />
          )}
        </div>
      )}
      {step === 'review' && (
        <div className="camera-bar">
          <button type="button" className="btn btn-ghost-light" onClick={retake}>
            <Icon name="refresh" size={18} /> Ulangi
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onCapture(shot.file)}>
            <Icon name="check" size={18} /> Pakai foto ini
          </button>
        </div>
      )}
    </div>
  );
}
