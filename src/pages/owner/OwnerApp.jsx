import { useState } from 'react';
import AppShell from '../../components/AppShell';
import { useApi, useAutoReload } from '../../lib/useApi';
import { useRoute } from '../../lib/router';
import { weekOf } from '../../lib/week';
import DashboardPage from './DashboardPage';
import VerificationPage from './VerificationPage';
import RecapPage from './RecapPage';
import PaymentsPage from './PaymentsPage';
import SpreadsheetPage from './SpreadsheetPage';
import AccountsPage from './AccountsPage';

export default function OwnerApp({ user, onLogout }) {
  const { segments } = useRoute();
  const [page = 'dashboard', param1, param2] = segments;
  const summary = useApi('/owner/summary');
  const counts = summary.data || {};
  useAutoReload(summary.reload, { key: `${page}/${param1 || ''}` });
  // Periode yang dipilih dipakai bersama oleh Dashboard, Rekap, dan Spreadsheet.
  const [weekStart, setWeekStart] = useState(() => weekOf().start);

  const items = [
    { key: 'dashboard', label: 'Dashboard', shortLabel: 'Dasbor', icon: 'grid' },
    {
      key: 'verifikasi',
      label: 'Verifikasi pekerjaan',
      shortLabel: 'Verifikasi',
      icon: 'check',
      badge: (counts.requests || 0) + (counts.results || 0),
    },
    { key: 'rekap', label: 'Rekap gaji mingguan', shortLabel: 'Rekap', icon: 'file' },
    { key: 'pembayaran', label: 'Pembayaran gaji', shortLabel: 'Bayar', icon: 'cash', badge: counts.unpaid_payments || 0 },
    { key: 'spreadsheet', label: 'Spreadsheet', shortLabel: 'Sheet', icon: 'table' },
    { key: 'akun', label: 'Akun karyawan', shortLabel: 'Akun', icon: 'users', badge: counts.pending_accounts || 0 },
  ];

  let content;
  let activeKey = page;
  switch (page) {
    case 'verifikasi':
      content = <VerificationPage tab={param1} jobId={param2} counts={counts} />;
      break;
    case 'rekap':
      content = <RecapPage weekStart={weekStart} onWeekChange={setWeekStart} counts={counts} />;
      break;
    case 'pembayaran':
      content = <PaymentsPage />;
      break;
    case 'spreadsheet':
      content = <SpreadsheetPage weekStart={weekStart} />;
      break;
    case 'akun':
      content = <AccountsPage />;
      break;
    default:
      activeKey = 'dashboard';
      content = <DashboardPage user={user} weekStart={weekStart} onWeekChange={setWeekStart} counts={counts} />;
  }

  return (
    <AppShell user={user} roleLabel="Admin" items={items} activeKey={activeKey} onLogout={onLogout}>
      {content}
    </AppShell>
  );
}
