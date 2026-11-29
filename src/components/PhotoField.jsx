import { useEffect, useRef, useState } from 'react';
import Icon from './Icon';
import { compressImage } from '../lib/image';
import { photoUrl } from '../lib/api';

// Unggah foto hasil: dikompres dulu di HP (foto kamera bisa 5-8 MB).
// `existingUrl` = foto lama (saat revisi) yang tetap dipakai kalau tidak diganti.
export default function PhotoField({ file, onChange, existingUrl, onBusyChange, onError, disabled }) {
  const inputRef = useRef(null);
  const previewRef = useRef('');
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);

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

  const setBusyState = (value) => {
    setBusy(value);
    onBusyChange?.(value);
  };

  const handlePick = async (e) => {
    const picked = e.target.files?.[0];
    e.target.value = ''; // supaya foto yang sama bisa dipilih lagi
    if (!picked) return;
    setBusyState(true);
    try {
      choose(await compressImage(picked));
    } catch (err) {
      onError?.(err.message);
    } finally {
      setBusyState(false);
    }
  };

  const shown = file && preview ? preview : existingUrl ? photoUrl(existingUrl) : '';

  return (
    <div className="photo-field">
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
      <button
        type="button"
        className="photo-tile photo-add"
        onClick={() => inputRef.current?.click()}
        disabled={busy || disabled}
      >
        <Icon name="camera" size={22} />
        <span>{busy ? 'Memproses...' : shown ? 'Ganti foto' : 'Tambah foto'}</span>
      </button>
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={handlePick} />
    </div>
  );
}
