import { useState, type ReactNode } from 'react';
import { newId } from '../domain/id';
import { Field, Sheet, Toggle } from './components';
import { Icon } from './Icon';
import { MoneyInput } from './MoneyInput';
import { useToast } from './toast';

export type FieldSpec<T> = {
  key: keyof T & string;
  label: string;
  type: 'text' | 'money' | 'number' | 'date' | 'select' | 'percent' | 'bool' | 'tags';
  options?: { value: string; label: string }[];
  full?: boolean;
  optional?: boolean;
};

/**
 * Generic list + edit sheet for a plan table (accounts, budget lines, goals…).
 * Keeps Settings small: each section is a field spec, not a bespoke form.
 */
export function EntityEditor<T extends { id: string }>({
  table,
  rows,
  fields,
  title,
  blank,
  primary,
  secondary,
  right,
  icon,
}: {
  table: { put(row: T): Promise<unknown>; delete(id: string): Promise<void> };
  rows: T[];
  fields: FieldSpec<T>[];
  title: string;
  blank: () => Omit<T, 'id'>;
  primary: (r: T) => ReactNode;
  secondary?: (r: T) => ReactNode;
  right?: (r: T) => ReactNode;
  icon?: (r: T) => string;
}) {
  const [editing, setEditing] = useState<T | null>(null);
  const [isNew, setIsNew] = useState(false);
  const toast = useToast();

  const save = async () => {
    if (!editing) return;
    await table.put(editing);
    setEditing(null);
    toast(isNew ? `${title} added.` : `${title} saved.`);
  };

  const remove = async () => {
    if (!editing) return;
    const deleted = editing;
    await table.delete(deleted.id);
    setEditing(null);
    toast(`${title} removed.`, { label: 'Undo', run: () => void table.put(deleted) });
  };

  return (
    <div className="stack">
      <div className="list">
        {rows.map((r) => (
          <button
            key={r.id}
            className="li"
            onClick={() => {
              setIsNew(false);
              setEditing(structuredClone(r));
            }}
          >
            {icon && (
              <span className="ic">
                <Icon name={icon(r)} />
              </span>
            )}
            <div className="grow">
              <span className="t">{primary(r)}</span>
              {secondary && <span className="s">{secondary(r)}</span>}
            </div>
            {right && <div className="r">{right(r)}</div>}
            <Icon name="chevron-right" width={18} />
          </button>
        ))}
        {rows.length === 0 && <div className="li muted">Nothing here yet.</div>}
      </div>
      <button
        className="btn btn-secondary"
        style={{ alignSelf: 'flex-start' }}
        onClick={() => {
          setIsNew(true);
          setEditing({ ...blank(), id: newId() } as T);
        }}
      >
        <Icon name="plus" />
        Add {title.toLowerCase()}
      </button>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={isNew ? `New ${title.toLowerCase()}` : `Edit ${title.toLowerCase()}`}>
        {editing && (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div className="fields">
              {fields.map((f) => (
                <FieldInput key={f.key} spec={f} value={editing[f.key]} onChange={(v) => setEditing({ ...editing, [f.key]: v })} />
              ))}
            </div>
            <div className="row">
              {!isNew && (
                <button type="button" className="btn btn-danger" onClick={() => void remove()}>
                  <Icon name="trash" />
                  Remove
                </button>
              )}
              <button className="btn btn-primary" style={{ flex: 1 }}>
                Save
              </button>
            </div>
          </form>
        )}
      </Sheet>
    </div>
  );
}

function FieldInput<T>({ spec, value, onChange }: { spec: FieldSpec<T>; value: unknown; onChange: (v: unknown) => void }) {
  const full = spec.full || spec.type === 'text' || spec.type === 'tags';
  switch (spec.type) {
    case 'money':
      return (
        <Field label={spec.label} full={spec.full}>
          <MoneyInput value={(value as number) ?? 0} onChange={onChange} allowNegative />
        </Field>
      );
    case 'number':
      return (
        <Field label={spec.label} full={spec.full}>
          <input className="input num" inputMode="numeric" type="number" value={(value as number | undefined) ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
        </Field>
      );
    case 'percent':
      return (
        <Field label={spec.label} full={spec.full}>
          <input className="input num" inputMode="decimal" type="number" step="0.1" value={value == null ? '' : Math.round((value as number) * 1000) / 10} onChange={(e) => onChange(Number(e.target.value) / 100)} />
        </Field>
      );
    case 'date':
      return (
        <Field label={spec.label} full={spec.full}>
          <input className="input" type="date" value={(value as string | undefined) ?? ''} onChange={(e) => onChange(e.target.value || undefined)} />
        </Field>
      );
    case 'select':
      return (
        <Field label={spec.label} full={spec.full}>
          <select className="input" value={(value as string | undefined) ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
            {spec.optional && <option value="">None</option>}
            {spec.options?.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
      );
    case 'bool':
      return (
        <div className="field full">
          <div className="sw">
            <span className="b">{spec.label}</span>
            <Toggle checked={!!value} onChange={onChange} label={spec.label} />
          </div>
        </div>
      );
    case 'tags':
      return (
        <Field label={`${spec.label} (comma separated)`} full>
          <input className="input" value={((value as string[] | undefined) ?? []).join(', ')} onChange={(e) => onChange(e.target.value.split(',').map((s) => s.trim()).filter(Boolean))} />
        </Field>
      );
    default:
      return (
        <Field label={spec.label} full={full}>
          <input className="input" value={(value as string | undefined) ?? ''} onChange={(e) => onChange(e.target.value)} required={!spec.optional} />
        </Field>
      );
  }
}
