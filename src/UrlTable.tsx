import { useEffect, useMemo, useState } from 'react';
import { fmtInt, fmtPct } from './charts/theme';
import { METRICS, SOURCES, cellChange, cellValue, hasColumn, isRatio, type TableMetric, type TableSource, type Sums, type UrlRow } from './model/table';

export const PAGE_SIZES = [10, 25, 50];

/** What the table shows, remembered across reloads. */
export interface TableView {
  metrics: TableMetric[];
  sources: TableSource[];
  delta: boolean;
  ofAll: boolean; // the share of each row in a total, for clicks and impressions
  base: 'all' | 'filter'; // the total: every page of the domain(s), or only the rows of the table (or of its tab)
  size: number;
}

export const defaultView: TableView = { metrics: ['clicks', 'impressions'], sources: ['web', 'genai'], delta: true, ofAll: true, base: 'all', size: 10 };

/** A stored view with anything unknown dropped. */
export function readView(v: Partial<TableView> | undefined): TableView {
  const metrics = METRICS.filter((m) => v?.metrics?.includes(m));
  const sources = SOURCES.filter((s) => v?.sources?.includes(s));
  return {
    metrics: metrics.length ? metrics : defaultView.metrics,
    sources: sources.length ? sources : defaultView.sources,
    delta: v?.delta ?? defaultView.delta,
    ofAll: v?.ofAll ?? defaultView.ofAll,
    base: v?.base === 'filter' ? 'filter' : defaultView.base,
    size: PAGE_SIZES.includes(v?.size ?? 0) ? v!.size! : defaultView.size,
  };
}

const METRIC_NAME: Record<TableMetric, string> = { clicks: 'Clicks', impressions: 'Impressions', ctr: 'CTR' };
const SOURCE_NAME: Record<TableSource, string> = { web: 'Web', genai: 'GenAI', rest: 'Web − GenAI', share: 'GenAI share' };
const SOURCE_TITLE: Partial<Record<TableSource, string>> = { share: 'GenAI as a share of Web, for clicks and impressions' };

interface Column {
  id: string;
  metric: TableMetric;
  source: TableSource;
  change: boolean;
  ofAll: boolean; // the row's part of the column total
  first: boolean; // first column of its metric
}

interface Sort {
  id: string; // a column id or 'url'
  down: boolean;
}

interface Props {
  rows: UrlRow[];
  lines: { name: string; color: string }[]; // the compared chart lines, empty otherwise
  tabs: boolean; // one tab per line (not when each line is a single URL)
  versus: string | null; // "vs previous period", null without a comparison
  whole: Sums; // every page of the selected domain(s) in the period, before any filter
  wholeByTab: Sums[] | null; // when tabs are domains: each domain's own whole
  narrowed: boolean; // a URL filter, path level or picked pages or sections leave only part of the pages
  view: TableView;
  onView: (v: TableView) => void;
}

const short = (u: string) => u.replace(/^https:\/\/(www\.)?/, '');

/** `totals` holds, per column id, the sum over all rows the table holds now (not only the page shown). */
const value = (row: UrlRow, c: Column, totals: Map<string, number>) => {
  if (c.change) return cellChange(row, c.metric, c.source);
  const v = cellValue(row.cur, c.metric, c.source);
  if (!c.ofAll) return v;
  const all = totals.get(c.id) ?? 0;
  return v === null || all <= 0 ? null : v / all;
};

/** A part too small to show as 0.0% still says it is not nothing. */
const part = (v: number | null) => (v !== null && v > 0 && v < 0.0005 ? '<0.1%' : fmtPct(v, 1));

/** The share of the total is offered where numbers add up: clicks and impressions of a source, not a ratio. */
const addsUp = (metric: TableMetric, source: TableSource) => !isRatio(metric, source);

function ChangeCell({ row, c }: { row: UrlRow; c: Column }) {
  const d = cellChange(row, c.metric, c.source);
  if (d === null) return <span className="muted">—</span>;
  if (d === Infinity) {
    return row.seen.prev
      ? <span className="up" title="0 in the compared period">from 0</span>
      : <span className="up" title="No data for this URL in the compared period">new</span>;
  }
  const ratio = isRatio(c.metric, c.source);
  const digits = c.metric === 'ctr' ? 2 : 1;
  const text = Math.abs(d * 100).toFixed(digits);
  const flat = Number(text) === 0;
  return (
    <span className={flat ? 'muted' : d > 0 ? 'up' : 'down'}>
      {flat ? '' : d > 0 ? '+' : '−'}{text}{ratio ? ' pp' : '%'}
    </span>
  );
}

export function UrlTable({ rows, lines, tabs, versus, whole, wholeByTab, narrowed, view, onView }: Props) {
  const [tab, setTab] = useState(-1); // -1 = all lines
  const [sort, setSort] = useState<Sort | null>(null); // null = the first number column, largest first
  const [page, setPage] = useState(0);
  const withTabs = tabs && lines.length > 1;
  const active = withTabs && tab < lines.length ? tab : -1;
  const linesKey = lines.map((l) => l.name).join('|');

  // CTR says little without the number of impressions behind it
  const metrics = METRICS.filter((m) => view.metrics.includes(m) || (m === 'impressions' && view.metrics.includes('ctr')));
  const sources = SOURCES.filter((s) => view.sources.includes(s));
  const delta = versus !== null && view.delta;
  const columns: Column[] = metrics.flatMap((metric) =>
    sources.filter((source) => hasColumn(metric, source)).flatMap((source, k) => {
      const col = { id: `${metric}.${source}`, metric, source, change: false, ofAll: false, first: k === 0 };
      return [
        col,
        ...(view.ofAll && addsUp(metric, source) ? [{ ...col, id: col.id + '.ofall', ofAll: true, first: false }] : []),
        ...(delta ? [{ ...col, id: col.id + '.change', change: true, first: false }] : []),
      ];
    }),
  );
  // a metric without a column (CTR with nothing but the share chosen) has no heading either
  const groups = metrics.map((m) => ({ metric: m, span: columns.filter((c) => c.metric === m).length })).filter((g) => g.span > 0);
  // a sort by a column that is hidden now falls back to the default
  const by: Sort = sort && (sort.id === 'url' || columns.some((c) => c.id === sort.id)) ? sort : { id: columns[0].id, down: true };

  const own = useMemo(() => (active < 0 ? rows : rows.filter((r) => r.lines.includes(active))), [rows, active]);
  // without a filter there is nothing "of filter" could mean; the stored choice comes back with the next filter
  const base = narrowed ? view.base : 'all';
  // what the share columns divide by: every page of the domain (of the tab's domain), or the rows of the table or tab
  const site = active >= 0 && wholeByTab ? wholeByTab[active] : whole;
  const totals = useMemo(
    () => new Map(columns.filter((c) => c.ofAll).map((c) => [c.id, base === 'all' ? cellValue(site, c.metric, c.source) ?? 0 : own.reduce((s, r) => s + (cellValue(r.cur, c.metric, c.source) ?? 0), 0)])),
    [own, site, base, columns.map((c) => c.id).join()], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.id === by.id);
    const sign = by.down ? -1 : 1;
    const tie = (a: UrlRow, b: UrlRow) => b.cur.wi - a.cur.wi || a.url.localeCompare(b.url);
    return [...own].sort((a, b) => {
      if (!col) return sign * short(a.url).localeCompare(short(b.url)) || tie(a, b);
      const x = value(a, col, totals);
      const y = value(b, col, totals);
      // no value goes to the end in either direction
      if (x === null || y === null) return x === y ? tie(a, b) : x === null ? 1 : -1;
      return x === y ? tie(a, b) : sign * (x < y ? -1 : 1);
    });
  }, [own, totals, by.id, by.down]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setTab(-1), [linesKey]);
  useEffect(() => setPage(0), [rows, active, by.id, by.down, view.size]);

  const pages = Math.max(1, Math.ceil(sorted.length / view.size));
  const at = Math.min(page, pages - 1);
  const shown = sorted.slice(at * view.size, (at + 1) * view.size);
  const gone = versus === null ? 0 : sorted.filter((r) => !r.seen.cur).length;
  const count = (i: number) => (i < 0 ? rows.length : rows.filter((r) => r.lines.includes(i)).length);

  const toggle = <T extends string>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const head = (id: string, text: string, title?: string) => (
    <button
      className="sort"
      title={title}
      onClick={() => setSort({ id, down: by.id === id ? !by.down : id !== 'url' })}
    >
      {text}<span className="arrow" aria-hidden="true">{by.id === id ? (by.down ? '▼' : '▲') : ''}</span>
    </button>
  );
  const ariaSort = (id: string) => (by.id === id ? (by.down ? 'descending' : 'ascending') : undefined);

  return (
    <div className="card urls">
      <div className="url-tools">
        <span className="pick" role="group" aria-label="Metrics">
          <span className="muted">Metrics</span>
          {METRICS.map((m) => {
            const forced = m === 'impressions' && view.metrics.includes('ctr');
            const on = metrics.includes(m);
            return (
              <label key={m} title={forced ? 'Shown together with CTR' : ''}>
                {/* leaving CTR when it was the only choice keeps the impressions that came with it */}
                <input
                  type="checkbox"
                  checked={on}
                  disabled={forced || (on && m !== 'ctr' && view.metrics.length === 1)}
                  onChange={() => { const next = toggle(view.metrics, m); onView({ ...view, metrics: next.length ? next : ['impressions'] }); }}
                />
                {METRIC_NAME[m]}
              </label>
            );
          })}
        </span>
        <span className="pick" role="group" aria-label="Sources">
          <span className="muted">Sources</span>
          {SOURCES.map((s) => (
            <label key={s} title={SOURCE_TITLE[s]}>
              <input type="checkbox" checked={view.sources.includes(s)} disabled={view.sources.includes(s) && view.sources.length === 1} onChange={() => onView({ ...view, sources: toggle(view.sources, s) })} />
              {SOURCE_NAME[s]}
            </label>
          ))}
        </span>
        <span className="pick">
          <label title="A column with each row's part of a total, for clicks and impressions">
            <input type="checkbox" checked={view.ofAll} onChange={(e) => onView({ ...view, ofAll: e.target.checked })} />
            Share %
          </label>
          <span className="seg base" role="group" aria-label="Share of what">
            {(['all', 'filter'] as const).map((b) => (
              <button
                key={b}
                className={base === b ? 'on' : ''}
                aria-pressed={base === b}
                disabled={!view.ofAll || (b === 'filter' && !narrowed)}
                title={b === 'filter' && !narrowed ? 'No filter is applied: URL filter, path level, picked pages or sections' : b === 'all' ? 'Part of all pages of the domain in the period, whatever is filtered' : 'Part of the rows the table holds now, after the filters (and of the chosen tab)'}
                onClick={() => onView({ ...view, base: b })}
              >
                of {b}
              </button>
            ))}
          </span>
        </span>
        {versus !== null && (
          <span className="pick">
            <label>
              <input type="checkbox" checked={view.delta} onChange={(e) => onView({ ...view, delta: e.target.checked })} />
              Δ {versus}
            </label>
          </span>
        )}
      </div>

      {withTabs && (
        <div className="url-tabs" role="tablist">
          {[{ name: 'All', color: '' }, ...lines].map((l, n) => (
            <button key={n} role="tab" aria-selected={active === n - 1} className={active === n - 1 ? 'on' : ''} onClick={() => setTab(n - 1)}>
              {l.color && <i style={{ background: l.color }} />}
              {l.name} <span className="muted">{fmtInt(count(n - 1))}</span>
            </button>
          ))}
        </div>
      )}

      <div className="url-scroll">
        <table className="url-table">
          <thead>
            <tr>
              <th rowSpan={2} className="url" aria-sort={ariaSort('url')}>{head('url', 'URL')}</th>
              {groups.map((g) => (
                <th key={g.metric} colSpan={g.span} className="metric first">{METRIC_NAME[g.metric]}</th>
              ))}
            </tr>
            <tr>
              {columns.map((c) => (
                <th key={c.id} className={c.first ? 'first' : undefined} aria-sort={ariaSort(c.id)}>
                  {head(c.id, c.change ? 'Δ' : c.ofAll ? `% of ${base}` : SOURCE_NAME[c.source], c.change ? `Sort by the change of ${SOURCE_NAME[c.source]} ${METRIC_NAME[c.metric]}` : c.ofAll ? `Part of ${base === 'all' ? 'all pages' : 'the filtered rows'}: ${SOURCE_NAME[c.source]} ${METRIC_NAME[c.metric].toLowerCase()}` : SOURCE_TITLE[c.source])}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.lines.join(',') + ' ' + r.url}>
                <th scope="row" className="url">
                  <span className="url-cell">
                    {lines.length > 0 && (
                      <span className="marks">
                        {r.lines.map((i) => <i key={i} style={{ background: lines[i]?.color }} title={lines[i]?.name} />)}
                      </span>
                    )}
                    <a href={r.url} target="_blank" rel="noreferrer" title={r.url}>{short(r.url)}</a>
                  </span>
                </th>
                {columns.map((c) => (
                  <td key={c.id} className={c.first ? 'first' : undefined}>
                    {c.change ? <ChangeCell row={r} c={c} /> : c.ofAll ? <span className="muted">{part(value(r, c, totals))}</span> : isRatio(c.metric, c.source) ? fmtPct(value(r, c, totals), c.metric === 'ctr' ? 2 : 1) : fmtInt(value(r, c, totals))}
                  </td>
                ))}
              </tr>
            ))}
            {!shown.length && (
              <tr><td className="none" colSpan={columns.length + 1}>No URLs.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="url-foot">
        <span>
          {sorted.length ? `${fmtInt(at * view.size + 1)}–${fmtInt(at * view.size + shown.length)} of ${fmtInt(sorted.length)} rows` : '0 rows'}
          {gone > 0 && <span className="muted"> · {fmtInt(gone)} with data only in the compared period</span>}
        </span>
        <span className="grow" />
        <label>
          Rows per page{' '}
          <select value={view.size} onChange={(e) => onView({ ...view, size: Number(e.target.value) })}>
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <span className="pager">
          <button aria-label="First page" disabled={at === 0} onClick={() => setPage(0)}>«</button>
          <button aria-label="Previous page" disabled={at === 0} onClick={() => setPage(at - 1)}>‹</button>
          <span>Page {fmtInt(at + 1)} of {fmtInt(pages)}</span>
          <button aria-label="Next page" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>›</button>
          <button aria-label="Last page" disabled={at >= pages - 1} onClick={() => setPage(pages - 1)}>»</button>
        </span>
      </div>
      <div className="muted small">Page-level data: the rows do not have to add up to the cards. The moving average and the chart legend do not change the table.</div>
    </div>
  );
}
