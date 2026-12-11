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
    <div className="kpi">
      <div className="kpi-title">{p.title}</div>
      <div className="kpi-value">{p.value}</div>
      <div className="kpi-foot">
        {p.d && <span className={p.d.up >= 0 ? 'up' : 'down'}>{p.d.text}</span>}
        {p.note && <span className="muted"> {p.note}</span>}
      </div>
    </div>
  );
}

function ctrs(t: Totals) {
  return [
    { name: 'Web', v: ratio(t.wc, t.wi) },
    { name: 'GenAI', v: ratio(t.ac, t.ai) },
    { name: 'Web − GenAI', v: ratio(t.wc - t.ac, t.wi - t.ai) },
  ];
}

function CtrCard({ cur, prev }: Props) {
  const now = ctrs(cur);
  const before = prev ? ctrs(prev) : null;
  return (
    <div className="kpi">
      <div className="kpi-title">CTR (clicks / impressions)</div>
      {now.map((r, i) => {
        const d = before && r.v !== null && before[i].v !== null ? (r.v - before[i].v!) * 100 : null;
        return (
          <div className="ctr-row" key={r.name}>
            <span className="muted">{r.name}</span>
            <b>{fmtPct(r.v, 2)}</b>
            {d !== null && <span className={d >= 0 ? 'up' : 'down'}>{(d >= 0 ? '+' : '') + d.toFixed(2)} pp</span>}
          </div>
        );
      })}
    </div>
  );
}

export function Kpis({ cur, prev }: Props) {
  const cc = cur.wc - cur.ac;
  const pcc = prev ? prev.wc - prev.ac : null;
  const share = ratio(cur.ac, cur.wc);
  const pshare = prev ? ratio(prev.ac, prev.wc) : null;
  const vs = prev ? ' vs previous period' : '';
  return (
    <div className="kpis">
      <Card title="Web clicks" value={fmtInt(cur.wc)} d={delta(cur.wc, prev?.wc, false)} note={vs} />
      <Card title="GenAI clicks" value={fmtInt(cur.ac)} d={delta(cur.ac, prev?.ac, false)} note={vs} />
      <Card title="Web − GenAI clicks" value={fmtInt(cc)} d={delta(cc, pcc, false)} note={vs} />
      <Card title="GenAI share of clicks" value={fmtPct(share)} d={delta(share, pshare, true)} note={vs} />
      <CtrCard cur={cur} prev={prev} />
    </div>
  );
}
