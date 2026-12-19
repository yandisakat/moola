import { describe, expect, it } from 'vitest';
import { categorise, extractMerchant, ruleFromCorrection } from './categorise';

const out = (d: string, amount = -10000) => categorise({ descriptionRaw: d, amount });

describe('categorise', () => {
  it.each([
    ['POS Purchase KFC MENLYN', 'takeaways'],
    ['Card Purchase: Mr D Food 0123456', 'takeaways'],
    ['POS Purchase SPUR STEAK RANCH', 'restaurants'],
    ['MOZAMBIK MENLYN', 'restaurants'],
    ['Mugg & Bean Brooklyn', 'restaurants'],
    ['ENGEN LYNNWOOD', 'fuel'],
    ['Woolworths Food Menlyn', 'groceries'],
    ['PNP FAMILY GARSFONTEIN', 'groceries'],
    ['VODACOM PREPAID AIRTIME', 'airtime'],
    ['PAYJUSTNOW', 'bnpl'],
    ['Payflex*Takealot', 'bnpl'],
  ])('%s → %s', (d, cat) => {
    const g = out(d);
    expect(g.categoryId).toBe(cat);
    expect(g.by).toBe('builtin');
    expect(g.confidence).toBeGreaterThanOrEqual(0.8);
  });

  it('sends pharmacies to review with a split prompt', () => {
    const g = out('CLICKS MENLYN');
    expect(g).toMatchObject({ categoryId: 'pharmacy', suggestSplit: true });
    expect(g.confidence).toBeLessThan(0.8);
  });

  it('runs user rules first', () => {
    const g = categorise({ descriptionRaw: 'MOZAMBIK MENLYN', amount: -41200 }, { userRules: [{ id: 'u', pattern: 'mozambik', plain: true, categoryId: 'takeaways' }] });
    expect(g).toMatchObject({ categoryId: 'takeaways', by: 'user', confidence: 1 });
  });

  it('treats money in from a shop as a refund and unknown money in as other income', () => {
    expect(categorise({ descriptionRaw: 'WOOLWORTHS REFUND', amount: 5000 }).categoryId).toBe('refund');
    expect(categorise({ descriptionRaw: 'J SAMPLE', amount: 450000 })).toMatchObject({ categoryId: 'income-other', by: 'none' });
    expect(categorise({ descriptionRaw: 'SALARY ACME', amount: 3750000 }).categoryId).toBe('salary');
  });

  it('leaves unknown spending uncategorised with zero confidence', () => {
    expect(out('MYSTERY TRADING CC')).toMatchObject({ categoryId: 'uncategorised', confidence: 0, by: 'none' });
  });
});

describe('extractMerchant', () => {
  it.each([
    ['POS Purchase MOZAMBIK MENLYN 28/10 Card ****1234', 'Mozambik Menlyn'],
    ['Card Purchase: Woolworths Food Menlyn Pretoria ZA', 'Woolworths Food Menlyn Pretoria'],
    ['Debit Order: KING PRICE', 'King Price'],
    ['KFC MENLYN', 'KFC Menlyn'],
  ])('%s → %s', (raw, m) => expect(extractMerchant(raw)).toBe(m));
});

describe('ruleFromCorrection', () => {
  it('builds a merchant rule that matches other branches', () => {
    const rule = ruleFromCorrection({ descriptionRaw: 'POS Purchase MOZAMBIK MENLYN 28/10' }, 'restaurants');
    expect(rule).toMatchObject({ categoryId: 'restaurants', createdFrom: 'user' });
    expect(categorise({ descriptionRaw: 'MOZAMBIK MENLYN 02/11', amount: -100 }, { userRules: [rule] }).by).toBe('user');
  });
});
