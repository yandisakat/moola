import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type DragEvent } from 'react';
import { Link } from 'react-router';
import { db } from '../db/db';
import { getSettings, loadPlan } from '../db/repo';
import { fmtRange, today as todayOf } from '../domain/dates';
import { newId } from '../domain/id';
import { formatRand } from '../domain/money';
import type { CsvTemplate, ID, ParsedStatement, RawAccount } from '../domain/types';
import { parseStatementFile, type FileParseResult } from '../import/detect';
import { parseCsvWithTemplate, type CsvSniff } from '../import/parsers/csv';
import { processStatements, resolveAccount, rowsForAi, type ImportOutcome } from '../import/pipeline';
import { BackBar, Chip, Field } from '../ui/components';
import { Icon } from '../ui/Icon';

type Step =
  | { kind: 'pick' }
  | { kind: 'working'; label: string; done: number; total: number }
  | { kind: 'password'; file: File; reason: 'needed' | 'incorrect'; queue: File[] }
  | { kind: 'mapping'; result: Extract<FileParseResult, { kind: 'needs_mapping' }>; queue: File[] }
  | { kind: 'account'; statement: ParsedStatement; queue: File[] }
  | { kind: 'summary'; outcome: ImportOutcome; ai?: { asked: number; errors: string[] } };

/**
 * Import (spec §3, §6 screen 7): pick or drop statements, then a progress
 * view, then the summary, then the Review queue. Files are read on-device and
 * never uploaded anywhere.
 */
export function Import() {
  const [step, setStep] = useState<Step>({ kind: 'pick' });
  const [parsed, setParsed] = useState<ParsedStatement[]>([]);
  const [accountMap, setAccountMap] = useState<Map<ParsedStatement, ID>>(new Map());
  const [notes, setNotes] = useState<string[]>([]);
  const [over, setOver] = useState(false);

  /** Any failure lands back on the pick screen with the reason, never a stuck spinner. */
  function run(...args: Parameters<typeof runQueue>) {
    return runQueue(...args).catch((err: unknown) => {
      setNotes((n) => [...n, `Import stopped: ${err instanceof Error ? err.message : String(err)}. Nothing was saved.`]);
      setStep({ kind: 'pick' });
    });
  }

  /**
   * Work through the queue one file at a time; pauses for passwords, CSV mapping or an account pick.
   * `justParsed` is a statement that came back from the mapping step and still needs its account checked.
   */
  async function runQueue(queue: File[], acc: ParsedStatement[], map: Map<ParsedStatement, ID>, password?: string, justParsed?: ParsedStatement) {
    const settings = await getSettings();
    const templates = await db.csvTemplates.toArray();
    const accounts = await db.accounts.toArray();
    const total = queue.length + acc.length;
    if (justParsed && !resolveAccount(justParsed.account, accounts) && !map.has(justParsed)) {
      setParsed(acc);
      return setStep({ kind: 'account', statement: justParsed, queue });
    }
    while (queue.length) {
      const file = queue[0]!;
      setStep({ kind: 'working', label: `Reading ${file.name}`, done: acc.length, total });
      const result = await parseStatementFile({ name: file.name, bytes: await file.arrayBuffer() }, { password, csvTemplates: templates });
      password = undefined;
      if (result.kind === 'needs_password') return setStep({ kind: 'password', file, reason: result.reason, queue });
      if (result.kind === 'needs_mapping') return setStep({ kind: 'mapping', result, queue: queue.slice(1) });
      queue = queue.slice(1);
      if (result.kind === 'parsed') {
        acc = [...acc, result.statement];
        if (!resolveAccount(result.statement.account, accounts) && !map.has(result.statement)) {
          setParsed(acc);
          return setStep({ kind: 'account', statement: result.statement, queue });
        }
      } else {
        setNotes((n) => [...n, `${result.fileName}: ${result.message}`]);
      }
    }
    setParsed(acc);
    if (!acc.length) return setStep({ kind: 'pick' });
    await finish(acc, map, settings.aiCategorisation ? settings.anthropicApiKey : undefined);
  }

  async function finish(statements: ParsedStatement[], map: Map<ParsedStatement, ID>, apiKey?: string) {
    setStep({ kind: 'working', label: 'Checking balances and pairing transfers', done: statements.length, total: statements.length });
    const plan = await loadPlan();
    const existing = await db.transactions.toArray();
    const outcome = processStatements(statements, {
      accounts: plan.accounts,
      existing,
      userRules: plan.merchantRules,
      scheduled: plan.scheduled,
      now: todayOf(),
      accountFor: (raw, st) => map.get(st) ?? resolveAccount(raw, plan.accounts),
    });

    let ai: { asked: number; errors: string[] } | undefined;
    const askAi = rowsForAi(outcome);
    if (apiKey && askAi.length) {
      setStep({ kind: 'working', label: `Asking Claude about ${askAi.length} unfamiliar merchants`, done: statements.length, total: statements.length });
      // Loaded on demand so the SDK isn't in the main bundle.
      const { aiCategorise } = await import('../import/ai');
      const res = await aiCategorise(
        askAi.map((t, index) => ({ index, description: t.descriptionRaw, amount: t.amount, date: t.date })),
        { apiKey },
      );
      for (const s of res.suggestions) {
        const t = askAi[s.index];
        if (!t) continue;
        Object.assign(t, { categoryId: s.category, confidence: s.confidence, categorisedBy: 'ai', aiReason: s.reason, needsReview: s.confidence < 0.8 });
      }
      ai = { asked: askAi.length, errors: res.errors };
    }

    for (const raw of outcome.summary.unmatchedAccounts) {
      setNotes((n) => [...n, `Skipped a ${raw.name} statement: it doesn't match any of your accounts. Add the account in Settings, then import it again.`]);
    }
    await db.transaction('rw', [db.transactions, db.importBatches, db.accounts], async () => {
      await db.transactions.bulkDelete(outcome.replacedManualIds);
      await db.transactions.bulkPut(outcome.updatedExisting);
      await db.transactions.bulkAdd(outcome.transactions);
      await db.importBatches.bulkAdd(outcome.batches);
      for (const b of outcome.accountBalances) {
        const a = await db.accounts.get(b.accountId);
        if (a && (!a.balanceDate || b.date >= a.balanceDate)) await db.accounts.put({ ...a, balance: b.balance, balanceDate: b.date });
      }
    });
    setStep({ kind: 'summary', outcome, ai });
  }

  const start = (files: File[]) => {
    setNotes([]);
    setParsed([]);
    setAccountMap(new Map());
    if (files.length) void run(files, [], new Map());
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    start([...e.dataTransfer.files]);
  };

  return (
    <div className="scr">
      <BackBar to="/" label="Home" />
      {step.kind === 'pick' && (
        <>
          <h1 style={{ fontSize: 34, lineHeight: 1.1 }}>Import statements</h1>
          <label
            className={`drop${over ? ' over' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={onDrop}
          >
            <span className="ic s" style={{ width: 52, height: 52 }}>
              <Icon name="file-up" />
            </span>
            <b>Choose statements</b>
            <span className="s13 muted">Capitec or GoTyme PDF, or a CSV / OFX export from any bank. Several at once is fine.</span>
            <input className="sr-only" type="file" multiple accept=".pdf,.csv,.tsv,.txt,.ofx,.qfx,application/pdf,text/csv" onChange={(e) => start([...(e.target.files ?? [])])} />
          </label>
          <p className="s13 muted">
            Statements are read on this phone. Nothing is uploaded. On iPhone, save the statement PDF from your email to Files, then choose it here.
          </p>
          {notes.map((n) => (
            <p key={n} className="error">
              {n}
            </p>
          ))}
          <Link to="/import/review" className="btn btn-secondary">
            Open the Review queue
          </Link>
        </>
      )}
      {step.kind === 'working' && (
        <div className="stack" role="status" aria-live="polite">
          <h1 style={{ fontSize: 30 }}>Working…</h1>
          <p className="muted">{step.label}</p>
          <div className="progress">
            <i style={{ width: `${Math.max(8, (step.done / Math.max(1, step.total)) * 100)}%` }} />
          </div>
        </div>
      )}
      {step.kind === 'password' && (
        <PasswordStep
          name={step.file.name}
          reason={step.reason}
          onSubmit={(pw) => void run(step.queue, parsed, accountMap, pw)}
          onSkip={() => void run(step.queue.slice(1), parsed, accountMap)}
        />
      )}
      {step.kind === 'mapping' && (
        <MappingStep
          result={step.result}
          onDone={(statement) => {
            const acc = [...parsed, statement];
            setParsed(acc);
            void run(step.queue, acc, accountMap, undefined, statement);
          }}
          onSkip={() => void run(step.queue, parsed, accountMap)}
        />
      )}
      {step.kind === 'account' && (
        <AccountStep
          raw={step.statement.account}
          onPick={(id) => {
            const map = new Map(accountMap).set(step.statement, id);
            setAccountMap(map);
            void run(step.queue, parsed, map);
          }}
        />
      )}
      {step.kind === 'summary' && <Summary outcome={step.outcome} statements={parsed} ai={step.ai} notes={notes} onAgain={() => setStep({ kind: 'pick' })} />}
    </div>
  );
}

function PasswordStep({ name, reason, onSubmit, onSkip }: { name: string; reason: 'needed' | 'incorrect'; onSubmit: (pw: string) => void; onSkip: () => void }) {
  const [pw, setPw] = useState('');
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(pw);
      }}
    >
      <h1 style={{ fontSize: 30 }}>This statement is locked</h1>
      <p className="muted">
        {name} needs its password{reason === 'incorrect' ? '. That one didn’t work.' : ' (often your ID number).'} It’s used once to open the file and isn’t stored.
      </p>
      <Field label="Statement password">
        <input className="input" type="password" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
      </Field>
      <div className="row">
        <button type="button" className="btn btn-secondary" onClick={onSkip}>
          Skip this file
        </button>
        <button className="btn btn-primary" style={{ flex: 1 }} disabled={!pw}>
          Open
        </button>
      </div>
    </form>
  );
}

function AccountStep({ raw, onPick }: { raw: RawAccount; onPick: (id: ID) => void }) {
  const accounts = useLiveQuery(async () => (await db.accounts.toArray()).filter((x) => !x.archived), []);
  const [id, setId] = useState('');
  return (
    <div className="stack">
      <h1 style={{ fontSize: 30 }}>Which account is this?</h1>
      <p className="muted">
        The statement says “{raw.name}”{raw.accountNumberLast4 ? ` ending ${raw.accountNumberLast4}` : ''}. Pick the matching account. Add the last 4 digits to that account in Settings to skip this next time.
      </p>
      <Field label="Account">
        <select className="input" value={id} onChange={(e) => setId(e.target.value)}>
          <option value="">Choose…</option>
          {accounts?.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </Field>
      <button className="btn btn-primary" disabled={!id} onClick={() => onPick(id)}>
        Continue
      </button>
    </div>
  );
}

const DATE_FORMATS: CsvTemplate['dateFormat'][] = ['YYYY-MM-DD', 'DD/MM/YYYY', 'DD MMM YYYY', 'YYYYMMDD', 'MM/DD/YYYY'];

/** Generic column mapping, saved as a reusable template per bank (spec §3 CSV fallback). */
function MappingStep({ result, onDone, onSkip }: { result: { fileName: string; text: string; sniff: CsvSniff; bank: string | null }; onDone: (s: ParsedStatement) => void; onSkip: () => void }) {
  const { sniff } = result;
  const [t, setT] = useState<CsvTemplate>(() => ({
    id: newId(),
    name: result.fileName.replace(/\.[^.]+$/, ''),
    bank: (result.bank as CsvTemplate['bank']) ?? 'other',
    delimiter: sniff.delimiter,
    skipRows: sniff.headerRow + 1,
    dateColumn: 0,
    descriptionColumn: 1,
    dateFormat: 'YYYY-MM-DD',
    ...sniff.guess,
  }));
  const [error, setError] = useState('');
  const cols = sniff.columns.map((c, i) => ({ value: i, label: c || `Column ${i + 1}` }));
  const colSelect = (key: keyof CsvTemplate, label: string, optional = true) => (
    <Field label={label}>
      <select className="input" value={(t[key] as number | undefined) ?? ''} onChange={(e) => setT({ ...t, [key]: e.target.value === '' ? undefined : Number(e.target.value) })}>
        {optional && <option value="">Not in this file</option>}
        {cols.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    </Field>
  );
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        setError('');
        if (t.amountColumn == null && t.moneyInColumn == null && t.moneyOutColumn == null) return setError('Map an amount column, or money in and money out.');
        try {
          const statement = parseCsvWithTemplate(result.text, t, { bank: t.bank, name: t.name });
          if (!statement.rows.length) return setError('No rows came out with this mapping. Check the date format and columns.');
          void db.csvTemplates.put(t).then(() => onDone({ ...statement, fileName: result.fileName }));
        } catch (err) {
          setError((err as Error).message);
        }
      }}
    >
      <h1 style={{ fontSize: 30 }}>Match the columns</h1>
      <p className="muted">Do this once per bank. Moola remembers it for next time.</p>
      <div style={{ overflowX: 'auto' }}>
        <table className="table">
          <thead>
            <tr>
              {sniff.columns.map((c, i) => (
                <th key={i} style={{ textAlign: 'left' }}>
                  {c || i + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sniff.sampleRows.slice(0, 3).map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j} style={{ textAlign: 'left' }}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="fields">
        <Field label="Bank">
          <select className="input" value={t.bank} onChange={(e) => setT({ ...t, bank: e.target.value as CsvTemplate['bank'] })}>
            <option value="absa">Absa</option>
            <option value="african_bank">African Bank</option>
            <option value="capitec">Capitec</option>
            <option value="gotyme">GoTyme</option>
            <option value="other">Other</option>
          </select>
        </Field>
        {colSelect('dateColumn', 'Date', false)}
        <Field label="Date format">
          <select className="input" value={t.dateFormat} onChange={(e) => setT({ ...t, dateFormat: e.target.value as CsvTemplate['dateFormat'] })}>
            {DATE_FORMATS.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </Field>
        {colSelect('descriptionColumn', 'Description', false)}
        {colSelect('amountColumn', 'Amount (+ in / − out)')}
        {colSelect('moneyInColumn', 'Money in')}
        {colSelect('moneyOutColumn', 'Money out')}
        {colSelect('balanceColumn', 'Balance')}
        {colSelect('feeColumn', 'Fees')}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button type="button" className="btn btn-secondary" onClick={onSkip}>
          Skip this file
        </button>
        <button className="btn btn-primary" style={{ flex: 1 }}>
          Import
        </button>
      </div>
    </form>
  );
}

function Summary({ outcome, statements, ai, notes, onAgain }: { outcome: ImportOutcome; statements: ParsedStatement[]; ai?: { asked: number; errors: string[] }; notes: string[]; onAgain: () => void }) {
  const allOk = outcome.validations.every((v) => v.validation.ok);
  const s = outcome.summary;
  const n = outcome.batches.length;
  const words = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];
  return (
    <>
      <h1 style={{ fontSize: 34, lineHeight: 1.1 }}>
        {words[n] ?? n} statement{n === 1 ? '' : 's'} in. {allOk ? 'The numbers add up.' : 'Some numbers need a look.'}
      </h1>
      {outcome.batches.map((b) => {
        const v = outcome.validations.find((x) => x.batchId === b.id);
        const st = statements.find((x) => x.fileName === b.fileName);
        const account = st?.account.name ?? b.fileName;
        return (
          <div key={b.id} className="file">
            <div className="fh">
              <span className={`ic ${v?.validation.ok ? 's' : 'a'}`}>
                <Icon name={v?.validation.ok ? 'file-check' : 'circle-alert'} />
              </span>
              <div className="grow">
                <div className="b">{account}</div>
                <div className="s13 muted">
                  {fmtRange(b.periodFrom, b.periodTo)} · {b.fileName.split('.').pop()?.toUpperCase()}
                </div>
              </div>
              {v?.validation.ok ? <Chip tone="on">Balances check out</Chip> : <Chip tone="slight">Check {v?.validation.mismatches.length} rows</Chip>}
            </div>
            <div className="kv">
              <span>Opening</span>
              <span>{formatRand(b.opening, { cents: true })}</span>
              <span>Money in</span>
              <span>{formatRand(b.moneyIn, { cents: true })}</span>
              <span>Money out</span>
              <span>{formatRand(b.moneyOut, { cents: true })}</span>
              <span>Fees</span>
              <span>{formatRand(b.fees, { cents: true })}</span>
              <span>Closing</span>
              <span>{formatRand(b.closing, { cents: true })}</span>
            </div>
            {v && !v.validation.ok && (
              <ul className="s13" style={{ margin: 0, paddingLeft: 18 }}>
                {v.validation.mismatches.slice(0, 5).map((mm) => (
                  <li key={mm.sourceRow}>
                    Row {mm.sourceRow} ({mm.description}): expected {formatRand(mm.expected, { cents: true })}, statement says {formatRand(mm.actual, { cents: true })}
                  </li>
                ))}
              </ul>
            )}
            {v && v.duplicates > 0 && <span className="s13 muted">{v.duplicates} rows were already imported and were skipped.</span>}
          </div>
        );
      })}
      <div className="stats">
        <div className="stat">
          <b className="num">{s.transactions}</b>
          <span>transactions</span>
        </div>
        <div className="stat">
          <b className="num">{s.transfersPaired}</b>
          <span>transfers paired</span>
        </div>
        <div className="stat">
          <b className="num">{s.debitOrdersMatched}</b>
          <span>debit orders matched{s.bounced ? `, ${s.bounced} bounced` : ''}</span>
        </div>
        <div className="stat">
          <b className="num">{s.newDebitOrders}</b>
          <span>new debit orders</span>
        </div>
      </div>
      {ai && (
        <p className="s13 muted">
          Asked Claude about {ai.asked} merchants.{ai.errors.length ? ` ${ai.errors[0]}` : ''}
        </p>
      )}
      {notes.map((n) => (
        <p key={n} className="error">
          {n}
        </p>
      ))}
      {s.toReview > 0 ? (
        <Link to="/import/review" className="btn btn-primary btn-block">
          Review {s.toReview} item{s.toReview === 1 ? '' : 's'}
        </Link>
      ) : (
        <Link to="/" className="btn btn-primary btn-block">
          Done
        </Link>
      )}
      <button className="btn btn-secondary" onClick={onAgain}>
        Add another statement
      </button>
    </>
  );
}
