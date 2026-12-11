// CSV export of the current view at URL level. Daily values as the API returned them: no smoothing.
import type { Period } from './lib/dates';
import type { Row } from './model/rows';

export interface ViewRow extends Row {
  property: string;
  level: number;
  sections: string; // the picked sections the page lies in, '' otherwise
}

interface Sum {
  wc: number;
  wi: number;
  ac: number | null;
  ai: number | null;
}

type Cell = string | number | null;

const csv = (rows: Cell[][]) =>
  rows
    .map((r) => r.map((v) => (v === null ? '' : /[",\r\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))).join(','))
    .join('\r\n') + '\r\n';

const METRICS = [
  'web_clicks', 'web_impressions', 'web_ctr',
  'genai_clicks', 'genai_impressions', 'genai_ctr',
  'web_minus_genai_clicks', 'web_minus_genai_impressions', 'web_minus_genai_ctr',
];

// unknown stays empty, a known zero is written as 0; a CTR without impressions does not exist
const ctr = (c: number | null, i: number | null) => (c === null || !i ? null : Number((c / i).toFixed(6)));
const metrics = (s: Sum): Cell[] => {
  const rc = s.ac === null ? null : s.wc - s.ac;
  const ri = s.ai === null ? null : s.wi - s.ai;
  return [s.wc, s.wi, ctr(s.wc, s.wi), s.ac, s.ai, ctr(s.ac, s.ai), rc, ri, ctr(rc, ri)];
};

const within = (d: string, p: Period) => d >= p.start && d <= p.end;
const head = (withSections: boolean) => ['property', 'url', 'path_level', ...(withSections ? ['sections'] : [])];
const ident = (r: ViewRow, withSections: boolean): Cell[] => [r.property, r.page, r.level, ...(withSections ? [r.sections] : [])];

/** One line per URL and day. */
export function csvByDay(rows: ViewRow[], cur: Period, prev: Period | null): string {
  const withSections = rows.some((r) => r.sections);
  const out: Cell[][] = [['date', 'period', ...head(withSections), ...METRICS]];
  const picked = rows.filter((r) => within(r.date, cur) || (prev && within(r.date, prev)));
  picked.sort((a, b) => a.date.localeCompare(b.date) || b.wc - a.wc);
  for (const r of picked) out.push([r.date, within(r.date, cur) ? 'current' : 'previous', ...ident(r, withSections), ...metrics(r)]);
  return csv(out);
}

/** One line per URL with the sums of the period, next to the previous period when it is compared. */
export function csvByUrl(rows: ViewRow[], cur: Period, prev: Period | null): string {
  const withSections = rows.some((r) => r.sections);
  const zero = (): Sum => ({ wc: 0, wi: 0, ac: 0, ai: 0 });
  const map = new Map<string, { row: ViewRow; cur: Sum; prev: Sum }>();
  for (const r of rows) {
    const inCur = within(r.date, cur);
    if (!inCur && !(prev && within(r.date, prev))) continue;
    const key = r.property + ' ' + r.page;
    let e = map.get(key);
    if (!e) map.set(key, (e = { row: r, cur: zero(), prev: zero() }));
    const s = inCur ? e.cur : e.prev;
    s.wc += r.wc;
    s.wi += r.wi;
    s.ac = r.ac === null || s.ac === null ? null : s.ac + r.ac;
    s.ai = r.ai === null || s.ai === null ? null : s.ai + r.ai;
  }
  const out: Cell[][] = [[...head(withSections), ...METRICS, ...(prev ? METRICS.map((m) => 'previous_' + m) : [])]];
  for (const e of [...map.values()].sort((a, b) => b.cur.wc - a.cur.wc)) {
    out.push([...ident(e.row, withSections), ...metrics(e.cur), ...(prev ? metrics(e.prev) : [])]);
  }
  return csv(out);
}

export function download(name: string, text: string) {
  // the byte order mark makes Excel read the file as UTF-8
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
