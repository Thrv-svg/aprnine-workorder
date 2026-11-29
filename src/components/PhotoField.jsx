import { useEffect, useRef, useState } from 'react';
import CameraCapture from './CameraCapture';
import Icon from './Icon';
import { compressImage } from '../lib/image';
import { photoUrl } from '../lib/api';

// Foto hasil: potret langsung dari kamera (minta izin dulu) atau pilih dari galeri.
// Foto dikompres dulu di HP (foto kamera bisa 5-8 MB).
// `existingUrl` = foto lama (saat revisi) yang tetap dipakai kalau tidak diganti.
export default function PhotoField({ file, onChange, existingUrl, onBusyChange, onError, disabled }) {
  const galleryRef = useRef(null);
  const nativeCameraRef = useRef(null);
  const previewRef = useRef('');
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    []
  );

  const choose = (nextFile) => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = nextFile ? URL.createObjectURL(nextFile) : '';
    setPreview(previewRef.current);
    onChange(nextFile);
  };

  const applyPhoto = async (picked) => {
    setBusy(true);
    onBusyChange?.(true);
    try {
      choose(await compressImage(picked));
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  };

  const handlePick = (e) => {
    const picked = e.target.files?.[0];
    e.target.value = ''; // supaya foto yang sama bisa dipilih lagi
    if (picked) applyPhoto(picked);
  };

  const handleCaptured = (captured) => {
    setCameraOpen(false);
    applyPhoto(captured);
  };

  // Cadangan: aplikasi kamera bawaan HP (izin diurus oleh HP).
  const openNativeCamera = () => {
    setCameraOpen(false);
    nativeCameraRef.current?.click();
  };

  const shown = file && preview ? preview : existingUrl ? photoUrl(existingUrl) : '';
  const locked = busy || disabled;

  return (
    <div className={`photo-field ${shown ? 'photo-field-filled' : ''}`}>
      {shown && (
        <div className="photo-tile photo-tile-filled">
          <img src={shown} alt="Foto hasil pekerjaan" />
          {file ? (
            <button
              type="button"
              className="photo-remove"
              onClick={() => choose(null)}
              aria-label="Hapus foto"
              disabled={disabled}
            >
              <Icon name="x" size={14} strokeWidth={3} />
            </button>
          ) : (
            <span className="photo-caption">Foto sebelumnya</span>
          )}
        </div>
      )}

      <div className="photo-actions">
        <button type="button" className="photo-tile photo-add" onClick={() => setCameraOpen(true)} disabled={locked}>
          <Icon name="camera" size={24} />
          <span>{busy ? 'Memproses...' : shown ? 'Foto ulang' : 'Ambil foto'}</span>
        </button>
        <button type="button" className="photo-tile photo-add" onClick={() => galleryRef.current?.click()} disabled={locked}>
          <Icon name="image" size={24} />
          <span>{shown ? 'Ganti dari galeri' : 'Pilih dari galeri'}</span>
        </button>
      </div>

      <input ref={galleryRef} type="file" accept="image/*" hidden onChange={handlePick} />
      <input ref={nativeCameraRef} type="file" accept="image/*" capture="environment" hidden onChange={handlePick} />

      {cameraOpen && (
        <CameraCapture onCapture={handleCaptured} onClose={() => setCameraOpen(false)} onFallback={openNativeCamera} />
      )}
    </div>
  );
}
