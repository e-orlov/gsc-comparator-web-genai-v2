// The URL table under the charts: sums of the period per URL, next to the compared period.
import type { Period } from '../lib/dates';
import type { Row } from './rows';

export interface Sums {
  wc: number;
  wi: number;
  ac: number;
  ai: number;
}

export interface UrlRow {
  url: string;
  lines: number[]; // the chart lines this URL is part of; empty when nothing is compared
  cur: Sums;
  prev: Sums | null; // null without a comparison
  seen: { cur: boolean; prev: boolean }; // whether Search Console returned the URL at all in that period
}

export const METRICS = ['clicks', 'impressions', 'ctr'] as const;
export const SOURCES = ['web', 'genai', 'rest', 'share'] as const; // rest = Web − GenAI, share = GenAI / Web
export type TableMetric = (typeof METRICS)[number];
export type TableSource = (typeof SOURCES)[number];

const zero = (): Sums => ({ wc: 0, wi: 0, ac: 0, ai: 0 });

export const emptyUrlRow = (url: string, lines: number[], comparing: boolean): UrlRow => ({
  url, lines, cur: zero(), prev: comparing ? zero() : null, seen: { cur: false, prev: false },
});

/** All page rows of the period added up: the whole that a row is a part of when "% of all" is meant literally. */
export function sumRows(rows: Row[], p: Period): Sums {
  const s = zero();
  for (const r of rows) {
    if (r.date < p.start || r.date > p.end) continue;
    s.wc += r.wc;
    s.wi += r.wi;
    s.ac += r.ac ?? 0;
    s.ai += r.ai ?? 0;
  }
  return s;
}

/** One entry per URL with data in the period or in the compared one. The periods start after GenAI data does,
 *  so a missing GenAI value inside them is a zero. */
export function sumByUrl(rows: Row[], cur: Period, prev: Period | null): UrlRow[] {
  const map = new Map<string, UrlRow>();
  for (const r of rows) {
    const inCur = r.date >= cur.start && r.date <= cur.end;
    const inPrev = !!prev && r.date >= prev.start && r.date <= prev.end;
    if (!inCur && !inPrev) continue; // the lead days of the moving average
    let e = map.get(r.page);
    if (!e) map.set(r.page, (e = emptyUrlRow(r.page, [], !!prev)));
    // the two periods of a year-over-year or 16-month comparison never overlap, but count a day in each it lies in
    for (const [hit, s, k] of [[inCur, e.cur, 'cur'], [inPrev, e.prev, 'prev']] as const) {
      if (!hit || !s) continue;
      s.wc += r.wc;
      s.wi += r.wi;
      s.ac += r.ac ?? 0;
      s.ai += r.ai ?? 0;
      e.seen[k] = true;
    }
  }
  return [...map.values()];
}

/** Whether a metric has a column for the source: the share of GenAI exists for clicks and impressions only. */
export const hasColumn = (metric: TableMetric, source: TableSource): boolean => !(metric === 'ctr' && source === 'share');

/** Values that are ratios, changed in percentage points rather than percent. */
export const isRatio = (metric: TableMetric, source: TableSource): boolean => metric === 'ctr' || source === 'share';

/** The number in one cell; a CTR without impressions and a share of nothing do not exist. */
export function cellValue(s: Sums, metric: TableMetric, source: TableSource): number | null {
  if (source === 'share') {
    if (metric === 'ctr') return null;
    const [genai, web] = metric === 'clicks' ? [s.ac, s.wc] : [s.ai, s.wi];
    return web > 0 ? genai / web : null;
  }
  const clicks = source === 'web' ? s.wc : source === 'genai' ? s.ac : s.wc - s.ac;
  if (metric === 'clicks') return clicks;
  const impressions = source === 'web' ? s.wi : source === 'genai' ? s.ai : s.wi - s.ai;
  if (metric === 'impressions') return impressions;
  return impressions > 0 ? clicks / impressions : null;
}

/** Change of one cell: a ratio as a difference of the ratios, everything else relative.
 *  Infinity stands for "from zero", null for "cannot be said". */
export function cellChange(row: UrlRow, metric: TableMetric, source: TableSource): number | null {
  if (!row.prev) return null;
  const now = cellValue(row.cur, metric, source);
  const before = cellValue(row.prev, metric, source);
  if (now === null || before === null) return null;
  if (isRatio(metric, source)) return now - before;
  if (before === 0) return now > 0 ? Infinity : null;
  return (now - before) / before;
}
