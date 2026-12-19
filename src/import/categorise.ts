import { BUILTIN_RULES } from '../domain/categories';
import { newId } from '../domain/id';
import type { ID, MerchantRule, Transaction } from '../domain/types';

export interface CategoryGuess {
  categoryId: ID;
  /** 0–1. Below 0.8 goes to the Review queue (spec §3 step 6.4). */
  confidence: number;
  by: 'user' | 'builtin' | 'none';
  merchant?: string;
  isTransfer?: boolean;
  /** Pharmacies often mix medication and toiletries: prompt the user to split. */
  suggestSplit?: boolean;
  ruleId?: ID;
}

const PREFIXES =
  /^(?:(?:recurring )?(?:pos|card|online|debit card|cheque card|visa|mastercard)\s+)?(?:purchase|payment|pmt|debit order|debit|d\/o|withdrawal|prepaid|send money|payshap payment|immediate payment|eft|int\.? ?pmt)\s*[:\-–]?\s*/i;

/** Pull a readable merchant name out of a raw bank description. */
export function extractMerchant(raw: string): string {
  let s = raw.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3; i++) s = s.replace(PREFIXES, '');
  s = s
    .replace(/\b\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?\b.*$/, '') // trailing dates and whatever follows
    .replace(/\b(?:\d{4,}|x{2,}\d+|\*+\d+)\b/gi, '') // card / reference numbers
    .replace(/\b(?:ZA|ZAF|RSA|SOUTH AFRICA|PTY|LTD)\b/gi, '')
    .replace(/[*#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return raw.trim();
  return s
    .toLowerCase()
    .split(' ')
    .map((w) => (w.length <= 3 && /^(kfc|mcd|bp|pnp|flm|mtn|dis|ok|rj|sa)$/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function ruleMatches(rule: MerchantRule, description: string): boolean {
  if (rule.plain) return description.toLowerCase().includes(rule.pattern.toLowerCase());
  try {
    return new RegExp(rule.pattern, 'i').test(description);
  } catch {
    return false;
  }
}

/** Generic words that hint at a category but aren't sure enough to skip review. */
const GENERIC_PATTERNS = new Set(['CAFE', 'RESTAURANT', 'BISTRO', 'GRILL', 'VIRGIN ACTIVE|PLANET FITNESS|GYM', 'AIRTIME', 'MTN']);
const SPEND_TO_REFUND = new Set(['groceries', 'restaurants', 'takeaways', 'fuel', 'pharmacy', 'shopping', 'toiletries', 'clothes']);

/** User rules first, then the built-in SA merchant rules (spec §3 step 6). */
export function categorise(
  tx: Pick<Transaction, 'descriptionRaw' | 'amount'>,
  rules: { userRules?: MerchantRule[]; builtinRules?: MerchantRule[] } = {},
): CategoryGuess {
  const desc = tx.descriptionRaw;
  const merchant = extractMerchant(desc);
  for (const rule of rules.userRules ?? []) {
    if (ruleMatches(rule, desc)) {
      return { categoryId: rule.categoryId, confidence: 1, by: 'user', merchant: rule.merchant ?? merchant, ruleId: rule.id, ...(rule.isTransfer ? { isTransfer: true } : {}) };
    }
  }
  for (const rule of rules.builtinRules ?? BUILTIN_RULES) {
    if (!ruleMatches(rule, desc)) continue;
    let categoryId = rule.categoryId;
    let confidence = GENERIC_PATTERNS.has(rule.pattern) ? 0.7 : 0.9;
    if (tx.amount > 0 && categoryId !== 'salary') {
      // Money in from a shop is a refund; money in matching anything else is unusual.
      if (SPEND_TO_REFUND.has(categoryId)) categoryId = 'refund';
      else continue;
    }
    if (tx.amount < 0 && categoryId === 'salary') continue;
    const suggestSplit = categoryId === 'pharmacy';
    if (suggestSplit) confidence = 0.75;
    return { categoryId, confidence, by: 'builtin', merchant, ruleId: rule.id, ...(suggestSplit ? { suggestSplit } : {}) };
  }
  if (tx.amount > 0) return { categoryId: 'income-other', confidence: 0.5, by: 'none', merchant };
  return { categoryId: 'uncategorised', confidence: 0, by: 'none', merchant };
}

/**
 * Turn a Review-queue correction into a rule ("always do this").
 * Matches on the cleaned merchant name, so "MOZAMBIK MENLYN 28/10" covers every Mozambik.
 */
export function ruleFromCorrection(tx: Pick<Transaction, 'descriptionRaw' | 'merchant'>, categoryId: ID, opts: { isTransfer?: boolean } = {}): MerchantRule {
  const merchant = tx.merchant ?? extractMerchant(tx.descriptionRaw);
  const key = merchant.split(' ').slice(0, 2).join(' ');
  return {
    id: newId('rule_'),
    pattern: `\\b${escapeRe(key)}`,
    categoryId,
    merchant,
    createdFrom: 'user',
    ...(opts.isTransfer ? { isTransfer: true } : {}),
  };
}
