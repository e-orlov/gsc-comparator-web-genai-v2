import { useMemo } from 'react';
import { VChart } from '@visactor/react-vchart';
import type { IVChart } from '@visactor/vchart';
import { rolling, type DayPoint } from '../model/aggregate';
import { COLORS, SHADES, fmtCompact, fmtPct, ANIM } from './theme';

export type Metric = 'clicks' | 'impressions' | 'ctr';
/** The fourth chart: GenAI / Web, by clicks or by impressions. It has one line per group, no sources. */
export type ShareBy = 'clicks' | 'impressions';
export type ChartMetric = Metric | 'share-clicks' | 'share-impressions';
export const SERIES = ['Web', 'GenAI', 'Web − GenAI'] as const;
export const SHARE = 'GenAI share';
export type Source = (typeof SERIES)[number] | typeof SHARE;
export const DASH: Record<Source, number[]> = { Web: [0, 0], GenAI: [6, 4], 'Web − GenAI': [2, 3], [SHARE]: [0, 0] };
export const isShare = (m: ChartMetric) => m === 'share-clicks' || m === 'share-impressions';
/** Ratios are drawn and printed as percentages. */
export const isRatioChart = (m: ChartMetric) => m === 'ctr' || isShare(m);

/** A set of pages drawn together: everything (name '') or one URL or domain in comparison mode. */
export interface Group {
  name: string;
  days: DayPoint[]; // starts earlier than `from`, so the rolling window is full on the first plotted day
}

interface Props {
  groups: Group[];
  from: string;
  metric: ChartMetric;
  smoothing: number;
  hidden: string[]; // sources switched off in the shared legend
  trend: boolean; // a straight least-squares line through every drawn line of the current period
  log: boolean; // clicks and impressions on a logarithmic-like axis, so that small lines stay visible
  previous: string | null; // first day of the compared period, drawn as well
  onReady?: (chart: IVChart) => void;
}

type Col = (number | null)[];
const AXIS_WIDTH = 64;
const PREV_DASH = [5, 4];
export const SOURCE_COLOR: Record<Source, string> = { Web: COLORS.web, GenAI: COLORS.ai, 'Web − GenAI': COLORS.classic, [SHARE]: COLORS.ai };

/** A ratio of two or three numbers says nothing: below these sums (over the moving-average window) it is left out. */
export const MIN_CLICKS = 5;
export const MIN_IMPRESSIONS = 20;

/** The values of every source over the whole range. Where too little stands behind a ratio, the value is not in `cols`
 *  but in `soft` (drawn pale and dotted); `thin` holds those positions. */
function columns(days: DayPoint[], metric: ChartMetric, smoothing: number): { cols: Record<Source, Col>; soft: Record<Source, Col>; thin: Set<number> } {
  const thin = new Set<number>();
  const col = (f: (d: DayPoint) => number | null): Col => days.map(f);
  const sub = (a: Col, b: Col): Col => a.map((v, i) => (v === null || b[i] === null ? null : v - b[i]!));
  const wc = col((d) => d.wc), ac = col((d) => d.ac), wi = col((d) => d.wi), ai = col((d) => d.ai);
  if (isShare(metric)) {
    // GenAI / Web as a ratio of rolling sums, never an average of daily shares
    const [w, a] = metric === 'share-clicks' ? [wc, ac] : [wi, ai];
    const min = metric === 'share-clicks' ? MIN_CLICKS : MIN_IMPRESSIONS;
    const none: Col = w.map(() => null);
    const sw = rolling(w, smoothing, 'sum'), sa = rolling(a, smoothing, 'sum');
    const weak: Col = w.map(() => null);
    const share = sw.map((v, i): number | null => {
      if (v === null || sa[i] === null || v <= 0) return null;
      if (v < min) { thin.add(i); weak[i] = sa[i]! / v; return null; }
      return sa[i]! / v;
    });
    return { cols: { Web: none, GenAI: none, 'Web − GenAI': none, [SHARE]: share }, soft: { Web: none, GenAI: none, 'Web − GenAI': none, [SHARE]: weak }, thin };
  }
  if (metric === 'ctr') {
    // ratio of rolling sums (clicks / impressions), never an average of daily CTRs
    const s = (c: Col) => rolling(c, smoothing, 'sum');
    const div = (n: Col, d: Col, weak: Col): Col => n.map((v, i) => {
      if (v === null || d[i] === null || d[i]! <= 0) return null;
      if (d[i]! < MIN_IMPRESSIONS) { thin.add(i); weak[i] = v / d[i]!; return null; }
      return v / d[i]!;
    });
    const soft = { Web: wc.map(() => null) as Col, GenAI: wc.map(() => null) as Col, 'Web − GenAI': wc.map(() => null) as Col, [SHARE]: wc.map(() => null) as Col };
    const cols = { Web: div(s(wc), s(wi), soft.Web), GenAI: div(s(ac), s(ai), soft.GenAI), 'Web − GenAI': div(s(sub(wc, ac)), s(sub(wi, ai)), soft['Web − GenAI']), [SHARE]: wc.map(() => null) };
    return { cols, soft, thin };
  }
  const [w, a] = metric === 'clicks' ? [wc, ac] : [wi, ai];
  const m = (c: Col) => rolling(c, smoothing, 'mean');
  const nothing: Col = w.map(() => null);
  return { cols: { Web: m(w), GenAI: m(a), 'Web − GenAI': m(sub(w, a)), [SHARE]: w.map(() => null) }, soft: { Web: nothing, GenAI: nothing, 'Web − GenAI': nothing, [SHARE]: nothing }, thin };
}

/** The least-squares line through the known points of a series, drawn from its first to its last known day.
 *  Fewer than three points make no trend. */
export function trendLine(col: Col): Col {
  const pts: [number, number][] = [];
  col.forEach((v, i) => { if (v !== null) pts.push([i, v]); });
  if (pts.length < 3) return col.map(() => null);
  const n = pts.length;
  const sx = pts.reduce((a, p) => a + p[0], 0), sy = pts.reduce((a, p) => a + p[1], 0);
  const sxx = pts.reduce((a, p) => a + p[0] * p[0], 0), sxy = pts.reduce((a, p) => a + p[0] * p[1], 0);
  const d = n * sxx - sx * sx;
  const slope = d === 0 ? 0 : (n * sxy - sx * sy) / d;
  const at = (sy - slope * sx) / n;
  const first = pts[0][0], last = pts[n - 1][0];
  return col.map((_, i) => (i < first || i > last ? null : at + slope * i));
}

export const TREND_DASH = [10, 3, 2, 3];
export const TREND_OPACITY = 0.5; // paler than the lines they describe
export const THIN_DASH = [2, 3]; // days with too little behind a ratio: dotted and pale, drawn but not to be trusted

export const isComparison = (groups: Group[]) => groups.length > 1 || groups[0].name !== '';
/** More than one line per source: only then do shades and dashes have to tell the lines apart. */
export const isSplit = (groups: Group[]) => groups.length > 1;

/** How one line looks. Colour: the source, or the URL / level / domain when those are compared (the source is
 *  then the dash pattern). Previous period: dashed like in Search Console, or faded when dashes are taken. */
export function lineLook(compare: boolean, source: Source, group: number, previous: boolean, trend = false) {
  const shades = SHADES[source === SHARE ? 'GenAI' : source];
  return {
    color: compare ? shades[group % shades.length] : SOURCE_COLOR[source],
    dash: trend ? TREND_DASH : compare ? DASH[source] : previous ? PREV_DASH : DASH.Web,
    opacity: trend ? TREND_OPACITY : previous ? (compare ? 0.38 : 0.75) : 1,
    width: trend ? 1.5 : 2,
  };
}

/** The plotted values: one entry per group, one column per visible source, from `from` on. With `previous`
 *  (first day of the compared period), `prev` holds as many days from there, to be drawn over the current days. */
export function plotted(groups: Group[], from: string, metric: ChartMetric, smoothing: number, hidden: string[], previous: string | null) {
  // the legend's source switches belong to the first three charts; the share chart always has its one line
  const sources: Source[] = isShare(metric) ? [SHARE] : SERIES.filter((s) => !hidden.includes(s));
  const all = groups[0].days.map((d) => d.date);
  const skip = all.filter((d) => d < from).length;
  const dates = all.slice(skip);
  const at = previous ? all.indexOf(previous) : -1;
  const before = at >= 0 ? at : null;
  let thinDays = 0; // days of the current period in which a ratio of some group was left out
  const rows = groups.map((g) => {
    const { cols, soft, thin } = columns(g.days, metric, smoothing);
    for (const i of thin) if (i >= skip && i < skip + dates.length) thinDays++;
    return {
      name: g.name,
      cols: sources.map((s) => cols[s].slice(skip)),
      soft: sources.map((s) => soft[s].slice(skip)),
      prev: before === null ? null : sources.map((s) => cols[s].slice(before, before + dates.length)),
    };
  });
  return { sources, dates, prevDates: before === null ? null : all.slice(before, before + dates.length), rows, thinDays };
}

/** The upper end a count axis would otherwise guess wrongly: with few or no values it counts whole numbers. */
export function axisFor(max: number, pct: boolean, log: boolean) {
  if (log) return { type: 'log', base: 10, min: 1 }; // zero cannot be drawn on it: values start at 1
  if (pct) return max <= 0 ? { min: 0, max: 0.05 } : { min: 0 };
  if (max <= 0) return { min: 0, max: 1, tick: { tickStep: 1 } };
  if (max < 8) return { min: 0, max: Math.max(2, Math.ceil(max)), tick: { tickStep: 1 } };
  return { min: 0 };
}

export function TrendChart({ groups, from, metric, smoothing, hidden, trend, log, previous, onReady }: Props) {
  const spec = useMemo(() => {
    const compare = isSplit(groups);
    const onLog = log && !isRatioChart(metric); // clicks and impressions only; a straight trend line means nothing on that axis
    const { sources, dates, rows } = plotted(groups, from, metric, smoothing, hidden, previous);
    const looks: Record<string, ReturnType<typeof lineLook>> = {};
    const values: { date: string; series: string; value: number | null }[] = [];
    // previous period first, so the current lines are drawn on top of it
    for (const old of [true, false]) {
      rows.forEach((g, gi) => {
        const cols = old ? g.prev : g.cols;
        if (!cols) return;
        sources.forEach((s, si) => {
          const key = [g.name, s, old ? 'previous' : ''].join('|');
          looks[key] = lineLook(compare, s, gi, old);
          dates.forEach((date, i) => values.push({ date, series: key, value: onLog && cols[si][i] !== null ? Math.max(cols[si][i]!, 1) : cols[si][i] }));
        });
      });
    }
    // days with too little behind a ratio: the same colour, pale and dotted; the firm days next to them join the dots to the line
    if (isRatioChart(metric)) {
      rows.forEach((g, gi) => {
        sources.forEach((s, si) => {
          const soft = g.soft[si], firm = g.cols[si];
          if (!soft.some((v) => v !== null)) return;
          const key = [g.name, s, 'thin'].join('|');
          const look = lineLook(compare, s, gi, false);
          looks[key] = { ...look, dash: THIN_DASH, opacity: 0.5, width: 1.5 };
          dates.forEach((date, i) => {
            const near = (j: number) => soft[j] !== null && soft[j] !== undefined;
            values.push({ date, series: key, value: soft[i] !== null ? soft[i] : firm[i] !== null && (near(i - 1) || near(i + 1)) ? firm[i] : null });
          });
        });
      });
    }
    // the trends come last, so they lie over the lines they describe
    if (trend && !onLog) {
      rows.forEach((g, gi) => {
        sources.forEach((s, si) => {
          const key = [g.name, s, 'trend'].join('|');
          looks[key] = lineLook(compare, s, gi, false, true);
          trendLine(g.cols[si]).forEach((value, i) => values.push({ date: dates[i], series: key, value }));
        });
      });
    }
    const color = Object.fromEntries(Object.entries(looks).map(([k, v]) => [k, v.color]));
    const pct = isRatioChart(metric);
    let max = 0;
    for (const v of values) if (v.value !== null && v.value > max) max = v.value;
    const axis = axisFor(max, pct, onLog);
    // whole numbers where the numbers are small, so that no two ticks read the same
    const fmt = (v: number) => (pct ? fmtPct(v, 1) : !Number.isInteger(v) && Math.abs(v) < 100 ? v.toFixed(1) : fmtCompact(v));
    return {
      type: 'line',
      data: { values },
      xField: 'date',
      yField: 'value',
      seriesField: 'series',
      color: { specified: color },
      line: { style: { lineWidth: (d: any) => looks[d.series]?.width ?? 2, curveType: 'monotone', lineDash: (d: any) => looks[d.series]?.dash ?? [0, 0], strokeOpacity: (d: any) => looks[d.series]?.opacity ?? 1 } },
      point: { visible: false },
      legends: [{ visible: false }], // TrendStack draws the legend of each chart
      // the same left axis width and no band padding in every chart: the days line up vertically across all three
      axes: [
        { orient: 'left', ...axis, width: AXIS_WIDTH, label: { formatMethod: fmt } },
        { orient: 'bottom', type: 'band', paddingInner: 0, paddingOuter: 0, label: { autoLimit: true, autoHide: true } },
      ],
      // the vertical line and the day's values are drawn by TrendStack, shared by all charts
      crosshair: { xField: { visible: false } },
      tooltip: { visible: false },
      animationAppear: ANIM.appear,
      animationUpdate: ANIM.update,
    };
  }, [groups, from, metric, smoothing, hidden, trend, log, previous]);
  return <VChart spec={spec as any} onReady={onReady} />;
}
