import AppShell from '../../components/AppShell';
import { useApi, useAutoReload } from '../../lib/useApi';
import { useRoute } from '../../lib/router';
import HomePage from './HomePage';
import SubmitJobPage from './SubmitJobPage';
import SubmitResultPage from './SubmitResultPage';
import JobHistoryPage from './JobHistoryPage';
import PaymentHistoryPage from './PaymentHistoryPage';

export default function EmployeeApp({ user, onLogout }) {
  const { segments, query } = useRoute();
  const [page = 'beranda', param] = segments;
  const summary = useApi('/me/summary');
  const counts = summary.data?.counts || {};
  useAutoReload(summary.reload, { key: page });

  // Badge Riwayat = pekerjaan yang menunggu tindakan karyawan (input hasil / ajukan ulang).
  const items = [
    { key: 'beranda', label: 'Beranda', icon: 'home' },
    { key: 'ajukan', label: 'Ajukan pekerjaan', shortLabel: 'Ajukan', icon: 'plus' },
    {
      key: 'riwayat',
      label: 'Riwayat pekerjaan',
      shortLabel: 'Riwayat',
      icon: 'clock',
      badge: (counts.dikerjakan || 0) + (counts.ditolak || 0),
    },
    { key: 'pembayaran', label: 'Riwayat pembayaran', shortLabel: 'Gaji', icon: 'wallet' },
  ];

  let content;
  let activeKey = page;
  switch (page) {
    case 'ajukan':
      content = <SubmitJobPage key={param || 'baru'} jobId={param} />;
      break;
    case 'hasil':
      activeKey = 'ajukan';
      content = <SubmitResultPage key={param || 'pilih'} jobId={param} summary={summary} />;
      break;
    case 'riwayat':
      content = <JobHistoryPage jobId={param} statusFilter={query.get('status') || 'semua'} />;
      break;
    case 'pembayaran':
      content = <PaymentHistoryPage />;
      break;
    default:
      activeKey = 'beranda';
      content = <HomePage user={user} summary={summary} />;
  }

  return (
    <AppShell user={user} roleLabel={user.position} items={items} activeKey={activeKey} onLogout={onLogout}>
      {content}
    </AppShell>
  );
}
