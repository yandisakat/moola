import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useToast } from '../ui/toast';

/**
 * Registers the service worker (offline support) and asks before swapping in
 * a new version, so an update never reloads the app mid-task.
 */
export function UpdatePrompt() {
  const toast = useToast();
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Check for updates hourly while the app is open.
      if (reg) setInterval(() => void reg.update(), 60 * 60 * 1000);
    },
  });

  useEffect(() => {
    if (needRefresh) toast('A new version of Moola is ready.', { label: 'Update', run: () => void updateServiceWorker(true) });
  }, [needRefresh, toast, updateServiceWorker]);

  // Ask the browser not to evict our data under storage pressure.
  useEffect(() => {
    void navigator.storage?.persist?.().catch(() => false);
  }, []);

  return null;
}
