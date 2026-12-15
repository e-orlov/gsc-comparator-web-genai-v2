import { AI_START, dateRange, type Period } from '../lib/dates';
import type { DayTot, Row } from './rows';

export type UrlMode = 'all' | 'startsWith' | 'contains' | 'notContains' | 'equals' | 'regex' | 'notRegex';
export interface UrlFilter {
  mode: UrlMode;
  text: string;
}

// ISO 639-1 language codes; a segment like "en-in" or "zh-cn" counts when its first part is one of them
const LANG_CODES = new Set(
  'aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu'.split(' '),
);
export const isLangSegment = (seg: string): boolean => {
  const m = /^([a-z]{2})(-[a-z]{2})?$/.exec(seg.toLowerCase());
  return !!m && LANG_CODES.has(m[1]);
};

const pathSegs = (page: string) => page.replace(/^https:\/\/[^/]+/, '').split('/').filter(Boolean);

/** Path level of a URL: /a = 1, /a/b = 2. The home page is 0. A leading language segment can be ignored. */
export function pathLevel(page: string, skipLang: boolean): number {
  const segs = pathSegs(page);
  return skipLang && segs.length > 0 && isLangSegment(segs[0]) ? segs.length - 1 : segs.length;
}

/** Every section a page belongs to, with its path level: /a/b/c lies in /a (1), /a/b (2) and /a/b/c (3).
 *  A section key is a URL prefix; an ignored language segment stays in the key but does not count as a level. */
export function sectionsOf(page: string, skipLang: boolean): { key: string; level: number }[] {
  const segs = pathSegs(page);
  const first = skipLang && segs.length > 0 && isLangSegment(segs[0]) ? 1 : 0;
  const origin = /^https:\/\/[^/]+/.exec(page)?.[0] ?? '';
  return segs.slice(first).map((_, i) => ({ key: origin + '/' + segs.slice(0, first + i + 1).join('/'), level: i + 1 }));
}

export const inSection = (page: string, key: string): boolean => page === key || page.startsWith(key + '/');

/** Share of Web clicks on URLs that start with a language segment: picks the default for "ignore language prefix". */
export function languageShare(rows: Row[]): number {
  let total = 0, lang = 0;
  for (const r of rows) {
    total += r.wc;
    const s = pathSegs(r.page);
    if (s.length > 0 && isLangSegment(s[0])) lang += r.wc;
  }
  return total > 0 ? lang / total : 0;
}

/** What a user types or pastes, in the form pages are matched in: no scheme, query or hash, lower case. */
const cleanQuery = (text: string) => text.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[?#].*$/, '');
const noSlash = (s: string) => s.replace(/\/+$/, '');

/** The message for a regular expression that does not compile, else null. */
export function urlFilterError(f: UrlFilter): string | null {
  if ((f.mode !== 'regex' && f.mode !== 'notRegex') || !f.text.trim()) return null;
  try { new RegExp(f.text.trim(), 'i'); return null; } catch (e) { return e instanceof Error ? e.message.replace(/^Invalid regular expression: .*\/[a-z]*: /, '') : 'Invalid regex'; }
}

/** Pages are stored without a trailing slash. Matching against "page/" lets a pasted "/a/b/" find the page /a/b
 *  and everything below it, but not /a/bc. */
export function compileUrlFilter(f: UrlFilter): (page: string) => boolean {
  const t = f.text.trim();
  if (f.mode === 'all' || !t) return () => true;
  if (f.mode === 'regex' || f.mode === 'notRegex') {
    try {
      const re = new RegExp(t, 'i');
      const want = f.mode === 'regex';
      return (p) => re.test(p) === want;
    } catch { // an unfinished expression filters nothing
      return () => true;
    }
  }
  const q = cleanQuery(t);
  if (!q) return () => true;
  const full = (p: string) => noSlash(p.replace(/^https:\/\//, '')) + '/'; // www.example.com/a/
  const path = (p: string) => noSlash(p.replace(/^https:\/\/[^/]+/, '')) + '/'; // /a/
  const bare = (s: string) => s.replace(/^www\./, '');
  const onPath = q.startsWith('/');
  switch (f.mode) {
    case 'startsWith':
      return onPath ? (p) => path(p).startsWith(q) : (p) => bare(full(p)).startsWith(bare(q));
    case 'contains':
      return (p) => full(p).includes(q);
    case 'notContains':
      return (p) => !full(p).includes(q);
    case 'equals': {
      const want = noSlash(q);
      return onPath ? (p) => noSlash(path(p)) === want : (p) => noSlash(bare(full(p))) === bare(want);
    }
  }
}

export function filterRows(rows: Row[], url: UrlFilter): Row[] {
  const ok = compileUrlFilter(url);
  return rows.filter((r) => ok(r.page));
}

export interface Totals {
  wc: number;
  wi: number;
  ac: number;
  ai: number;
  pages: number;
}

export const emptyTotals = (): Totals => ({ wc: 0, wi: 0, ac: 0, ai: 0, pages: 0 });

export function totalsFor(rows: Row[], p: Period): Totals {
  const t = emptyTotals();
  const pages = new Set<string>();
  for (const r of rows) {
    if (r.date < p.start || r.date > p.end) continue;
    t.wc += r.wc;
    t.wi += r.wi;
    t.ac += r.ac ?? 0;
    t.ai += r.ai ?? 0;
    pages.add(r.page);
  }
  t.pages = pages.size;
  return t;
}

export const ratio = (n: number, d: number): number | null => (d > 0 ? n / d : null);

export interface DayPoint {
  date: string;
  wc: number | null;
  wi: number | null;
  ac: number | null;
  ai: number | null;
}

/** Daily totals of page rows. A day on which the property has data (`known`) but these pages have no row is a real zero;
 *  any other day is unknown (null). */
export function dailySeries(rows: Row[], p: Period, known: Map<string, DayTot>): DayPoint[] {
  const acc = new Map<string, DayPoint>();
  for (const r of rows) {
    if (r.date < p.start || r.date > p.end) continue;
    let d = acc.get(r.date);
    if (!d) acc.set(r.date, (d = { date: r.date, wc: 0, wi: 0, ac: 0, ai: 0 }));
    d.wc! += r.wc;
    d.wi! += r.wi;
    d.ac! += r.ac ?? 0;
    d.ai! += r.ai ?? 0;
  }
  return dateRange(p.start, p.end).map((date) => {
    const v = acc.get(date);
    const aiKnown = date >= AI_START;
    if (v) return aiKnown ? v : { ...v, ac: null, ai: null };
    return known.has(date)
      ? { date, wc: 0, wi: 0, ac: aiKnown ? 0 : null, ai: aiKnown ? 0 : null }
      : { date, wc: null, wi: null, ac: null, ai: null };
  });
}

/** Trailing window over `win` days. Null days are skipped; an all-null window stays null.
 *  mode "sum" is for ratios of sums, "mean" for plotted volumes. */
export function rolling(vals: (number | null)[], win: number, mode: 'sum' | 'mean' = 'sum'): (number | null)[] {
  if (win <= 1) return vals;
  return vals.map((v0, i) => {
    if (v0 === null) return null; // never invent a value for an unknown day
    let s = 0;
    let n = 0;
    for (let k = Math.max(0, i - win + 1); k <= i; k++) {
      const v = vals[k];
      if (v !== null) {
        s += v;
        n++;
      }
    }
    return mode === 'mean' ? s / n : s;
  });
}

/** Period totals from exact property totals. `pages` still comes from page-level rows. */
export function totalsFromMap(map: Map<string, DayTot>, p: Period, pages: number): Totals {
  const t = emptyTotals();
  for (const [d, v] of map) {
    if (d < p.start || d > p.end) continue;
    t.wc += v.wc;
    t.wi += v.wi;
    t.ac += v.ac ?? 0;
    t.ai += v.ai ?? 0;
  }
  t.pages = pages;
  return t;
}

/** Period totals of a daily series: what one line of a compared chart adds up to. */
export function totalsFromDays(days: DayPoint[], p: Period): Totals {
  const t = emptyTotals();
  for (const d of days) {
    if (d.date < p.start || d.date > p.end) continue;
    t.wc += d.wc ?? 0;
    t.wi += d.wi ?? 0;
    t.ac += d.ac ?? 0;
    t.ai += d.ai ?? 0;
  }
  return t;
}

/** Daily series from exact property totals; a day without a Web total is unknown (null). */
export function dailyFromMap(map: Map<string, DayTot>, p: Period): DayPoint[] {
  return dateRange(p.start, p.end).map((date) => {
    const v = map.get(date);
    return v ? { date, wc: v.wc, wi: v.wi, ac: v.ac, ai: v.ai } : { date, wc: null, wi: null, ac: null, ai: null };
  });
}
