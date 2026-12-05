// Informasi pekerjaan versi owner (dipakai di Verifikasi dan Spreadsheet).
import { useState } from 'react';
import Icon from '../../components/Icon';
import { DetailRows } from '../../components/ui';
import { photoUrl } from '../../lib/api';
import { useToast } from '../../lib/feedback';
import { historyRows } from '../../lib/ownerJobRows';
import { downloadPhoto } from '../../lib/photos';

export function JobPhoto({ job }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!job.photo_url) return <div className="photo-banner photo-banner-empty">Belum ada foto</div>;

  const download = async () => {
    setBusy(true);
    try {
      await downloadPhoto(job);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="photo-block">
      <a className="photo-banner" href={photoUrl(job.photo_url)} target="_blank" rel="noreferrer">
        <img src={photoUrl(job.photo_url)} alt={`Foto ${job.item_name}`} />
        <span className="photo-banner-hint">Ketuk untuk memperbesar</span>
      </a>
      <button type="button" className="btn btn-outline btn-sm" onClick={download} disabled={busy}>
        <Icon name="download" size={16} /> {busy ? 'Mengunduh...' : 'Unduh foto'}
      </button>
    </div>
  );
}

export function JobInfo({ job }) {
  return (
    <>
      {job.photo_url && <JobPhoto job={job} />}
      <DetailRows rows={historyRows(job)} />
    </>
  );
}
