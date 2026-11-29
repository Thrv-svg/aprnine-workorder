// Kerangka halaman: sidebar (desktop) atau bar atas + menu bawah (HP).
import { useState } from 'react';
import Icon from './Icon';
import { initial } from '../lib/format';

function Brand() {
  return (
    <div className="brand">
      <span className="brand-logo">A</span>
      <span className="brand-text">
        <strong>APR NINE</strong>
        <small>WORK SYSTEM</small>
      </span>
    </div>
  );
}

function Avatar({ user, size = 'md' }) {
  if (user.avatar_url) {
    return <img className={`avatar avatar-${size}`} src={user.avatar_url} alt="" referrerPolicy="no-referrer" />;
  }
  return <span className={`avatar avatar-${size}`}>{initial(user.name)}</span>;
}

const Badge = ({ count }) => (count > 0 ? <span className="nav-badge">{count > 99 ? '99+' : count}</span> : null);

export default function AppShell({ user, roleLabel, items, activeKey, onLogout, children }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="shell">
      <aside className="sidebar">
        <Brand />
        <nav className="side-nav" aria-label="Menu utama">
          {items.map((item) => (
            <a
              key={item.key}
              href={`#/${item.key}`}
              className={`side-link ${activeKey === item.key ? 'side-link-active' : ''}`}
              aria-current={activeKey === item.key ? 'page' : undefined}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              <Badge count={item.badge} />
            </a>
          ))}
        </nav>
        <div className="user-card">
          <Avatar user={user} />
          <div className="user-card-text">
            <strong>{user.name}</strong>
            <small>{roleLabel}</small>
          </div>
          <button type="button" className="icon-btn" onClick={onLogout} title="Keluar" aria-label="Keluar">
            <Icon name="logout" size={18} />
          </button>
        </div>
      </aside>

      <header className="topbar">
        <Brand />
        <button
          type="button"
          className="topbar-user"
          onClick={() => setMenuOpen((v) => !v)}
          aria-expanded={menuOpen}
          aria-label="Menu akun"
        >
          <Avatar user={user} size="sm" />
        </button>
        {menuOpen && (
          <div className="account-menu" onMouseLeave={() => setMenuOpen(false)}>
            <strong>{user.name}</strong>
            <small>{user.email}</small>
            <small>{roleLabel}</small>
            <button type="button" className="btn btn-outline btn-sm" onClick={onLogout}>
              <Icon name="logout" size={16} /> Keluar
            </button>
          </div>
        )}
      </header>

      <main className="main" onClick={() => menuOpen && setMenuOpen(false)}>
        {children}
      </main>

      <nav className="bottom-nav" aria-label="Menu utama">
        {items.map((item) => (
          <a
            key={item.key}
            href={`#/${item.key}`}
            className={`bottom-link ${activeKey === item.key ? 'bottom-link-active' : ''}`}
            aria-current={activeKey === item.key ? 'page' : undefined}
          >
            <span className="bottom-icon">
              <Icon name={item.icon} size={22} />
              <Badge count={item.badge} />
            </span>
            <span>{item.shortLabel || item.label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
