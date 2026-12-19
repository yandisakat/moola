import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import { AI_MODEL, aiCategorise, buildAiRequest, parseAiResponse, sanitiseDescription, type AiRow } from './ai';

const rows: AiRow[] = [
  { index: 0, description: 'POS MOZAMBIK MENLYN 1234560000', amount: -41200, date: '2026-10-28' },
  { index: 1, description: 'MYSTERY TRADING CC 076 123 4567', amount: -15000, date: '2026-11-02' },
];

const message = (text: string, stop_reason: Anthropic.Message['stop_reason'] = 'end_turn') =>
  ({ content: [{ type: 'text', text, citations: null }], stop_reason }) as unknown as Anthropic.Message;

describe('sanitiseDescription', () => {
  it('removes account, card and phone numbers', () => {
    expect(sanitiseDescription('PAY 1234560000 REF')).toBe('PAY … REF');
    expect(sanitiseDescription('Sam S (082 123 4567)')).toBe('Sam S (…)');
    expect(sanitiseDescription('KFC 28/10')).toBe('KFC 28/10');
  });
});

describe('buildAiRequest', () => {
  const req = buildAiRequest(rows);

  it('uses Haiku with low effort and a strict JSON schema restricted to known categories', () => {
    expect(req.model).toBe(AI_MODEL);
    expect(req.output_config?.effort).toBe('low');
    const schema = req.output_config?.format?.schema as { properties: { results: { items: { properties: { category: { enum: string[] } } } } } };
    const ids = schema.properties.results.items.properties.category.enum;
    expect(ids).toContain('restaurants');
    expect(ids).not.toContain('transfer');
  });

  it('sends only description, amount and date, with long digit runs removed', () => {
    const content = req.messages[0]!.content as string;
    const json = JSON.parse(content.slice(content.indexOf('['))) as Record<string, unknown>[];
    expect(json).toEqual([
      { index: 0, description: 'POS MOZAMBIK MENLYN …', amount: -412, date: '2026-10-28' },
      { index: 1, description: 'MYSTERY TRADING CC …', amount: -150, date: '2026-11-02' },
    ]);
    expect(content).not.toMatch(/1234560000|123 4567/);
  });
});

describe('parseAiResponse', () => {
  it('keeps valid rows only and clamps confidence', () => {
    const msg = message(
      JSON.stringify({
        results: [
          { index: 0, category: 'restaurants', confidence: 0.74, reason: 'Sit-down chain.' },
          { index: 1, category: 'made-up', confidence: 0.9, reason: '' },
          { index: 9, category: 'groceries', confidence: 0.9, reason: '' },
          { index: 1, category: 'shopping', confidence: 3, reason: 'Probably a shop.' },
        ],
      }),
    );
    expect(parseAiResponse(msg, rows)).toEqual([
      { index: 0, category: 'restaurants', confidence: 0.74, reason: 'Sit-down chain.' },
      { index: 1, category: 'shopping', confidence: 1, reason: 'Probably a shop.' },
    ]);
  });

  it('returns nothing on refusal or bad JSON', () => {
    expect(parseAiResponse(message('{}', 'refusal'), rows)).toEqual([]);
    expect(parseAiResponse(message('not json'), rows)).toEqual([]);
  });
});

describe('aiCategorise', () => {
  it('batches requests and collects suggestions', async () => {
    const create = vi.fn(async (req: ReturnType<typeof buildAiRequest>) => {
      const sent = JSON.parse((req.messages[0]!.content as string).split('JSON):\n')[1]!) as { index: number }[];
      return message(JSON.stringify({ results: sent.map((r) => ({ index: r.index, category: 'groceries', confidence: 0.9, reason: 'x' })) }));
    });
    const many: AiRow[] = Array.from({ length: 85 }, (_, i) => ({ index: i, description: `SHOP ${i}`, amount: -100, date: '2026-11-01' }));
    const res = await aiCategorise(many, { apiKey: 'k', client: { messages: { create } } as never });
    expect(create).toHaveBeenCalledTimes(3);
    expect(res.suggestions).toHaveLength(85);
    expect(res.errors).toEqual([]);
  });

  it('never throws: auth errors stop early with a friendly message', async () => {
    const create = vi.fn(async () => {
      throw new Anthropic.AuthenticationError(401, undefined, 'bad key', new Headers());
    });
    const many: AiRow[] = Array.from({ length: 50 }, (_, i) => ({ index: i, description: 'X', amount: -1, date: '2026-11-01' }));
    const res = await aiCategorise(many, { apiKey: 'k', client: { messages: { create } } as never });
    expect(create).toHaveBeenCalledTimes(1);
    expect(res.errors).toEqual(['The Anthropic API key was rejected. Check it in Settings.']);
  });
});

describe('sanitiseDescription privacy', () => {
  it('drops names after to/from and long numbers', () => {
    expect(sanitiseDescription('PAYSHAP PAYMENT TO JOHN SMITH 0761234567')).toBe('PAYSHAP PAYMENT TO …');
    expect(sanitiseDescription('POS PURCHASE SPUR MENLYN 28/10')).toBe('POS PURCHASE SPUR MENLYN 28/10');
  });
});
