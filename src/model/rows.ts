import { AI_START } from '../lib/dates';
import type { Raw } from '../gsc/loader';

/**
 * One row per normalized page and day.
 * ac/ai are null when AI data is UNKNOWN (before AI_START).
 * They are 0 when a web row exists for that page+day but the API returned no AI row (known zero).
 */
export interface Row {
  date: string;
  page: string;
  wc: number;
  wi: number;
  ac: number | null;
  ai: number | null;
}

/** One day of exact property totals (date-only queries, equal to what Search Console shows). */
export interface DayTot {
  wc: number;
  wi: number;
  ac: number | null;
  ai: number | null;
}

export const AI_PAGE_ROW_CAP = 5000; // the generativeAi scope returns at most this many page rows per day

export interface Built {
  totals: Map<string, DayTot>;
  aiCapDays: number; // days on which the GenAI page rows hit the cap (page-level GenAI is truncated)
  webCoverage: number | null; // page-level Web clicks / property Web clicks over the loaded range
  totalViolations: number; // days on which property-level GenAI is above Web
  rows: Row[];
  violations: number; // rows where AC > WC or AI > WI
  aiOnly: number; // AI rows without a web row (should be 0)
}

/** Strip query/hash, force https, lower-case host and path, drop trailing slash. */
export function normalizePage(u: string): string {
  try {
    const url = new URL(u);
    let path = url.pathname.toLowerCase().replace(/\/{2,}/g, '/');
    if (path.length > 1) path = path.replace(/\/$/, '');
    return 'https://' + url.hostname.toLowerCase() + path;
  } catch {
    return u;
  }
}

export function buildRows(raw: Raw): Built {
  const totals = new Map<string, DayTot>();
  for (const [d, , c, i] of raw.totWeb) totals.set(d, { wc: c, wi: i, ac: d >= AI_START ? 0 : null, ai: d >= AI_START ? 0 : null });
  for (const [d, , c, i] of raw.totAi) {
    const t = totals.get(d);
    if (t) {
      t.ac = c;
      t.ai = i;
    }
  }
  let totalViolations = 0;
  for (const t of totals.values()) if ((t.ac ?? 0) > t.wc || (t.ai ?? 0) > t.wi) totalViolations++;
  const aiPerDay = new Map<string, number>();
  for (const r of raw.ai) aiPerDay.set(r[0], (aiPerDay.get(r[0]) ?? 0) + 1);
  const aiCapDays = [...aiPerDay.values()].filter((n) => n >= AI_PAGE_ROW_CAP).length;
  const propWeb = raw.totWeb.reduce((s, r) => s + r[2], 0);
  const pageWeb = raw.web.reduce((s, r) => s + r[2], 0);
  const webCoverage = propWeb > 0 ? pageWeb / propWeb : null;

  const map = new Map<string, Row>();
  const key = (d: string, p: string) => d + '\u0000' + p;
  for (const [date, page, c, i] of raw.web) {
    const p = normalizePage(page);
    const k = key(date, p);
    const r = map.get(k);
    if (r) {
      r.wc += c;
      r.wi += i;
    } else map.set(k, { date, page: p, wc: c, wi: i, ac: date >= AI_START ? 0 : null, ai: date >= AI_START ? 0 : null });
  }
  let aiOnly = 0;
  const seenAi = new Set<string>();
  for (const [date, page, c, i] of raw.ai) {
    const p = normalizePage(page);
    const k = key(date, p);
    const r = map.get(k);
    if (!r) {
      aiOnly++;
      continue;
    }
    // several raw URLs can collapse into one normalized page: the first AI hit replaces the 0, others add
    if (seenAi.has(k)) {
      r.ac! += c;
      r.ai! += i;
    } else {
      r.ac = c;
      r.ai = i;
      seenAi.add(k);
    }
  }
  const rows = [...map.values()];
  let violations = 0;
  for (const r of rows) if ((r.ac ?? 0) > r.wc || (r.ai ?? 0) > r.wi) violations++;
  return { rows, violations, aiOnly, totals, aiCapDays, webCoverage, totalViolations };
}

/** Several properties as one: rows side by side, property totals added day by day. */
export function mergeBuilt(list: Built[]): Built {
  if (list.length === 1) return list[0];
  const totals = new Map<string, DayTot>();
  for (const b of list) {
    for (const [d, v] of b.totals) {
      const t = totals.get(d);
      if (!t) totals.set(d, { ...v });
      else {
        t.wc += v.wc;
        t.wi += v.wi;
        t.ac = v.ac === null ? t.ac : (t.ac ?? 0) + v.ac;
        t.ai = v.ai === null ? t.ai : (t.ai ?? 0) + v.ai;
      }
    }
  }
  const rows = list.flatMap((b) => b.rows);
  const propWeb = [...totals.values()].reduce((s, t) => s + t.wc, 0);
  const add = (f: (b: Built) => number) => list.reduce((s, b) => s + f(b), 0);
  return {
    totals,
    rows,
    aiCapDays: add((b) => b.aiCapDays),
    webCoverage: propWeb > 0 ? rows.reduce((s, x) => s + x.wc, 0) / propWeb : null,
    totalViolations: add((b) => b.totalViolations),
    violations: add((b) => b.violations),
    aiOnly: add((b) => b.aiOnly),
  };
}
