// All dates are ISO "YYYY-MM-DD" strings. Search Console reports dates in Pacific time.
export const AI_START = '2026-05-18'; // first day with generative AI data
export const FINAL_LAG_DAYS = 3; // newest days are not final yet

export const addDays = (d: string, n: number): string => {
  const t = new Date(d + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

export const diffDays = (a: string, b: string): number =>
  Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);

export const pacificToday = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());

export const lastFinalDate = (): string => addDays(pacificToday(), -FINAL_LAG_DAYS);

export const minDate = (a: string, b: string) => (a < b ? a : b);
export const maxDate = (a: string, b: string) => (a > b ? a : b);

export function dateRange(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

export interface Period {
  start: string;
  end: string;
}

export const periodLength = (p: Period) => diffDays(p.start, p.end) + 1;

export function previousPeriod(p: Period): Period {
  const len = periodLength(p);
  return { start: addDays(p.start, -len), end: addDays(p.start, -1) };
}

export const PRESETS = ['7d', '1m', '3m', '6m', '12m', '16m', 'all'] as const; // days, months or everything
export type Preset = (typeof PRESETS)[number];

export const presetLabel = (p: Preset): string => {
  if (p === 'all') return 'All data';
  const n = parseInt(p, 10);
  return `${n} ${p.endsWith('d') ? 'day' : 'month'}${n > 1 ? 's' : ''}`;
};

/** The same day `n` months earlier, clamped to the end of a shorter month. */
export function subMonths(d: string, n: number): string {
  const t = new Date(d + 'T00:00:00Z');
  const day = t.getUTCDate();
  t.setUTCDate(1);
  t.setUTCMonth(t.getUTCMonth() - n);
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(day, last));
  return t.toISOString().slice(0, 10);
}

export function presetPeriod(p: Preset): Period {
  const end = lastFinalDate();
  // every day that can be compared: since GenAI data exists, at most the 16 months Search Console keeps
  if (p === 'all') return { start: maxDate(AI_START, addDays(subMonths(end, 16), 1)), end };
  const n = parseInt(p, 10);
  return { start: addDays(p.endsWith('d') ? addDays(end, -n) : subMonths(end, n), 1), end };
}

/** Why a period cannot be shown, or null when generative AI data covers all of it. */
export function periodProblem(p: Period): string | null {
  return p.start < AI_START ? 'Not enough data yet: generative AI data starts on ' + AI_START : null;
}

export type Comparison = 'pop' | 'yoy'; // previous period, or the same days a year earlier

export function comparisonPeriod(p: Period, c: Comparison): Period {
  if (c === 'pop') return previousPeriod(p);
  const start = subMonths(p.start, 12);
  return { start, end: addDays(start, periodLength(p) - 1) }; // the same number of days, also around 29 February
}

/** Why the comparison cannot be shown, or null when both metrics exist for all its days. */
export function comparisonProblem(p: Period, c: Comparison): string | null {
  const other = comparisonPeriod(p, c);
  if (other.start < AI_START) return 'Not enough data yet: generative AI data starts on ' + AI_START;
  if (other.start < addDays(subMonths(p.end, 16), 1)) return 'Search Console keeps only 16 months of data';
  return null;
}

