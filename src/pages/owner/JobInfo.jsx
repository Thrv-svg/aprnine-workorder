// Informasi pekerjaan versi owner (dipakai di Verifikasi dan Spreadsheet).
import { DetailRows } from '../../components/ui';
import { photoUrl } from '../../lib/api';
import { historyRows } from '../../lib/ownerJobRows';

export function JobPhoto({ job, large = false }) {
  if (!job.photo_url) {
    return large ? <div className="photo-banner photo-banner-empty">Belum ada foto</div> : null;
  }
  return (
    <a className={large ? 'photo-banner' : 'photo-link'} href={photoUrl(job.photo_url)} target="_blank" rel="noreferrer">
      <img src={photoUrl(job.photo_url)} alt={`Foto ${job.item_name}`} />
      {large && <span className="photo-banner-hint">Ketuk untuk memperbesar</span>}
    </a>
  );
}

export function JobInfo({ job }) {
  return (
    <>
      {job.photo_url && <JobPhoto job={job} large />}
      <DetailRows rows={historyRows(job)} />
    </>
  );
}
