import { ratio, type Totals } from '../model/aggregate';
import { SHADES, fmtInt, fmtPct } from './theme';

/** One compared thing (URL, section, path level or domain), in the colour of its lines in the charts. */
export interface KpiItem {
  name: string;
  color: string;
  cur: Totals;
  prev: Totals | null;
}

interface Props {
  cur: Totals;
  prev: Totals | null;
  versus: string;
  items: KpiItem[]; // empty unless something is compared
}

/** A change: of a number in percent, of a ratio in percentage points. */
function delta(cur: number | null, prev: number | null | undefined, pct: boolean, digits = 1) {
  if (cur === null || prev === null || prev === undefined) return null;
  const up = pct ? cur - prev : prev === 0 ? null : (cur - prev) / prev;
  if (up === null) return null;
  return { text: (up >= 0 ? '+' : '') + (up * 100).toFixed(digits) + (pct ? ' pp' : '%'), up };
}

type Delta = ReturnType<typeof delta>;
const Change = ({ d }: { d: Delta }) => (d ? <span className={d.up >= 0 ? 'up' : 'down'}>{d.text}</span> : null);

/** `color` overrides the group's mark where a whole card is about one source. */
const Name = ({ item, color = item.color }: { item: KpiItem; color?: string }) => (
  <th scope="row">
    <span className="kpi-name" title={item.name}>
      {color && <i style={{ background: color }} />}
      <span>{item.name}</span>
    </span>
  </th>
);

/** The four click numbers. Compared items get a row each under the total, in the shade of their line of that source. */
const CLICKS: { title: string; source: keyof typeof SHADES; value: (t: Totals) => number | null; share?: true }[] = [
  { title: 'Web clicks', source: 'Web', value: (t) => t.wc },
  { title: 'GenAI clicks', source: 'GenAI', value: (t) => t.ac },
  { title: 'Web − GenAI clicks', source: 'Web − GenAI', value: (t) => t.wc - t.ac },
  { title: 'GenAI share of clicks', source: 'GenAI', value: (t) => ratio(t.ac, t.wc), share: true },
];

const NAMES = ['Web', 'GenAI', 'Web − GenAI'];
const impressions = (t: Totals): (number | null)[] => [t.wi, t.ai, t.wi - t.ai];
const ctrs = (t: Totals): (number | null)[] => [ratio(t.wc, t.wi), ratio(t.ac, t.ai), ratio(t.wc - t.ac, t.wi - t.ai)];

/** The two cards with a number for each source, in the metric's Search Console colour. */
const SOURCES = [
  { kind: 'impressions', title: 'Impressions', values: impressions, format: fmtInt, pct: false, digits: 1 },
  { kind: 'ctr', title: 'CTR (clicks / impressions)', values: ctrs, format: (v: number | null) => fmtPct(v, 2), pct: true, digits: 2 },
] as const;

export function Kpis({ cur, prev, versus, items }: Props) {
  const compare = items.length > 0;
  return (
    <div className={compare ? 'kpis compare' : 'kpis'}>
      {CLICKS.map((c) => {
        const format = c.share ? (v: number | null) => fmtPct(v) : fmtInt;
        const change = (now: Totals, before: Totals | null) => delta(c.value(now), before && c.value(before), !!c.share);
        return (
          <div className="kpi clicks" key={c.title}>
            <div className="kpi-title">{c.title}{compare && ' · total'}</div>
            <div className="kpi-value">{format(c.value(cur))}</div>
            <div className="kpi-foot">
              <Change d={change(cur, prev)} />
              {prev && <span className="muted"> {versus}</span>}
            </div>
            {compare && (
              <table className="kpi-table">
                <tbody>
                  {items.map((i, n) => (
                    <tr key={n}>
                      <Name item={i} color={SHADES[c.source][items.length > 1 ? n : 0]} />
                      <td><b>{format(c.value(i.cur))}</b></td>
                      {prev && <td><Change d={change(i.cur, i.prev)} /></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      })}
      {SOURCES.map((s) => {
        const change = (now: Totals, before: Totals | null, k: number) => delta(s.values(now)[k], before && s.values(before)[k], s.pct, s.digits);
        return (
          <div className={`kpi ${s.kind}`} key={s.kind}>
            <div className="kpi-title">{s.title}{compare && prev && ` · ${versus}`}</div>
            {!compare &&
              NAMES.map((name, k) => (
                <div className={`${s.kind}-row source-row`} key={name}>
                  <span className="muted">{name}</span>
                  <b>{s.format(s.values(cur)[k])}</b>
                  <Change d={change(cur, prev, k)} />
                </div>
              ))}
            {compare && (
              <table className="kpi-table sources">
                <thead>
                  <tr>
                    <th />
                    {NAMES.map((name) => <th key={name} colSpan={prev ? 2 : 1}>{name}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {[{ name: 'Total', color: '', cur, prev }, ...items].map((i, n) => (
                    <tr key={n} className={n === 0 ? 'total' : undefined}>
                      {n === 0 ? <th scope="row">Total</th> : <Name item={i} />}
                      {NAMES.map((name, k) => [
                        <td key={name}><b>{s.format(s.values(i.cur)[k])}</b></td>,
                        prev && <td key={name + ' change'} className="change"><Change d={change(i.cur, i.prev, k)} /></td>,
                      ])}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      })}
    </div>
  );
}
