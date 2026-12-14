import { ratio, type Totals } from '../model/aggregate';
import { fmtInt, fmtPct } from './theme';

interface Props {
  cur: Totals;
  prev: Totals | null;
}

function delta(cur: number | null, prev: number | null | undefined, pct: boolean) {
  if (cur === null || prev === null || prev === undefined) return null;
  if (pct) return { text: ((cur - prev) * 100).toFixed(1) + ' pp', up: cur - prev };
  if (prev === 0) return null;
  const d = (cur - prev) / prev;
  return { text: (d >= 0 ? '+' : '') + (d * 100).toFixed(1) + '%', up: d };
}

function Card(p: { title: string; value: string; d: ReturnType<typeof delta>; note?: string }) {
  return (
    <div className="kpi clicks">
      <div className="kpi-title">{p.title}</div>
      <div className="kpi-value">{p.value}</div>
      <div className="kpi-foot">
        {p.d && <span className={p.d.up >= 0 ? 'up' : 'down'}>{p.d.text}</span>}
        {p.note && <span className="muted"> {p.note}</span>}
      </div>
    </div>
  );
}

const NAMES = ['Web', 'GenAI', 'Web − GenAI'];
const impressions = (t: Totals): (number | null)[] => [t.wi, t.ai, t.wi - t.ai];
const ctrs = (t: Totals): (number | null)[] => [ratio(t.wc, t.wi), ratio(t.ac, t.ai), ratio(t.wc - t.ac, t.wi - t.ai)];

/** One metric with a line for each source, in the metric's Search Console colour. */
function SourcesCard(p: {
  kind: 'impressions' | 'ctr';
  title: string;
  now: (number | null)[];
  before: (number | null)[] | null;
  format: (v: number | null) => string;
}) {
  return (
    <div className={`kpi ${p.kind}`}>
      <div className="kpi-title">{p.title}</div>
      {p.now.map((v, i) => {
        // a CTR changes by percentage points, impressions by percent
        const d = p.before ? delta(v, p.before[i], p.kind === 'ctr') : null;
        const text = d && p.kind === 'ctr' ? (d.up >= 0 ? '+' : '') + (d.up * 100).toFixed(2) + ' pp' : d?.text;
        return (
          <div className={`${p.kind}-row source-row`} key={NAMES[i]}>
            <span className="muted">{NAMES[i]}</span>
            <b>{p.format(v)}</b>
            {d && <span className={d.up >= 0 ? 'up' : 'down'}>{text}</span>}
          </div>
        );
      })}
    </div>
  );
}

export function Kpis({ cur, prev, versus }: Props & { versus: string }) {
  const cc = cur.wc - cur.ac;
  const pcc = prev ? prev.wc - prev.ac : null;
  const share = ratio(cur.ac, cur.wc);
  const pshare = prev ? ratio(prev.ac, prev.wc) : null;
  const vs = prev ? ' ' + versus : '';
  return (
    <div className="kpis">
      <Card title="Web clicks" value={fmtInt(cur.wc)} d={delta(cur.wc, prev?.wc, false)} note={vs} />
      <Card title="GenAI clicks" value={fmtInt(cur.ac)} d={delta(cur.ac, prev?.ac, false)} note={vs} />
      <Card title="Web − GenAI clicks" value={fmtInt(cc)} d={delta(cc, pcc, false)} note={vs} />
      <Card title="GenAI share of clicks" value={fmtPct(share)} d={delta(share, pshare, true)} note={vs} />
      <SourcesCard kind="impressions" title="Impressions" now={impressions(cur)} before={prev && impressions(prev)} format={fmtInt} />
      <SourcesCard kind="ctr" title="CTR (clicks / impressions)" now={ctrs(cur)} before={prev && ctrs(prev)} format={(v) => fmtPct(v, 2)} />
    </div>
  );
}
