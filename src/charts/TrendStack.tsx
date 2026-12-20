import { useRef, useState, type PointerEvent } from 'react';
import type { IVChart } from '@visactor/vchart';
import { ErrorBoundary } from '../ErrorBoundary';
import { SERIES, SHARE, TREND_DASH, TREND_OPACITY, TrendChart, isComparison, isRatioChart, isShare, isSplit, lineLook, plotted, type ChartMetric, type Group } from './TrendChart';
import { GROUP_MARKS, fmtInt, fmtPct } from './theme';

interface Props {
  metrics: { id: ChartMetric; title: string; anchor?: string; extra?: JSX.Element }[];
  badge: JSX.Element;
  resetKey: string;
  groups: Group[];
  from: string;
  smoothing: number;
  hidden: string[];
  trend: boolean;
  previous: string | null; // first day of the compared period
  onToggle: (source: string) => void;
  onTrend: () => void;
}

interface Hover {
  index: number; // day under the pointer
  x: number; // all positions are relative to the stack
  top: number;
  bottom: number;
  width: number;
  boxes: number[]; // top of each chart's plot area
  hosts: { left: number; top: number }[]; // where each chart's canvas starts
}

/** Long names lose their middle, not the end that tells them apart. The legend shows them in full. */
const clip = (s: string) => (s.length > 64 ? s.slice(0, 24) + '…' + s.slice(-38) : s);

const BOX_ROOM = 90; // height of a box with three sources and the previous period

function Sample({ color, dash, opacity }: { color: string; dash: number[]; opacity: number }) {
  return (
    <svg width="22" height="8" aria-hidden="true"><line x1="0" y1="4" x2="22" y2="4" stroke={color} strokeOpacity={opacity} strokeWidth="2" strokeDasharray={dash.join(' ')} /></svg>
  );
}

/** Which colour or dash stands for what, shown on every chart. A source can be switched on and off here. */
function Legend({ groups, hidden, onToggle, current, before, share, trend, onTrend }: { groups: Group[]; hidden: string[]; onToggle: (s: string) => void; current: string; before: string | null; share: boolean; trend: boolean; onTrend: () => void }) {
  const compare = isComparison(groups); // the lines have names
  const split = isSplit(groups); // and there are several of them
  const ink = '#1c2330';
  return (
    <div className="legend">
      {share && !split && <span className="url-key"><Sample {...lineLook(false, SHARE, 0, false)} />GenAI / Web</span>}
      {!share && SERIES.map((s) => (
        <button key={s} className={hidden.includes(s) ? 'off' : ''} aria-pressed={!hidden.includes(s)} onClick={() => onToggle(s)}>
          <Sample {...lineLook(split, s, 0, false)} {...(split ? { color: ink } : {})} />{s}
        </button>
      ))}
      <button className={'trend-key' + (trend ? '' : ' off')} aria-pressed={trend} title="A straight line through each line of the current period (least squares)" onClick={onTrend}>
        <Sample color={ink} dash={TREND_DASH} opacity={TREND_OPACITY + 0.2} />Trend
      </button>
      {compare && <span className="legend-gap" />}
      {compare && groups.map((g, i) => (
        <span key={g.name} className="url-key">{split && <i style={{ background: GROUP_MARKS[i] }} />}{g.name}</span>
      ))}
      {before && (
        <>
          <span className="legend-gap" />
          <span className="url-key"><Sample color={ink} dash={[0, 0]} opacity={1} />{current}</span>
          <span className="url-key"><Sample color={ink} dash={split ? [0, 0] : [5, 4]} opacity={split ? 0.38 : 0.75} />previous: {before}</span>
        </>
      )}
    </div>
  );
}

/** The three trend charts with one vertical line through all of them and the values of that day in each. */
export function TrendStack({ metrics, badge, resetKey, groups, from, smoothing, hidden, trend, previous, onToggle, onTrend }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const hosts = useRef<(HTMLDivElement | null)[]>([]);
  const charts = useRef<(IVChart | null)[]>([]);
  const [hover, setHover] = useState<Hover | null>(null);
  const data = metrics.map((m) => plotted(groups, from, m.id, smoothing, hidden, previous));
  const days = data[0].dates;
  const compare = isComparison(groups);
  const split = isSplit(groups);
  const span = (d: string[]) => `${d[0]} – ${d[d.length - 1]}`;
  const current = days.length ? span(days) : '';
  const before = data[0].prevDates?.length ? span(data[0].prevDates) : null;

  /** Plot area of chart i in viewport coordinates. */
  const plotRect = (i: number) => {
    const host = hosts.current[i];
    const region = (charts.current[i] as any)?.getChart()?.getAllRegions()[0];
    if (!host || !region) return null;
    const start = region.getLayoutStartPoint(), size = region.getLayoutRect(), box = host.getBoundingClientRect();
    return { left: box.left + start.x, top: box.top + start.y, width: size.width, height: size.height };
  };

  const move = (e: PointerEvent) => {
    const rects = metrics.map((_, i) => plotRect(i));
    const first = rects[0], last = rects[rects.length - 1];
    if (!root.current || !first || !last || !days.length || rects.some((r) => !r)) return setHover(null);
    const t = (e.clientX - first.left) / first.width;
    if (t < 0 || t > 1 || e.clientY < first.top || e.clientY > last.top + last.height) return setHover(null);
    const index = Math.min(days.length - 1, Math.floor(t * days.length));
    const box = root.current.getBoundingClientRect();
    setHover({
      index,
      hosts: hosts.current.slice(0, metrics.length).map((h) => {
        const r = h!.getBoundingClientRect();
        return { left: r.left - box.left, top: r.top - box.top };
      }),
      x: first.left - box.left + ((index + 0.5) / days.length) * first.width,
      top: first.top - box.top,
      bottom: last.top + last.height - box.top,
      width: box.width,
      // keep the values readable when the top of a chart is scrolled out of the window
      boxes: rects.map((r) => Math.max(r!.top, Math.min(6, r!.top + r!.height - BOX_ROOM)) - box.top),
    });
  };

  const day = hover && hover.index < days.length ? days[hover.index] : null;

  /** A dot on every drawn line where the vertical line crosses it, the previous period below the current one. */
  const dots = () =>
    metrics.flatMap((m, i) => {
      const { sources, rows } = data[i];
      const chart = charts.current[i];
      return [true, false].flatMap((old) =>
        rows.flatMap((g, gi) =>
          sources.map((s, si) => {
            const value = (old ? g.prev : g.cols)?.[si][hover!.index];
            const y = value === null || value === undefined || !chart ? null : chart.convertValueToPosition(value, { axisIndex: 0 }, true);
            if (typeof y !== 'number') return null;
            const { color, opacity } = lineLook(split, s, gi, old);
            return <div key={[m.id, gi, s, old].join('|')} className="day-dot" style={{ left: hover!.x, top: hover!.hosts[i].top + y, background: color, opacity }} />;
          }),
        ),
      );
    });

  return (
    <div ref={root} className="stack" onPointerDown={move} onPointerMove={move} onPointerLeave={() => setHover(null)}>
      {metrics.map((m, i) => (
        <section key={m.id} id={m.anchor ?? m.id} className="block">
          <div className="card wide">
            <h3>{m.title} {badge}{m.extra}</h3>
            <Legend groups={groups} hidden={hidden} onToggle={onToggle} current={current} before={before} share={isShare(m.id)} trend={trend} onTrend={onTrend} />
            <div className="chart" ref={(el) => (hosts.current[i] = el)}>
              <ErrorBoundary name={m.title} resetKey={resetKey}>
                <TrendChart groups={groups} from={from} metric={m.id} smoothing={smoothing} hidden={hidden} trend={trend} previous={previous} onReady={(c) => (charts.current[i] = c)} />
              </ErrorBoundary>
            </div>
          </div>
        </section>
      ))}
      {hover && day && (
        <>
          <div className="day-line" style={{ left: hover.x, top: hover.top, height: hover.bottom - hover.top }} />
          {dots()}
          {metrics.map((m, i) => {
            const fmt = (v: number | null) => (isRatioChart(m.id) ? fmtPct(v, 2) : fmtInt(v));
            const { sources, rows, prevDates } = data[i];
            const prevDay = prevDates?.[hover.index];
            const onLeft = hover.x > hover.width / 2;
            return (
              <div key={m.id} className="day-box" style={{ top: hover.boxes[i], left: hover.x + (onLeft ? -10 : 10), transform: onLeft ? 'translateX(-100%)' : undefined }}>
                <div className="day-head">{day} <span className="muted">· {smoothing === 1 ? 'daily' : `${smoothing}-day ${isRatioChart(m.id) ? 'window' : 'average'}`}{compare && prevDay ? ` · grey: ${prevDay}` : ''}</span></div>
                <table>
                  {compare && (
                    <thead><tr><th />{sources.map((s) => <th key={s}>{s}</th>)}</tr></thead>
                  )}
                  {!compare && prevDay && (
                    <thead><tr><th /><th>{day}</th><th>{prevDay}</th></tr></thead>
                  )}
                  <tbody>
                    {compare
                      ? rows.map((g, gi) => (
                          <tr key={g.name}>
                            <td className="name"><div className="item">{split && <i className="group-mark" style={{ background: GROUP_MARKS[gi] }} />}<span>{clip(g.name)}</span></div></td>
                            {sources.map((s, si) => (
                              <td key={s}>
                                {fmt(g.cols[si][hover.index])}
                                {g.prev && <div className="was">{fmt(g.prev[si][hover.index])}</div>}
                              </td>
                            ))}
                          </tr>
                        ))
                      : sources.map((s, si) => (
                          <tr key={s}>
                            <td className="name"><Sample {...lineLook(false, s, 0, false)} />{s}</td>
                            <td>{fmt(rows[0].cols[si][hover.index])}</td>
                            {rows[0].prev && <td className="muted">{fmt(rows[0].prev[si][hover.index])}</td>}
                          </tr>
                        ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
