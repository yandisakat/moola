import { Link } from 'react-router';
import { Icon } from '../ui/Icon';

const ITEMS = [
  { to: '/bills', icon: 'calendar', label: 'Bills', sub: 'Debit orders, pens and bounce risk' },
  { to: '/worth', icon: 'wallet', label: 'Worth', sub: 'Assets, debts and your safety net' },
  { to: '/transactions', icon: 'list', label: 'Transactions', sub: 'Search, filter and split' },
  { to: '/wishlist', icon: 'hourglass', label: '72-hour list', sub: 'Wait, then decide' },
  { to: '/import', icon: 'file-up', label: 'Import statement', sub: 'Capitec, GoTyme, CSV or OFX' },
  { to: '/payday', icon: 'list-checks', label: 'Payday routine', sub: 'Where the salary goes' },
  { to: '/settings', icon: 'settings', label: 'Settings', sub: 'Plan, lock, backup' },
];

export function More() {
  return (
    <div className="scr">
      <div className="top">
        <div className="t1">
          <span className="eyebrow">Everything else</span>
          <h1>More</h1>
        </div>
      </div>
      <div className="list">
        {ITEMS.map((i) => (
          <Link key={i.to} to={i.to} className="li">
            <span className="ic">
              <Icon name={i.icon} />
            </span>
            <div className="grow">
              <span className="t">{i.label}</span>
              <span className="s">{i.sub}</span>
            </div>
            <Icon name="chevron-right" width={18} />
          </Link>
        ))}
      </div>
    </div>
  );
}
