import { useState } from 'react';
import { formatRand, parseAmount } from '../domain/money';
import type { Cents } from '../domain/types';

/** Rand input that shows `R1,450` and yields cents. Uses the decimal keypad on iOS. */
export function MoneyInput({
  value,
  onChange,
  id,
  allowNegative,
  ...rest
}: {
  value: Cents;
  onChange: (v: Cents) => void;
  id?: string;
  allowNegative?: boolean;
  'aria-label'?: string;
}) {
  const [text, setText] = useState(() => formatRand(value, { cents: 'auto' }));
  const [focused, setFocused] = useState(false);
  const shown = focused ? text : formatRand(value, { cents: 'auto' });
  return (
    <input
      id={id}
      className="input num"
      inputMode="decimal"
      autoComplete="off"
      value={shown}
      onFocus={() => {
        setFocused(true);
        setText(value === 0 ? '' : (value / 100).toString());
      }}
      onBlur={() => setFocused(false)}
      onChange={(e) => {
        setText(e.target.value);
        // parseAmount handles both 1,250.00 and a comma decimal (12,50), which the SA iOS keypad types.
        const raw = e.target.value.trim();
        const v = parseAmount(/^\d+,\d$/.test(raw) ? raw.replace(',', '.') : raw);
        if (v !== null) onChange(allowNegative ? v : Math.abs(v));
        else if (e.target.value.trim() === '') onChange(0);
      }}
      {...rest}
    />
  );
}
