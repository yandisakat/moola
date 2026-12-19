import { useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { Icon } from '../ui/Icon';

const TABS = [
  { to: '/', icon: 'house', label: 'Home', end: true },
  { to: '/cycle', icon: 'refresh-ccw', label: 'Cycle' },
  { to: '/goals', icon: 'target', label: 'Goals' },
  { to: '/plan', icon: 'chart-line', label: 'Plan' },
  { to: '/more', icon: 'ellipsis', label: 'More' },
];

const MORE_PATHS = ['/more', '/bills', '/worth', '/transactions', '/wishlist', '/import', '/settings', '/kit'];

const RAIL = [
  { to: '/', icon: 'house', label: 'Home', end: true },
  { to: '/cycle', icon: 'refresh-ccw', label: 'This cycle' },
  { to: '/goals', icon: 'target', label: 'Goals' },
  { to: '/plan', icon: 'chart-line', label: 'Plan' },
  { to: '/bills', icon: 'calendar', label: 'Bills' },
  { to: '/worth', icon: 'wallet', label: 'Worth' },
  { to: '/transactions', icon: 'list', label: 'Transactions' },
  { to: '/wishlist', icon: 'hourglass', label: '72-hour list' },
  { to: '/import', icon: 'file-up', label: 'Import' },
];

export function Layout() {
  const { pathname } = useLocation();
  // Braces matter: an implicit return hands React whatever scrollTo returns as
  // a cleanup function, and some browsers return an object rather than undefined.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  const inMore = MORE_PATHS.some((p) => pathname.startsWith(p));

  return (
    <div className="app">
      <a href="#main" className="sr-only">
        Skip to content
      </a>
      <nav className="rail" aria-label="Main">
        <div className="brand">Moola</div>
        {RAIL.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => (isActive ? 'on' : '')}>
            <Icon name={t.icon} />
            {t.label}
          </NavLink>
        ))}
        <NavLink to="/settings" className={({ isActive }) => `settings-link${isActive ? ' on' : ''}`}>
          <Icon name="settings" />
          Settings
        </NavLink>
      </nav>
      <main id="main">
        <Outlet />
      </main>
      <nav className="tb" aria-label="Tabs">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            className={({ isActive }) => (isActive || (t.to === '/more' && inMore) ? 'on' : '')}
          >
            <span className="tbi">
              <Icon name={t.icon} />
            </span>
            {t.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
