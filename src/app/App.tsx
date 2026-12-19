import { useEffect, useState } from 'react';
import { createHashRouter, RouterProvider } from 'react-router';
import { useSettings } from '../db/hooks';
import { isDemo } from '../db/mode';
import { seedDemoIfEmpty } from '../db/seedDemo';
import { ToastProvider } from '../ui/toast';
import { ErrorBoundary } from './ErrorBoundary';
import { Layout } from './Layout';
import { LockScreen } from './LockScreen';
import { UpdatePrompt } from './pwa';
import { routes } from './routes';
import { useTheme } from './theme';
import { Welcome } from './Welcome';

/**
 * Hash routing keeps deep links working offline and on any static host
 * (GitHub Pages, a sub-path) without server rewrites.
 */
const router = createHashRouter([{ element: <Layout />, errorElement: <ErrorBoundary />, children: routes }]);

export function App() {
  const settings = useSettings();
  useTheme(settings?.theme ?? 'system');
  const [unlocked, setUnlocked] = useState(false);
  const [demoReady, setDemoReady] = useState(!isDemo());
  const locked = !!settings?.pinHash && !unlocked;

  // In demo mode, fill the (separate) demo store before the first screen paints,
  // so a demo never opens on the welcome screen asking for a plan file.
  useEffect(() => {
    if (!isDemo()) return;
    void seedDemoIfEmpty().then(() => setDemoReady(true));
  }, []);

  // Re-lock after the app has been in the background for lockAfterMinutes.
  useEffect(() => {
    if (!settings?.pinHash) return;
    let hiddenAt = 0;
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > settings.lockAfterMinutes * 60_000) setUnlocked(false);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [settings?.pinHash, settings?.lockAfterMinutes]);

  if (!settings || !demoReady) return null;
  return (
    <ToastProvider>
      {locked ? (
        <LockScreen biometric={!!settings.webauthnCredentialId} onUnlock={() => setUnlocked(true)} />
      ) : !settings.onboarded ? (
        <Welcome />
      ) : (
        <RouterProvider router={router} />
      )}
      <UpdatePrompt />
    </ToastProvider>
  );
}
