import type { RouteObject } from 'react-router';
import { Bills } from '../screens/Bills';
import { Cycle } from '../screens/Cycle';
import { GoalDetail, Goals } from '../screens/Goals';
import { Alerts, Home } from '../screens/Home';
import { Kit } from '../screens/Kit';
import { More } from '../screens/More';
import { Payday } from '../screens/Payday';
import { Plan } from '../screens/Plan';
import { Settings } from '../screens/Settings';
import { Transactions } from '../screens/Transactions';
import { Wishlist } from '../screens/Wishlist';
import { Worth } from '../screens/Worth';

// Import and Review pull in PDF.js (large), so they load on demand.
const lazyImport = async () => ({ Component: (await import('../screens/Import')).Import });
const lazyReview = async () => ({ Component: (await import('../screens/Review')).Review });

export const routes: RouteObject[] = [
  { index: true, element: <Home /> },
  { path: 'alerts', element: <Alerts /> },
  { path: 'cycle', element: <Cycle /> },
  { path: 'payday', element: <Payday /> },
  { path: 'bills', element: <Bills /> },
  { path: 'goals', element: <Goals /> },
  { path: 'goals/:id', element: <GoalDetail /> },
  { path: 'plan', element: <Plan /> },
  { path: 'worth', element: <Worth /> },
  { path: 'transactions', element: <Transactions /> },
  { path: 'wishlist', element: <Wishlist /> },
  { path: 'import', lazy: lazyImport },
  { path: 'import/review', lazy: lazyReview },
  { path: 'more', element: <More /> },
  { path: 'settings', element: <Settings /> },
  { path: 'settings/:section', element: <Settings /> },
  { path: 'kit', element: <Kit /> },
  { path: '*', element: <Home /> },
];
