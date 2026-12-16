import { useEffect, useMemo, useRef, useState } from 'react';
import type { Period } from '../lib/dates';
import { DEPTH, buildSankey, layout, type SankeyBy, type SankeySource } from '../model/sankey';
import { COLORS, fmtCompact, fmtInt, fmtPct } from './theme';

interface Props {
  sources: SankeySource[];
  period: Period;
  skipLang: boolean;
  by: SankeyBy;
  onBy: (by: SankeyBy) => void;
  badge: JSX.Element;
}

const NODE_W = 12;
const GAP = 13; // two labels of the thinnest nodes still do not touch
const HEIGHT = 460; // at least; a column with many nodes makes the drawing taller
const ROW = 24;
const LEFT = 6;
const LABEL_GAP = 5; // between a node and its label
const VALUE_GAP = 6; // between the name and the number in a label
const TOP = 22; // column titles
const TOPS = [3, 5, 10, 15, 25];

/** Both layers are fully visible in the middle: Web − GenAI fades out over the first half of the slider, GenAI fades in over the second. */
export const layerOpacity = (t: number) => ({ classic: Math.min(1, 2 * (1 - t)), ai: Math.min(1, 2 * t) });

const ribbon = (x0: number, x1: number, y0: number, y1: number, h: number) => {
  const m = (x0 + x1) / 2;
  return `M${x0},${y0}C${m},${y0} ${m},${y1} ${x1},${y1}L${x1},${y1 + h}C${m},${y1 + h} ${m},${y0 + h} ${x0},${y0 + h}Z`;
};

let ctx: CanvasRenderingContext2D | null = null;
/** Width of a label text, so that a column is as wide as its longest name needs. */
const textWidth = (s: string) => {
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return s.length * 7;
  ctx.font = "11px system-ui, -apple-system, 'Segoe UI', sans-serif";
  return ctx.measureText(s).width;
};

/** The flow from the domain through its paths, Web − GenAI and GenAI laid over each other on the Web geometry. */
export function PathSankey({ sources, period, skipLang, by, onBy, badge }: Props) {
  const [t, setT] = useState(0.5);
  const [top, setTop] = useState(10);
  const [hover, setHover] = useState<{ node?: string; link?: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(Math.max(320, Math.round(el.clientWidth))));
    ro.observe(el);
    setWidth(Math.max(320, Math.round(el.clientWidth)));
    return () => ro.disconnect();
  }, []);

  const data = useMemo(() => buildSankey(sources, period, skipLang, by, top), [sources, period, skipLang, by, top]);
  // A label sits left of its node, on the ribbon that belongs to that node; the domain's label sits right of it. So the room
  // before a column is what its longest label needs (the first one also holds the domain labels). Spare room is shared out,
  // and a drawing wider than the card scrolls.
  const { xs, svgW } = useMemo(() => {
    const labels = Array.from({ length: data.columns }, (_, c) =>
      Math.max(40, ...data.nodes.filter((n) => n.col === c).map((n) => textWidth(n.name || '/') + VALUE_GAP + textWidth(fmtCompact(n.web)) + LABEL_GAP + 14)),
    );
    const gaps = labels.slice(1).map((w, i) => w + (i === 0 ? labels[0] : 0));
    const used = gaps.reduce((a, b) => a + b, 0) + NODE_W * data.columns;
    const spare = gaps.length ? Math.max(0, width - LEFT * 2 - used) / gaps.length : 0;
    const xs = [0];
    for (const g of gaps) xs.push(xs[xs.length - 1] + NODE_W + g + spare);
    const end = xs[xs.length - 1] + NODE_W + (gaps.length ? 0 : labels[0]);
    return { xs, svgW: Math.ceil(LEFT * 2 + end) };
  }, [data, width]);
  const svgH = Math.max(HEIGHT, TOP + 4 + ROW * Math.max(...Array.from({ length: data.columns }, (_, c) => data.nodes.filter((n) => n.col === c).length)));
  const geo = useMemo(() => layout(data, xs, svgH - TOP - 4, NODE_W, GAP), [data, xs, svgH]);
  const op = layerOpacity(t);
  const empty = data.total.web <= 0;
  const unit = by === 'clicks' ? 'clicks' : 'impressions';

  // what stays bright while the pointer is on a node (its ribbons and the nodes at their ends) or on a ribbon (it and its two nodes)
  const lit = useMemo(() => {
    if (!hover) return null;
    const nodes = new Set<string>(), ribbons = new Set<string>();
    for (const l of data.links) {
      const id = l.source + '>' + l.target;
      if (hover.link === id || (hover.node && (l.source === hover.node || l.target === hover.node))) {
        ribbons.add(id);
        nodes.add(l.source);
        nodes.add(l.target);
      }
    }
    if (hover.node) nodes.add(hover.node);
    return { nodes, ribbons };
  }, [hover, data]);
  const dimNode = (id: string) => (lit && !lit.nodes.has(id) ? 0.25 : 1);
  const dimLink = (id: string) => (lit && !lit.ribbons.has(id) ? 0.25 : 1);
  const colName = (c: number) => (c === 0 ? 'Domain' : `Path ${c}`);
  const tip = (title: string, web: number, ai: number) =>
    `${title}\nWeb: ${fmtInt(web)} ${unit}\nGenAI: ${fmtInt(ai)} (${fmtPct(web > 0 ? ai / web : null)})\nWeb − GenAI: ${fmtInt(web - ai)}`;

  return (
    <div className="card wide">
      <h3>Domain to paths {badge}</h3>
      <div className="sk-tools">
        <span className="seg" role="group" aria-label="Metric of the path flow">
          {(['clicks', 'impressions'] as SankeyBy[]).map((k) => (
            <button key={k} className={by === k ? 'on' : ''} aria-pressed={by === k} onClick={() => onBy(k)}>{k === 'clicks' ? 'Clicks' : 'Impressions'}</button>
          ))}
        </span>
        <label className="sk-top">Paths per level
          <select value={top} onChange={(e) => setTop(Number(e.target.value))} aria-label="Paths per level">
            {TOPS.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <span className="sk-slider">
          <span className="url-key"><i style={{ background: COLORS.classic, opacity: Math.max(0.25, op.classic) }} />Web − GenAI</span>
          <input type="range" min={0} max={100} step={1} value={Math.round(t * 100)} aria-label="Show Web − GenAI or GenAI" onChange={(e) => setT(Number(e.target.value) / 100)} />
          <span className="url-key"><i style={{ background: COLORS.ai, opacity: Math.max(0.25, op.ai) }} />GenAI</span>
        </span>
      </div>
      <div ref={box} className="sk-box">
        {empty ? (
          <div className="empty"><b>No pages with {unit} in this period.</b></div>
        ) : (
          <svg width={svgW} height={svgH} role="img" aria-label={`Flow of ${unit} from the domain through ${DEPTH} path levels, Web − GenAI and GenAI`} data-testid="sankey">
            <g transform={`translate(${LEFT},${TOP})`}>
              {Array.from({ length: data.columns }, (_, c) => (
                <text key={c} className="sk-col" x={c === 0 ? xs[c] : xs[c] + NODE_W} y={-8} textAnchor={c === 0 ? 'start' : 'end'}>{colName(c)}</text>
              ))}
              <g className="sk-links">
                {geo.ends.map((e) => {
                  const id = e.link.source + '>' + e.link.target;
                  const base = dimLink(id) * 0.55;
                  return (
                    <g key={id} data-link={id} data-source={e.link.source} data-target={e.link.target} data-web={e.link.web} data-ai={e.link.ai} onPointerEnter={() => setHover({ link: id })} onPointerLeave={() => setHover(null)}>
                      <title>{tip(`${data.nodes.find((n) => n.id === e.link.source)!.name} → ${data.nodes.find((n) => n.id === e.link.target)!.name}`, e.link.web, e.link.ai)}</title>
                      <path className="sk-ai" d={ribbon(e.x0, e.x1, e.y0, e.y1, e.hai)} fill={COLORS.ai} fillOpacity={base * op.ai} />
                      <path className="sk-classic" d={ribbon(e.x0, e.x1, e.y0 + e.hai, e.y1 + e.hai, e.h - e.hai)} fill={COLORS.classic} fillOpacity={base * op.classic} />
                    </g>
                  );
                })}
              </g>
              <g className="sk-nodes">
                {data.nodes.map((n) => {
                  const p = geo.place.get(n.id)!;
                  const o = dimNode(n.id);
                  const right = n.col === 0;
                  return (
                    <g key={n.id} data-node={n.id} data-col={n.col} data-web={n.web} data-ai={n.ai} data-name={n.name} onPointerEnter={() => setHover({ node: n.id })} onPointerLeave={() => setHover(null)}>
                      <title>{tip(n.title, n.web, n.ai)}</title>
                      {/* one neutral colour: a node only marks where a stream ends and splits; the two sources are in the ribbons */}
                      <rect className="sk-bar" x={p.x} y={p.y} width={NODE_W} height={p.h} fillOpacity={o} />
                      <text className="sk-label" x={right ? p.x + NODE_W + LABEL_GAP : p.x - LABEL_GAP} y={p.y + Math.min(p.h / 2, 14) + 4} opacity={o} textAnchor={right ? 'start' : 'end'}>
                        {n.name || '/'}
                        <tspan className="sk-val" dx={VALUE_GAP}>{fmtCompact(n.web)}</tspan>
                      </text>
                    </g>
                  );
                })}
              </g>
            </g>
          </svg>
        )}
      </div>
      <p className="sk-note">
        {!empty && <>A name stands on the ribbon that leads to it; the bar ends it, and it splits after the bar. Width is Web {unit}: in every ribbon GenAI runs on top, Web − GenAI below. {fmtInt(data.total.web)} Web, {fmtInt(data.total.ai)} GenAI ({fmtPct(data.total.web > 0 ? data.total.ai / data.total.web : null)}). </>}
        The biggest {top} paths of every level are shown, the rest of a level is one "other" node. Paths deeper than {DEPTH} levels are counted in their level-{DEPTH} path. Page-level data, so the totals can differ from the property totals.
      </p>
    </div>
  );
}
