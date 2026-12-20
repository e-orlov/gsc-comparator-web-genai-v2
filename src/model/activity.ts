// A filter on how often a URL gets clicks: on average at least one a day, a week or a month, over the period of the dashboard.
import { periodLength, type Period } from '../lib/dates';
import type { Row } from './rows';

export type ClickRate = 'all' | 'day' | 'week' | 'month';
export const CLICK_RATES: { v: ClickRate; t: string; unit: string }[] = [
  { v: 'all', t: 'All URLs', unit: '' },
  { v: 'day', t: 'At least 1 a day', unit: 'day' },
  { v: 'week', t: 'At least 1 a week', unit: 'week' },
  { v: 'month', t: 'At least 1 a month', unit: 'month' },
];
const DAYS = { day: 1, week: 7, month: 30 } as const;

/** Clicks a URL needs in a period for an average of one per day, week or month: whole clicks, rounded up. */
export const clicksNeeded = (rate: ClickRate, p: Period): number =>
  rate === 'all' ? 0 : Math.ceil(periodLength(p) / DAYS[rate] - 1e-9);

/** The pages that reach the rate in the period, or, with a compared period, in either of them (each by its own length),
 *  so that a page that fell to nothing stays in view. null when the filter is off. */
export function activePages(rows: Row[], rate: ClickRate, cur: Period, prev: Period | null): Set<string> | null {
  if (rate === 'all') return null;
  const needCur = clicksNeeded(rate, cur);
  const needPrev = prev ? clicksNeeded(rate, prev) : Infinity;
  const inCur = new Map<string, number>(), inPrev = new Map<string, number>();
  for (const r of rows) {
    if (r.date >= cur.start && r.date <= cur.end) inCur.set(r.page, (inCur.get(r.page) ?? 0) + r.wc);
    if (prev && r.date >= prev.start && r.date <= prev.end) inPrev.set(r.page, (inPrev.get(r.page) ?? 0) + r.wc);
  }
  const out = new Set<string>();
  for (const [page, c] of inCur) if (c >= needCur) out.add(page);
  for (const [page, c] of inPrev) if (c >= needPrev) out.add(page);
  return out;
}
