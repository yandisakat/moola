import Anthropic from '@anthropic-ai/sdk';
import type { MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/messages/messages';
import { CATEGORIES } from '../domain/categories';
import type { Cents, Category, ID, ISODate } from '../domain/types';

/**
 * Claude categorisation for merchants the rules don't know (spec §3 step 6.3).
 * Privacy (spec §9): only description, amount and date are sent; long digit
 * runs (account, card and phone numbers) are removed first. The user's own API
 * key is used from the browser and is stored on the device only.
 */

export const AI_MODEL = 'claude-haiku-5-5';
export const AI_BATCH_SIZE = 40;

export interface AiRow {
  /** Caller's index, echoed back. */
  index: number;
  description: string;
  amount: Cents;
  date: ISODate;
}

export interface AiSuggestion {
  index: number;
  category: ID;
  confidence: number;
  reason: string;
}

export interface AiResult {
  suggestions: AiSuggestion[];
  errors: string[];
}

/**
 * Remove what could identify a person: runs of 6+ digits (account, card or phone
 * numbers) and whatever follows "to", "from" or "by" (usually a person's name in
 * payments and transfers).
 */
export function sanitiseDescription(s: string): string {
  return s
    .replace(/\+?\d(?:[\s-]?\d){5,}/g, '…')
    .replace(/\b(to|from|by|for)\b[\s:,-]+.*$/i, '$1 …')
    .replace(/\s+/g, ' ')
    .trim();
}

const SPEND_CATEGORIES = (cats: Category[]) => cats.filter((c) => c.id !== 'transfer');

const SYSTEM = `You categorise South African bank transactions for a personal budget.
Each row has a description from a bank statement, an amount in rands (negative is money out) and a date.
Pick the single best category id from the list. Know local chains: e.g. Spur, Mugg & Bean and Mozambik are sit-down restaurants; KFC, Steers and Mr D are takeaways; Clicks and Dis-Chem are pharmacies; PayJustNow, Payflex and Happy Pay are BNPL.
Keep Restaurants and Takeaways separate. Use "uncategorised" if you genuinely can't tell.
confidence is your probability (0 to 1) that the category is right. reason is one short plain-English sentence.`;

/** Build the Messages API request for one batch of rows. */
export function buildAiRequest(rows: AiRow[], categories: Category[] = CATEGORIES): MessageCreateParamsNonStreaming {
  const cats = SPEND_CATEGORIES(categories);
  const list = cats.map((c) => `${c.id}: ${c.name} (${c.group})`).join('\n');
  const payload = rows.map((r) => ({
    index: r.index,
    description: sanitiseDescription(r.description),
    amount: r.amount / 100,
    date: r.date,
  }));
  return {
    model: AI_MODEL,
    max_tokens: 8000,
    system: SYSTEM,
    output_config: {
      effort: 'low',
      format: {
        type: 'json_schema',
        schema: {
          type: 'object',
          properties: {
            results: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  index: { type: 'integer' },
                  category: { type: 'string', enum: cats.map((c) => c.id) },
                  confidence: { type: 'number' },
                  reason: { type: 'string' },
                },
                required: ['index', 'category', 'confidence', 'reason'],
                additionalProperties: false,
              },
            },
          },
          required: ['results'],
          additionalProperties: false,
        },
      },
    },
    messages: [
      {
        role: 'user',
        content: `Categories:\n${list}\n\nTransactions (JSON):\n${JSON.stringify(payload)}`,
      },
    ],
  };
}

/** Parse and validate the model's JSON; drops unknown indices and category ids. */
export function parseAiResponse(message: Pick<Anthropic.Message, 'content' | 'stop_reason'>, rows: AiRow[], categories: Category[] = CATEGORIES): AiSuggestion[] {
  if (message.stop_reason === 'refusal') return [];
  const text = message.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  const valid = new Set(SPEND_CATEGORIES(categories).map((c) => c.id));
  const indices = new Set(rows.map((r) => r.index));
  const results = (data as { results?: unknown })?.results;
  if (!Array.isArray(results)) return [];
  const out: AiSuggestion[] = [];
  for (const r of results as Record<string, unknown>[]) {
    const index = r.index;
    const category = r.category;
    if (typeof index !== 'number' || !indices.has(index) || typeof category !== 'string' || !valid.has(category)) continue;
    const confidence = typeof r.confidence === 'number' ? Math.min(1, Math.max(0, r.confidence)) : 0;
    out.push({ index, category, confidence, reason: typeof r.reason === 'string' ? r.reason.slice(0, 300) : '' });
  }
  return out;
}

export interface AiOptions {
  apiKey: string;
  categories?: Category[];
  signal?: AbortSignal;
  /** Per-request timeout in ms (default 30s). */
  timeoutMs?: number;
  /** Injected client for tests. */
  client?: Pick<Anthropic, 'messages'>;
}

/** Friendly message for a failed call; never includes the key. */
function describeError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return 'The Anthropic API key was rejected. Check it in Settings.';
  if (err instanceof Anthropic.RateLimitError) return 'Claude is rate-limiting requests. Try again in a minute.';
  if (err instanceof Anthropic.APIConnectionTimeoutError) return 'Claude took too long to answer.';
  if (err instanceof Anthropic.APIConnectionError) return "Couldn't reach Claude. Check your connection.";
  if (err instanceof Anthropic.APIError) return `Claude returned an error (${err.status ?? 'unknown'}).`;
  if ((err as { name?: string })?.name === 'AbortError') return 'Cancelled.';
  return 'Categorisation with Claude failed.';
}

/**
 * Categorise rows in batches. Failures are collected, never thrown, so an
 * import always completes; rows without a suggestion stay in the Review queue.
 */
export async function aiCategorise(rows: AiRow[], opts: AiOptions): Promise<AiResult> {
  if (!rows.length) return { suggestions: [], errors: [] };
  const client =
    opts.client ??
    new Anthropic({ apiKey: opts.apiKey, dangerouslyAllowBrowser: true, timeout: opts.timeoutMs ?? 30_000, maxRetries: 2 });
  const suggestions: AiSuggestion[] = [];
  const errors: string[] = [];
  for (let i = 0; i < rows.length; i += AI_BATCH_SIZE) {
    const batch = rows.slice(i, i + AI_BATCH_SIZE);
    try {
      const message = await client.messages.create(buildAiRequest(batch, opts.categories), opts.signal ? { signal: opts.signal } : undefined);
      suggestions.push(...parseAiResponse(message, batch, opts.categories));
    } catch (err) {
      errors.push(describeError(err));
      if (err instanceof Anthropic.AuthenticationError || opts.signal?.aborted) break;
    }
  }
  return { suggestions, errors };
}
