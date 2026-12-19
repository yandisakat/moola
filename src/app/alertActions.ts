import { db } from '../db/db';
import type { AlertAction } from '../domain/engine';

/**
 * Apply an alert's one-tap fix (spec §5.7). Moola has no bank access, so a fix
 * adjusts the plan, tags transactions or snoozes; moving money stays with you.
 * Returns a route to navigate to, if any, and a confirmation message.
 */
export async function applyAlertAction(alertKey: string, action: AlertAction): Promise<{ to?: string; message: string }> {
  switch (action.type) {
    case 'snooze':
      await db.alertStates.put({ id: alertKey, snoozedUntil: action.until });
      return { message: 'Snoozed.' };
    case 'dismiss':
      await db.alertStates.put({ id: alertKey, dismissed: true });
      return { message: 'Noted.' };
    case 'flag_tx': {
      const tx = await db.transactions.get(action.txId);
      if (tx) await db.transactions.put({ ...tx, flags: [...new Set([...(tx.flags ?? []), action.flag])] });
      await db.alertStates.put({ id: alertKey, dismissed: true, resolution: action.flag });
      return { message: 'Tagged.' };
    }
    case 'set_budget': {
      const line = await db.budgetLines.get(action.lineId);
      if (line) await db.budgetLines.put({ ...line, planned: action.planned });
      await db.alertStates.put({ id: alertKey, dismissed: true, resolution: 'budget' });
      return { message: 'Budget line updated.' };
    }
    case 'add_scheduled':
      await db.scheduled.put(action.item);
      await db.alertStates.put({ id: alertKey, dismissed: true, resolution: 'scheduled' });
      return { message: `${action.item.name} added to your bills.` };
    case 'pause_category':
      await db.alertStates.put({ id: alertKey, snoozedUntil: action.until, resolution: 'paused' });
      return { message: 'Paused until payday. Moola will check in if it moves.' };
    case 'navigate':
      return { to: action.to, message: '' };
  }
}
