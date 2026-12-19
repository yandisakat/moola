import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { makeEncryptedBackup, saveFile } from '../db/backup';
import { db } from '../db/db';
import { usePlan, useSettings } from '../db/hooks';
import { biometricAvailable, clearLock, enrolBiometric, setPin } from '../db/lock';
import { deleteEverything, loadPlan, setKV, updateSettings } from '../db/repo';
import { isDemo, setDataMode } from '../db/mode';
import { CATEGORIES, categoryName } from '../domain/categories';
import { BLOCK_LABEL, BUILTIN_GUIDELINES, GUIDED_BLOCKS } from '../domain/guidelines';
import { today } from '../domain/dates';
import { formatRand } from '../domain/money';
import type { Account, BudgetLine, Goal, IncomeEvent, MerchantRule, PlanData, ProjectionPlan, Rules, ScheduledItem } from '../domain/types';
import { RestoreFlow } from '../app/RestoreFlow';
import { BackBar, Field, Segmented, SwitchRow } from '../ui/components';
import { GuidelineCard } from '../ui/Guideline';
import { EntityEditor, type FieldSpec } from '../ui/EntityEditor';
import { Icon } from '../ui/Icon';
import { MoneyInput } from '../ui/MoneyInput';
import { useToast } from '../ui/toast';

const SECTIONS = [
  { id: 'accounts', icon: 'landmark', label: 'Accounts' },
  { id: 'budget', icon: 'list', label: 'Budget lines' },
  { id: 'goals', icon: 'target', label: 'Goals' },
  { id: 'scheduled', icon: 'calendar', label: 'Bills and debit orders' },
  { id: 'income', icon: 'banknote', label: 'Expected income' },
  { id: 'rules', icon: 'scale', label: 'Rules' },
  { id: 'guideline', icon: 'scale', label: 'Budgeting guideline' },
  { id: 'categories', icon: 'sparkles', label: 'Categories and AI' },
  { id: 'projection', icon: 'chart-line', label: 'Card and projection' },
  { id: 'security', icon: 'lock', label: 'Lock' },
  { id: 'appearance', icon: 'sparkles', label: 'Appearance' },
  { id: 'data', icon: 'download', label: 'Backup and data' },
  { id: 'demo', icon: 'presentation', label: 'Demo mode' },
] as const;

const CAT_OPTIONS = CATEGORIES.map((c) => ({ value: c.id, label: `${c.name} · ${c.group}` }));

export function Settings() {
  const { section } = useParams();
  const plan = usePlan();
  if (!plan) return null;
  const s = SECTIONS.find((x) => x.id === section);
  if (!s) {
    return (
      <div className="scr">
        <div className="top">
          <div className="t1">
            <span className="eyebrow">Your plan and this device</span>
            <h1>Settings</h1>
          </div>
        </div>
        <div className="list">
          {SECTIONS.map((x) => (
            <Link key={x.id} className="li" to={`/settings/${x.id}`}>
              <span className="ic">
                <Icon name={x.icon} />
              </span>
              <div className="grow">
                <span className="t">{x.label}</span>
              </div>
              <Icon name="chevron-right" width={18} />
            </Link>
          ))}
        </div>
        <p className="foot">Moola {__APP_VERSION__} · Your data stays on this device. No analytics.</p>
      </div>
    );
  }
  return (
    <div className="scr">
      <BackBar to="/settings" label="Settings" />
      <h1 style={{ fontSize: 30 }}>{s.label}</h1>
      <Section id={s.id} plan={plan} />
    </div>
  );
}

function Section({ id, plan }: { id: (typeof SECTIONS)[number]['id']; plan: PlanData }) {
  const accountOptions = plan.accounts.map((a) => ({ value: a.id, label: a.name }));
  switch (id) {
    case 'accounts':
      return (
        <EntityEditor<Account>
          table={db.accounts}
          rows={plan.accounts}
          title="Account"
          icon={() => 'landmark'}
          primary={(a) => a.name}
          secondary={(a) => `${BANKS.find((b) => b.value === a.bank)?.label} · ${ROLES.find((r) => r.value === a.role)?.label}`}
          right={(a) => (a.balance != null ? formatRand(a.balance) : '')}
          blank={() => ({ name: '', bank: 'other', type: 'transactional', role: 'unassigned', minBalanceHold: 0, identifiers: [] })}
          fields={[
            { key: 'name', label: 'Name', type: 'text' },
            { key: 'bank', label: 'Bank', type: 'select', options: BANKS },
            { key: 'type', label: 'Type', type: 'select', options: TYPES },
            { key: 'role', label: 'Role in the plan', type: 'select', options: ROLES, full: true },
            { key: 'minBalanceHold', label: 'Minimum balance the bank holds', type: 'money' },
            { key: 'balance', label: 'Current balance', type: 'money' },
            { key: 'balanceDate', label: 'Balance as of', type: 'date' },
            { key: 'identifiers', label: 'Identifiers for spotting own transfers (last 4 digits, ShapID, GoalSave number)', type: 'tags' },
          ]}
        />
      );
    case 'budget':
      return (
        <EntityEditor<BudgetLine>
          table={db.budgetLines}
          rows={[...plan.budgetLines].sort((a, b) => a.block.localeCompare(b.block))}
          title="Budget line"
          primary={(l) => l.name}
          secondary={(l) => `${BLOCKS.find((b) => b.value === l.block)?.label}${l.categoryIds.length ? ` · ${l.categoryIds.map(categoryName).join(', ')}` : ''}`}
          right={(l) => formatRand(l.planned)}
          blank={() => ({ name: '', block: 'variable', planned: 0, categoryIds: [] })}
          fields={[
            { key: 'name', label: 'Name', type: 'text' },
            { key: 'block', label: 'Block', type: 'select', options: BLOCKS },
            { key: 'planned', label: 'Planned a month', type: 'money' },
            { key: 'accountId', label: 'Paid from', type: 'select', options: accountOptions, optional: true, full: true },
            { key: 'categoryIds', label: 'Category ids', type: 'tags' },
            { key: 'dueDay', label: 'Due day', type: 'number' },
            { key: 'activeFrom', label: 'Active from', type: 'date' },
          ]}
        />
      );
    case 'goals':
      return (
        <EntityEditor<Goal>
          table={db.goals}
          rows={plan.goals}
          title="Goal"
          icon={() => 'target'}
          primary={(g) => g.name}
          secondary={(g) => `Priority ${g.priority} · by ${g.targetDate}`}
          right={(g) => formatRand(g.target, { cents: false })}
          blank={() => ({ name: '', target: 0, targetDate: today(), priority: plan.goals.length + 1, saved: 0, kind: 'save' })}
          fields={[
            { key: 'name', label: 'Name', type: 'text' },
            { key: 'target', label: 'Target', type: 'money' },
            { key: 'targetDate', label: 'Target date', type: 'date' },
            { key: 'saved', label: 'Saved so far', type: 'money' },
            { key: 'priority', label: 'Priority (1 is first)', type: 'number' },
            { key: 'kind', label: 'Kind', type: 'select', options: [{ value: 'save', label: 'Save up' }, { value: 'debt', label: 'Pay off' }, { value: 'contribution', label: 'Monthly contribution' }] },
            { key: 'monthly', label: 'Monthly amount (contributions)', type: 'money' },
            { key: 'startsFrom', label: 'Money starts flowing from', type: 'date' },
            { key: 'accountId', label: 'Pot', type: 'select', options: accountOptions, optional: true, full: true },
            { key: 'notes', label: 'Notes', type: 'text', optional: true },
          ]}
        />
      );
    case 'scheduled':
      return (
        <EntityEditor<ScheduledItem>
          table={db.scheduled}
          rows={[...plan.scheduled].sort((a, b) => (a.date ?? `${a.dayOfMonth}`).localeCompare(b.date ?? `${b.dayOfMonth}`))}
          title="Bill"
          icon={(s) => s.icon ?? 'calendar'}
          primary={(s) => s.name}
          secondary={(s) => (s.recurrence === 'once' ? `Once on ${s.date}` : `Monthly on the ${s.dayOfMonth}${s.dayWindow ? `–${(s.dayOfMonth ?? 0) + s.dayWindow}` : ''}`) + (s.markedCancel ? ' · cancelling' : '')}
          right={(s) => formatRand(s.amount)}
          blank={() => ({ name: '', amount: 0, accountId: plan.accounts[0]?.id ?? '', recurrence: 'monthly', dayOfMonth: 1, dayWindow: 0, matcher: '', tolerance: 500, kind: 'debit_order' })}
          fields={[
            { key: 'name', label: 'Name', type: 'text' },
            { key: 'amount', label: 'Amount', type: 'money' },
            { key: 'accountId', label: 'From account', type: 'select', options: accountOptions },
            { key: 'recurrence', label: 'Repeats', type: 'select', options: [{ value: 'monthly', label: 'Monthly' }, { value: 'once', label: 'Once' }, { value: 'every_4_weeks', label: 'Every 4 weeks' }] },
            { key: 'dayOfMonth', label: 'Day of month', type: 'number' },
            { key: 'dayWindow', label: 'Extra days it may take', type: 'number' },
            { key: 'date', label: 'Date (one-offs)', type: 'date' },
            { key: 'tolerance', label: 'Change tolerance', type: 'money' },
            { key: 'matcher', label: 'Statement text to match (regex)', type: 'text' },
            { key: 'categoryId', label: 'Category', type: 'select', options: CAT_OPTIONS, optional: true, full: true },
            { key: 'activeFrom', label: 'Starts', type: 'date' },
            { key: 'activeTo', label: 'Ends', type: 'date' },
            { key: 'markedCancel', label: "I'm cancelling this", type: 'bool' },
          ]}
        />
      );
    case 'income':
      return (
        <EntityEditor<IncomeEvent>
          table={db.incomeEvents}
          rows={plan.incomeEvents}
          title="Income"
          icon={() => 'banknote'}
          primary={(i) => `${INCOME.find((x) => x.value === i.type)?.label}${i.note ? ` · ${i.note}` : ''}`}
          secondary={(i) => `${i.date}${i.expected ? ' · expected' : ''}${i.directedTo === 'card' ? ' · to the card' : ''}`}
          right={(i) => formatRand(i.amount)}
          blank={() => ({ type: 'other', amount: 0, date: today(), expected: true })}
          fields={[
            { key: 'type', label: 'Type', type: 'select', options: INCOME },
            { key: 'amount', label: 'Amount', type: 'money' },
            { key: 'date', label: 'Date', type: 'date' },
            { key: 'accountId', label: 'Into', type: 'select', options: accountOptions, optional: true },
            { key: 'directedTo', label: 'Goes to', type: 'select', optional: true, options: [{ value: 'card', label: 'The card' }, { value: 'priority', label: 'Current priority' }, { value: 'spend', label: 'Spending' }] },
            { key: 'expected', label: 'Still expected', type: 'bool' },
            { key: 'note', label: 'Note', type: 'text', optional: true },
          ]}
        />
      );
    case 'rules':
      return <RulesEditor rules={plan.rules} goals={plan.goals} />;
    case 'categories':
      return <CategoriesSection rules={plan.merchantRules} />;
    case 'projection':
      return <ProjectionEditor projection={plan.projection} />;
    case 'security':
      return <SecuritySection />;
    case 'appearance':
      return <AppearanceSection />;
    case 'guideline':
      return <GuidelineSection plan={plan} />;
    case 'data':
      return <DataSection />;
    case 'demo':
      return <DemoSection />;
  }
}

function RulesEditor({ rules, goals }: { rules: Rules; goals: Goal[] }) {
  const [r, setR] = useState(rules);
  const toast = useToast();
  const pct = (v: number) => Math.round(v * 100);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void setKV('rules', r).then(() => toast('Rules saved.'));
      }}
    >
      <h4>Windfall rule</h4>
      <div className="fields">
        <Field label="Share to the current priority (%)">
          <input className="input num" type="number" inputMode="numeric" value={pct(r.windfall.priorityShare)} onChange={(e) => setR({ ...r, windfall: { ...r.windfall, priorityShare: +e.target.value / 100, spendShare: 1 - +e.target.value / 100 } })} />
        </Field>
        <Field label="Share to spend (%)">
          <input className="input num" value={pct(r.windfall.spendShare)} readOnly />
        </Field>
      </div>
      <p className="s13 muted">Priority order: {r.windfall.priorityOrder.map((id) => goals.find((g) => g.id === id)?.name ?? id).join(' → ') || 'by goal priority'}</p>
      <h4>Raise rule</h4>
      <div className="fields">
        <Field label="To the card (%)">
          <input className="input num" type="number" value={pct(r.raise.cardShare)} onChange={(e) => setR({ ...r, raise: { ...r.raise, cardShare: +e.target.value / 100 } })} />
        </Field>
        <Field label="To the RA (%)">
          <input className="input num" type="number" value={pct(r.raise.raShare)} onChange={(e) => setR({ ...r, raise: { ...r.raise, raShare: +e.target.value / 100 } })} />
        </Field>
      </div>
      <h4>Shopping rules</h4>
      <div className="fields">
        <Field label="Wait on anything over">
          <MoneyInput value={r.shopping.waitHoursOver} onChange={(v) => setR({ ...r, shopping: { ...r.shopping, waitHoursOver: v } })} />
        </Field>
        <Field label="Wait (hours)">
          <input className="input num" type="number" value={r.shopping.waitHours} onChange={(e) => setR({ ...r, shopping: { ...r.shopping, waitHours: +e.target.value } })} />
        </Field>
        <Field label="No shopping after (hour, 24h)">
          <input className="input num" type="number" min={0} max={23} value={r.shopping.noShoppingAfterHour} onChange={(e) => setR({ ...r, shopping: { ...r.shopping, noShoppingAfterHour: +e.target.value } })} />
        </Field>
      </div>
      <button className="btn btn-primary">Save rules</button>
    </form>
  );
}

function CategoriesSection({ rules }: { rules: MerchantRule[] }) {
  const settings = useSettings();
  const [key, setKey] = useState('');
  const toast = useToast();
  if (!settings) return null;
  return (
    <div className="stack">
      <SwitchRow
        label="AI categorisation"
        checked={settings.aiCategorisation}
        onChange={(v) => void updateSettings({ aiCategorisation: v })}
        hint="Unknown purchases are sent to Claude with only the description, amount and date. Long numbers and anything after “to” or “from” are removed first, and money in is never sent. Off by default."
      />
      {settings.aiCategorisation && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void updateSettings({ anthropicApiKey: key.trim() || undefined }).then(() => {
              setKey('');
              toast('API key saved on this device.');
            });
          }}
        >
          <Field label={settings.anthropicApiKey ? 'Anthropic API key (saved; enter a new one to replace)' : 'Anthropic API key'}>
            <input className="input" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-…" />
          </Field>
          <div className="row">
            <button className="btn btn-secondary" disabled={!key}>
              Save key
            </button>
            {settings.anthropicApiKey && (
              <button type="button" className="btn btn-ghost" onClick={() => void updateSettings({ anthropicApiKey: undefined })}>
                Remove key
              </button>
            )}
          </div>
          <p className="s13 muted">The key stays on this device and is left out of backups.</p>
        </form>
      )}
      <h4>Your merchant rules</h4>
      <p className="s13 muted">Created when you tick “Always do this” in the Review queue. They run before the built-in rules.</p>
      <EntityEditor<MerchantRule>
        table={db.merchantRules}
        rows={rules}
        title="Rule"
        primary={(m) => m.merchant ?? m.pattern}
        secondary={(m) => `→ ${categoryName(m.categoryId)}${m.isTransfer ? ' · own transfer' : ''}`}
        blank={() => ({ pattern: '', categoryId: 'uncategorised', createdFrom: 'user' })}
        fields={[
          { key: 'pattern', label: 'Statement text contains (regex)', type: 'text' },
          { key: 'categoryId', label: 'Category', type: 'select', options: CAT_OPTIONS, full: true },
          { key: 'merchant', label: 'Merchant name', type: 'text', optional: true },
          { key: 'isTransfer', label: 'This is an own-account transfer', type: 'bool' },
        ] satisfies FieldSpec<MerchantRule>[]}
      />
    </div>
  );
}

function ProjectionEditor({ projection }: { projection: ProjectionPlan }) {
  const [p, setP] = useState(projection);
  const toast = useToast();
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void Promise.all([setKV('projection', p), updateSettings({ projection: p })]).then(() => toast('Projection saved.'));
      }}
    >
      <div className="fields">
        <Field label="Card balance at start">
          <MoneyInput value={p.cardStart} onChange={(v) => setP({ ...p, cardStart: v })} />
        </Field>
        <Field label="Start month">
          <input className="input" type="date" value={p.startMonth} onChange={(e) => setP({ ...p, startMonth: e.target.value })} />
        </Field>
        <Field label="Card interest + fees (% a month)">
          <input className="input num" type="number" step="0.1" value={Math.round(p.cardRate * 1000) / 10} onChange={(e) => setP({ ...p, cardRate: +e.target.value / 100 })} />
        </Field>
        <Field label="Minimum payment">
          <MoneyInput value={p.cardMinPayment} onChange={(v) => setP({ ...p, cardMinPayment: v })} />
        </Field>
        <Field label="December keep-back for January">
          <MoneyInput value={p.decemberKeepBack} onChange={(v) => setP({ ...p, decemberKeepBack: v })} />
        </Field>
        <Field label="Ongoing pen price (every 4 weeks)">
          <MoneyInput value={p.penOngoing?.amount ?? 0} onChange={(v) => setP({ ...p, penOngoing: v ? { amount: v, everyDays: 28, until: p.penOngoing?.until } : null })} />
        </Field>
      </div>
      <h4>Pens</h4>
      <div className="list">
        {p.pens.map((pen, i) => (
          <div key={i} className="li">
            <input className="input" type="date" value={pen.date} aria-label="Pen date" onChange={(e) => setP({ ...p, pens: p.pens.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)) })} />
            <MoneyInput value={pen.amount} aria-label="Pen price" onChange={(v) => setP({ ...p, pens: p.pens.map((x, j) => (j === i ? { ...x, amount: v } : x)) })} />
            <button type="button" className="btn btn-ghost btn-icon" aria-label="Remove pen" onClick={() => setP({ ...p, pens: p.pens.filter((_, j) => j !== i) })}>
              <Icon name="x" />
            </button>
          </div>
        ))}
      </div>
      <button type="button" className="btn btn-secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setP({ ...p, pens: [...p.pens, { date: today(), amount: 0 }] })}>
        <Icon name="plus" />
        Add pen
      </button>
      <button className="btn btn-primary">Save</button>
    </form>
  );
}

function SecuritySection() {
  const settings = useSettings();
  const [pin, setPinText] = useState('');
  const [bio, setBio] = useState(false);
  const toast = useToast();
  useEffect(() => {
    void biometricAvailable().then(setBio);
  }, []);
  if (!settings) return null;
  return (
    <div className="stack">
      <p className="muted">
        The lock keeps the app private if someone picks up your phone. Your data itself is protected by your iPhone's
        encryption and never leaves the device.
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!/^\d{4}$/.test(pin)) return;
          void setPin(pin).then(() => {
            setPinText('');
            toast(settings.pinHash ? 'PIN changed.' : 'PIN set. Moola now locks.');
          });
        }}
      >
        <Field label={settings.pinHash ? 'New 4-digit PIN' : '4-digit PIN'}>
          <input className="input num" type="password" inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="new-password" value={pin} onChange={(e) => setPinText(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <button className="btn btn-primary" disabled={pin.length !== 4}>
          {settings.pinHash ? 'Change PIN' : 'Set PIN'}
        </button>
      </form>
      {settings.pinHash && bio && (
        <SwitchRow
          label="Unlock with Face ID"
          checked={!!settings.webauthnCredentialId}
          onChange={(v) =>
            void (v ? enrolBiometric().then(() => toast('Face ID is on.')).catch((e: Error) => toast(e.message)) : updateSettings({ webauthnCredentialId: undefined }))
          }
        />
      )}
      {settings.pinHash && (
        <>
          <Field label="Lock after the app is in the background for">
            <select className="input" value={settings.lockAfterMinutes} onChange={(e) => void updateSettings({ lockAfterMinutes: +e.target.value })}>
              {[0, 1, 5, 15, 60].map((m) => (
                <option key={m} value={m}>
                  {m === 0 ? 'Immediately' : `${m} minute${m > 1 ? 's' : ''}`}
                </option>
              ))}
            </select>
          </Field>
          <button className="btn btn-danger" onClick={() => void clearLock().then(() => toast('Lock removed.'))}>
            Remove lock
          </button>
        </>
      )}
    </div>
  );
}

/**
 * Pick a budgeting guideline, or none.
 *
 * "None" is a first-class choice, not a fallback: a guideline the user doesn't
 * believe in is worse than no number to compare against, and several of these
 * rules were written for other countries.
 */
function GuidelineSection({ plan }: { plan: PlanData }) {
  const settings = useSettings();
  if (!settings) return null;
  const current = settings.guidelineId;
  return (
    <div className="stack">
      <p className="s13 muted">
        A guideline turns a rand figure into a share of what you earn. Nothing in Moola is blocked or warned because
        your plan sits outside one.
      </p>
      <div className="list">
        <button
          type="button"
          className="li"
          onClick={() => void updateSettings({ guidelineId: undefined })}
          aria-pressed={!current}
        >
          <span className="ic">
            <Icon name={current ? 'circle-help' : 'circle-check'} />
          </span>
          <div className="grow">
            <span className="t">No guideline</span>
            <span className="s">Show the plan on its own terms.</span>
          </div>
        </button>
        {BUILTIN_GUIDELINES.map((g) => (
          <button
            type="button"
            key={g.id}
            className="li"
            onClick={() => void updateSettings({ guidelineId: g.id })}
            aria-pressed={current === g.id}
          >
            <span className="ic">
              <Icon name={current === g.id ? 'circle-check' : 'scale'} />
            </span>
            <div className="grow">
              <span className="t">{g.name}</span>
              <span className="s">{g.description}</span>
              <span className="s13 muted" style={{ marginTop: 4 }}>
                {GUIDED_BLOCKS.filter((b) => g.blockShares[b] != null)
                  .map((b) => `${BLOCK_LABEL[b]} ${Math.round(g.blockShares[b]! * 100)}%`)
                  .join(' · ')}
              </span>
            </div>
          </button>
        ))}
      </div>
      {current && <GuidelineCard plan={plan} guidelineId={current} />}
    </div>
  );
}

/**
 * Switch between the real plan and the Sam Sample demo.
 *
 * The two are separate IndexedDB databases, so this is not a filter that could
 * leak — in demo mode the real plan is not loaded at all. Switching reloads the
 * app, because every open query belongs to the store being left behind.
 */
function DemoSection() {
  const toast = useToast();
  const demo = isDemo();
  return (
    <div className="stack">
      <div className={`callout ${demo ? 's' : 'n'}`}>
        <Icon name={demo ? 'presentation' : 'lock'} />
        <div>
          <b>{demo ? 'You are in demo mode.' : 'You are on your own plan.'}</b>{' '}
          {demo
            ? 'Everything on screen belongs to the fictional Sam Sample. Your own figures are in a separate store and are not loaded.'
            : 'Switch to demo mode to show Moola to someone without your real accounts being anywhere in the app.'}
        </div>
      </div>
      <p className="s13 muted">
        The two modes are separate databases. Nothing you do in the demo touches your plan, and switching back leaves
        the demo exactly as you left it.
      </p>
      <button
        className={`btn ${demo ? 'btn-secondary' : 'btn-primary'}`}
        style={{ alignSelf: 'flex-start' }}
        onClick={() => {
          try {
            setDataMode(demo ? 'personal' : 'demo');
          } catch (err) {
            toast(err instanceof Error ? err.message : 'Could not switch mode.');
          }
        }}
      >
        {demo ? 'Back to my plan' : 'Switch to demo mode'}
      </button>
      {demo && (
        <p className="foot">
          The demo plan is regenerated with fresh dates at build time, so it always has recent cycles to show.
        </p>
      )}
    </div>
  );
}

function AppearanceSection() {
  const settings = useSettings();
  if (!settings) return null;
  return (
    <div className="stack">
      <Segmented
        label="Theme"
        value={settings.theme}
        onChange={(v) => void updateSettings({ theme: v })}
        options={[
          { value: 'system', label: 'Match phone' },
          { value: 'dusk', label: 'Dusk' },
          { value: 'dawn', label: 'Dawn' },
        ]}
      />
      <Link to="/kit" className="btn btn-secondary" style={{ alignSelf: 'flex-start' }}>
        Open the UI kit
      </Link>
    </div>
  );
}

function DataSection() {
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const counts = useLiveQuery(async () => ({ tx: await db.transactions.count(), batches: await db.importBatches.count() }), []);
  const stamp = today();
  return (
    <div className="stack">
      <h4>Encrypted backup</h4>
      <p className="s13 muted">
        Everything on this device ({counts?.tx ?? 0} transactions), encrypted with a passphrase you choose. Keep the
        passphrase somewhere safe: without it the backup can't be opened.
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          void makeEncryptedBackup(pass)
            .then((text) => saveFile(`moola-backup-${stamp}.json`, text))
            .then(() => {
              setPass('');
              toast('Backup ready.');
            })
            .finally(() => setBusy(false));
        }}
      >
        <Field label="Passphrase (at least 10 characters)">
          <input className="input" type="password" autoComplete="new-password" minLength={10} value={pass} onChange={(e) => setPass(e.target.value)} />
        </Field>
        <button className="btn btn-primary" disabled={pass.length < 10 || busy}>
          <Icon name="download" />
          {busy ? 'Encrypting…' : 'Save encrypted backup'}
        </button>
      </form>
      <button
        className="btn btn-secondary"
        onClick={() => {
          if (!window.confirm('The plan file is not encrypted: it shows your balances, debts, income and account identifiers to anyone who opens it. Only share it with yourself (for example AirDrop to your phone). Continue?')) return;
          void loadPlan(undefined, { includeArchived: true }).then((p) => saveFile(`moola-plan-${stamp}.json`, JSON.stringify(p, null, 2)));
        }}
      >
        Export the plan only (not encrypted)
      </button>
      <h4>Restore</h4>
      <RestoreFlow confirmReplace onDone={() => toast('Restored.')} />
      <h4>Delete everything</h4>
      <p className="s13 muted">Removes every account, transaction, rule and setting from this device. This can't be undone.</p>
      <button
        className="btn btn-danger"
        onClick={() => {
          if (window.confirm('Delete all Moola data on this device? Make a backup first if you want to keep it.')) {
            void deleteEverything().then(() => window.location.reload());
          }
        }}
      >
        <Icon name="trash" />
        Delete all data
      </button>
    </div>
  );
}

const BANKS = [
  { value: 'capitec', label: 'Capitec' },
  { value: 'gotyme', label: 'GoTyme' },
  { value: 'absa', label: 'Absa' },
  { value: 'african_bank', label: 'African Bank' },
  { value: 'other', label: 'Other' },
];
const TYPES = [
  { value: 'transactional', label: 'Transactional' },
  { value: 'savings_pot', label: 'Savings pot' },
  { value: 'credit_card', label: 'Credit card' },
  { value: 'notice_savings', label: 'Notice savings' },
];
const ROLES = [
  { value: 'fixed_payments', label: 'Fixed payments' },
  { value: 'spending', label: 'Variable spending' },
  { value: 'sinking_fund', label: 'Sinking fund' },
  { value: 'medication_pocket', label: 'Medication pocket' },
  { value: 'ceremonies', label: 'Ceremonies' },
  { value: 'debt', label: 'Debt' },
  { value: 'buffer', label: 'Buffer' },
  { value: 'goal', label: 'Goal pot' },
  { value: 'unassigned', label: 'Not set yet' },
];
const BLOCKS = [
  { value: 'income', label: 'Income' },
  { value: 'fixed', label: 'Fixed · bills and debit orders' },
  { value: 'variable', label: 'Variable · day-to-day spending' },
  { value: 'sinking', label: 'Sinking · pots for lumpy costs' },
  { value: 'goal', label: 'Goal' },
  { value: 'one_off', label: 'One-off' },
];
const INCOME = [
  { value: 'salary', label: 'Salary' },
  { value: 'allowance', label: 'Allowance' },
  { value: 'bonus', label: 'Bonus' },
  { value: 'raise', label: 'Raise' },
  { value: 'refund', label: 'Refund' },
  { value: 'yaga_sale', label: 'Yaga sale' },
  { value: 'family_transfer', label: 'Family transfer' },
  { value: 'other', label: 'Other' },
];
