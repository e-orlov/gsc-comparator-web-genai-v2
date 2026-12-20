import { useEffect, useMemo, useRef, useState } from 'react';
import { AuthError, isSignedIn, restoreSession, signIn, signOut } from './gsc/auth';
import { listSites, type SearchType } from './gsc/api';
import { dedupeProperties, label, type PropertyList } from './gsc/properties';
import { clearCache, loadRaw, type Raw } from './gsc/loader';
import { buildRows, mergeBuilt, type Built } from './model/rows';
import {
  compileUrlFilter, dailyFromMap, dailySeries, filterRows, inSection, languageShare, pathLevel, sectionsOf, totalsFor, totalsFromDays, totalsFromMap, type UrlFilter, type UrlMode, urlFilterError,
} from './model/aggregate';
import { AI_START, PRESETS, addDays, lastFinalDate, periodLength, periodProblem, presetLabel, presetPeriod, comparisonPeriod, comparisonProblem, type Comparison, type Preset } from './lib/dates';
import { makeDemoRaw } from './demo';
import { Kpis } from './charts/Kpis';
import { SERIES, isComparison, type ChartMetric, type Group, type Metric, type ShareBy } from './charts/TrendChart';
import { GROUP_MARKS, MAX_LINES, fmtInt } from './charts/theme';
import { TrendStack } from './charts/TrendStack';
import { PathSankey } from './charts/PathSankey';
import type { SankeyBy, SankeySource } from './model/sankey';
import { csvByDay, csvByUrl, download, type ViewRow } from './export';
import { Picker, type SelMode } from './Picker';
import { UrlTable, readView, type TableView } from './UrlTable';
import { emptyUrlRow, sumByUrl, sumRows, type UrlRow } from './model/table';
import { CLICK_RATES, activePages, clicksNeeded, type ClickRate } from './model/activity';

const DEMO = new URLSearchParams(location.search).has('demo');
// last used settings survive a reload (never used in demo mode)
type Unit = 'page' | 'section'; // what a row of "Path clusters" stands for
type Prefs = Partial<{ site: string; sites: string[]; siteMode: SelMode; type: SearchType; range: Preset; compare: boolean; cmp: Comparison | 'off'; hidden: string[]; smoothing: number; levels: number[]; levelMode: SelMode; unit: Unit; langChoice: Record<string, boolean>; selMode: SelMode; table: TableView; share: ShareBy; trend: boolean; flow: SankeyBy; hiddenSplit: string[]; trendSplit: boolean; log: boolean }>;
const PREF_KEY = 'gsc_prefs_v1';
const prefs: Prefs = DEMO ? {} : (() => { try { return JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}'); } catch { return {}; } })();

const TYPES: { v: SearchType; t: string }[] = [
  { v: 'web', t: 'Web' },
  { v: 'webMultimodal', t: 'Web multimodal' },
  { v: 'discover', t: 'Discover' },
];
const METRICS: Metric[] = ['clicks', 'impressions', 'ctr'];
const LEVELS = [
  { v: 0, t: '/' },
  { v: 1, t: '/1/' },
  { v: 2, t: '/1/2/' },
  { v: 3, t: '/1/2/3/' },
];
const levelName = (v: number) => LEVELS.find((l) => l.v === v)?.t ?? String(v);
const short = (u: string) => u.replace(/^https:\/\/(www\.)?/, '');
const COMPARISONS: { v: Comparison; label: string; title: string }[] = [
  { v: 'pop', label: 'PoP', title: 'Compare to the previous period' },
  { v: 'yoy', label: 'YoY', title: 'Year over year: the same days a year earlier' },
];
const LEAD_DAYS = 27; // loaded before the period so a 28-day average is complete on its first day
const METRIC_LABEL: Record<Metric, string> = { clicks: 'Total clicks', impressions: 'Total impressions', ctr: 'Average CTR' };
const URL_HINT: Record<UrlMode, string> = {
  all: 'type to filter, e.g. /blog/',
  startsWith: '/blog/ or example.com/blog',
  contains: 'e.g. /blog/',
  notContains: 'e.g. /tag/',
  equals: 'e.g. /blog/post',
  regex: String.raw`e.g. ^/de/.*\.html$`,
  notRegex: 'e.g. /(tag|page)/',
};
const URL_MODES: { v: UrlMode; t: string }[] = [
  { v: 'all', t: 'All URLs' },
  { v: 'startsWith', t: 'URL begins with' },
  { v: 'contains', t: 'URL contains' },
  { v: 'notContains', t: 'URL does not contain' },
  { v: 'equals', t: 'URL is exactly' },
  { v: 'regex', t: 'URL matches regex' },
  { v: 'notRegex', t: "URL doesn't match regex" },
];

export default function App() {
  const [signed, setSigned] = useState(DEMO || isSignedIn());
  const [props, setProps] = useState<PropertyList | null>(DEMO ? { usable: [{ siteUrl: 'sc-domain:demo.example', permissionLevel: 'siteOwner' }], hidden: [] } : null);
  // at least one property is selected; `site` was the single-property setting of earlier versions
  const [sites, setSites] = useState<string[]>(DEMO ? ['sc-domain:demo.example'] : prefs.sites ?? (prefs.site ? [prefs.site] : []));
  const [siteMode, setSiteMode] = useState<SelMode>(prefs.siteMode ?? 'sum');
  const sitesKey = sites.join('|');
  const [type, setType] = useState<SearchType>(prefs.type ?? 'web');
  const [range, setRange] = useState<Preset>(() => (prefs.range && PRESETS.includes(prefs.range) && !periodProblem(presetPeriod(prefs.range)) ? prefs.range : '1m'));
  // `compare` was the on/off setting of earlier versions
  const [cmp, setCmp] = useState<Comparison | 'off'>(prefs.cmp ?? (prefs.compare === false ? 'off' : 'pop'));
  const [hidden, setHidden] = useState<string[]>(prefs.hidden ?? []);
  // Several compared lines get their own choice of sources, with one source on at first: three sources of four lines
  // each, with trends and a previous period, are up to 36 lines. A single line keeps the choice it always had.
  const [hiddenSplit, setHiddenSplit] = useState<string[]>(Array.isArray(prefs.hiddenSplit) ? prefs.hiddenSplit : ['GenAI', 'Web − GenAI']);
  const [trendSplit, setTrendSplit] = useState(prefs.trendSplit === true);
  const [logScale, setLogScale] = useState(prefs.log === true);
  // the legends of all charts share this; the last visible series cannot be switched off
  const toggleSeries = (s: string) =>
    (splitLines ? setHiddenSplit : setHidden)((h) => (h.includes(s) ? h.filter((x) => x !== s) : h.length < SERIES.length - 1 ? [...h, s] : h));
  const [smoothing, setSmoothing] = useState([1, 7, 28].includes(prefs.smoothing!) ? prefs.smoothing! : 7);
  const [urlF, setUrlF] = useState<UrlFilter>({ mode: 'all', text: '' });
  const [levels, setLevels] = useState<number[]>(prefs.levels?.length ? prefs.levels : [0]);
  const [levelMode, setLevelMode] = useState<SelMode>(prefs.levelMode ?? 'sum');
  const [unit, setUnit] = useState<Unit>(prefs.unit ?? 'page');
  // "ignore language prefix", per property selection: the user's choice, else what the loaded URLs suggest
  const [langChoice, setLangChoice] = useState<Record<string, boolean>>(prefs.langChoice ?? {});
  const [langAuto, setLangAuto] = useState<Record<string, boolean>>({});
  const langKey = [...sites].sort().join('|');
  const skipLang = langChoice[langKey] ?? langAuto[langKey] ?? false;
  const [selected, setSelected] = useState<string[]>([]);
  const [selMode, setSelMode] = useState<SelMode>(prefs.selMode ?? 'sum');
  const [tableView, setTableView] = useState<TableView>(() => readView(prefs.table));
  const [flowBy, setFlowBy] = useState<SankeyBy>(prefs.flow === 'clicks' ? 'clicks' : 'impressions');
  const [trendOn, setTrendOn] = useState(prefs.trend !== false);
  const [shareBy, setShareBy] = useState<ShareBy>(prefs.share === 'clicks' ? 'clicks' : 'impressions');
  const [parts, setParts] = useState<{ site: string; built: Built }[] | null>(null); // one per selected property
  const cache = useRef(new Map<string, Built>()); // adding a property does not reload the others
  const built = useMemo(() => (parts ? mergeBuilt(parts.map((p) => p.built)) : null), [parts]);
  const [progress, setProgress] = useState<{ done: number; total: number; step: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);

  const period = useMemo(() => presetPeriod(range), [range]);
  // the chosen comparison, as long as there is data for it
  const comparison = cmp !== 'off' && !comparisonProblem(period, cmp) ? cmp : null;
  const comparing = comparison !== null;
  const prevPeriod = useMemo(() => comparisonPeriod(period, comparison ?? 'pop'), [period, comparison]);
  const daily = range === '7d'; // a week is shown day by day; smoothing would flatten it
  const win = daily ? 1 : smoothing;

  const fail = (e: unknown) => {
    setError(e instanceof Error ? e.message : String(e));
    if (e instanceof AuthError) setSigned(false);
  };

  const loadProperties = async () => {
    const p = dedupeProperties(await listSites());
    setProps(p);
    setSites((s) => {
      const known = s.filter((x) => p.usable.some((u) => u.siteUrl === x));
      return known.length ? known : p.usable.slice(0, 1).map((u) => u.siteUrl);
    });
    setSigned(true);
  };

  const doSignIn = async () => {
    try {
      setError(null);
      await signIn();
      await loadProperties();
    } catch (e) {
      fail(e);
    }
  };

  useEffect(() => {
    if (!DEMO) localStorage.setItem(PREF_KEY, JSON.stringify({ sites, siteMode, type, range, hidden, smoothing, levels, levelMode, unit, langChoice, selMode, cmp, table: tableView, share: shareBy, trend: trendOn, flow: flowBy, hiddenSplit, trendSplit, log: logScale } satisfies Prefs));
  }, [sites, siteMode, type, range, cmp, hidden, smoothing, levels, levelMode, unit, langChoice, selMode, tableView, shareBy, trendOn, flowBy, hiddenSplit, trendSplit, logScale]);

  /** Leaves the account: the token and everything loaded from Search Console are removed from this browser. */
  const doSignOut = async () => {
    run.current++; // a load that is still running must not put data back
    setSigned(false);
    setProps(null);
    setParts(null);
    setSelected([]);
    setProgress(null);
    setError(null);
    cache.current.clear();
    try {
      await signOut();
      await clearCache();
    } catch (e) {
      fail(e);
    }
  };

  // a token from earlier (page reload, or Chrome's own in the extension) starts the dashboard without a click
  useEffect(() => {
    if (!DEMO && !props) restoreSession().then((ok) => (ok ? loadProperties() : undefined)).catch(fail);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // suggest ignoring a language prefix when it covers a noticeable part of the clicks; decided once per selection
  useEffect(() => {
    if (!parts || !built || parts.map((p) => p.site).sort().join('|') !== langKey || langKey in langAuto) return;
    setLangAuto((m) => ({ ...m, [langKey]: languageShare(built.rows) >= 0.05 }));
  }, [parts, built, langKey, langAuto]);

  // data load: one property after the other, to stay within the API quota
  useEffect(() => {
    if (!signed || !sites.length) return;
    const id = ++run.current;
    // each period with the days before it that the moving average needs; a year-earlier period is loaded on its own
    const lead = (p: { start: string }) => addDays(p.start, -LEAD_DAYS);
    const spans: [string, string][] =
      comparison === 'yoy' ? [[lead(prevPeriod), prevPeriod.end], [lead(period), period.end]] : [[lead(comparing ? prevPeriod : period), period.end]];
    setError(null);
    const job = async () => {
      const out: { site: string; built: Built }[] = [];
      for (const [n, site] of sites.entries()) {
        const key = [site, type, ...spans.flat()].join('|');
        let b = cache.current.get(key);
        if (!b) {
          const step = sites.length > 1 ? `${label(site)} (${n + 1}/${sites.length}) · ` : '';
          setProgress({ done: 0, total: 1, step });
          const raw: Raw = { web: [], ai: [], totWeb: [], totAi: [] };
          for (const [from, to] of spans) {
            const part: Raw = DEMO
              ? makeDemoRaw(from, to)
              : await loadRaw(site, type, from, to, (done, total) => id === run.current && setProgress({ done, total, step }));
            if (id !== run.current) return;
            for (const k of ['web', 'ai', 'totWeb', 'totAi'] as const) for (const row of part[k]) raw[k].push(row);
          }
          cache.current.set(key, (b = buildRows(raw)));
        }
        out.push({ site, built: b });
      }
      setParts(out);
    };
    job()
      .catch((e) => {
        if (id !== run.current) return;
        setParts(null); // the numbers on screen belong to the previous selection
        fail(e);
      })
      .finally(() => id === run.current && setProgress(null));
  }, [signed, sitesKey, type, range, comparison]); // eslint-disable-line react-hooks/exhaustive-deps

  // URL filter first, then the path level, then the pages or sections picked in the list
  const [rate, setRate] = useState<ClickRate>('all'); // how often a URL needs clicks to stay in; not remembered, like the URL filter
  const textRows = useMemo(() => (built ? filterRows(built.rows, urlF) : []), [built, urlF]);
  const urlRows = useMemo(() => {
    const keep = activePages(textRows, rate, period, comparing ? prevPeriod : null);
    return keep ? textRows.filter((r) => keep.has(r.page)) : textRows;
  }, [textRows, rate, period, comparing, prevPeriod]);
  const levelOf = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of urlRows) if (!m.has(r.page)) m.set(r.page, pathLevel(r.page, skipLang));
    return m;
  }, [urlRows, skipLang]);
  const allLevels = levels.includes(0); // "/" stands for every URL
  const levelRows = useMemo(() => {
    if (allLevels) return urlRows;
    // pages: exactly the chosen levels. Sections: everything that lies in a section of those levels
    const lowest = Math.min(...levels);
    return urlRows.filter((r) => (unit === 'page' ? levels.includes(levelOf.get(r.page)!) : levelOf.get(r.page)! >= lowest));
  }, [urlRows, levelOf, levels, allLevels, unit]);
  const rows = useMemo(() => {
    if (!selected.length) return levelRows;
    if (unit === 'page') {
      const set = new Set(selected);
      return levelRows.filter((r) => set.has(r.page));
    }
    const hit = new Map<string, boolean>(); // a page in two chosen sections counts once
    return levelRows.filter((r) => {
      let h = hit.get(r.page);
      if (h === undefined) hit.set(r.page, (h = selected.some((k) => inSection(r.page, k))));
      return h;
    });
  }, [levelRows, selected, unit]);
  // the path flow shows every level itself, so the path level of the sidebar does not apply; the URL filter and the picked pages or sections do
  const pathRows = useMemo(() => {
    if (!selected.length) return urlRows;
    if (unit === 'page') {
      const set = new Set(selected);
      return urlRows.filter((r) => set.has(r.page));
    }
    const hit = new Map<string, boolean>();
    return urlRows.filter((r) => {
      let h = hit.get(r.page);
      if (h === undefined) hit.set(r.page, (h = selected.some((k) => inSection(r.page, k))));
      return h;
    });
  }, [urlRows, selected, unit]);
  const sankeySources = useMemo<SankeySource[]>(() => {
    const keep = new Set(pathRows);
    return (parts ?? []).map((p) => ({ id: p.site, label: label(p.site), rows: p.built.rows.filter((r) => keep.has(r)) }));
  }, [parts, pathRows]);
  const urlList = useMemo(() => {
    const m = new Map<string, number>();
    const keys = new Map<string, string[]>();
    for (const r of levelRows) {
      if (r.date < period.start || r.date > period.end) continue;
      let k = keys.get(r.page);
      if (!k) {
        k = unit === 'page' ? [r.page] : sectionsOf(r.page, skipLang).filter((x) => allLevels || levels.includes(x.level)).map((x) => x.key);
        keys.set(r.page, k);
      }
      for (const key of k) m.set(key, (m.get(key) ?? 0) + r.wc);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [levelRows, period, unit, skipLang, levels, allLevels]);
  const comparingUrls = selMode === 'compare' && selected.length > 0;
  const comparingLevels = !comparingUrls && levelMode === 'compare' && levels.length > 1;

  // KPIs and charts use the exact property totals (as Search Console shows them); any URL
  // filter needs page data, so those views fall back to page-level rows
  const filtered = (urlF.mode !== 'all' && urlF.text.trim() !== '') || rate !== 'all' || !allLevels || comparingLevels || selected.length > 0;
  const exact = !!built && !filtered;
  const urlErr = urlFilterError(urlF);
  const urlOn = urlF.mode !== 'all' && urlF.text.trim() !== '';

  const cur = useMemo(() => {
    const pg = totalsFor(rows, period);
    return exact && built ? totalsFromMap(built.totals, period, pg.pages) : pg;
  }, [rows, period, exact, built]);
  const prev = useMemo(() => {
    if (!comparing) return null;
    const pg = totalsFor(rows, prevPeriod);
    return exact && built ? totalsFromMap(built.totals, prevPeriod, pg.pages) : pg;
  }, [rows, prevPeriod, comparing, exact, built]);
  // the charts compare one kind of thing at a time: picked pages or sections, else path levels, else domains
  const comparingSites = !comparingUrls && !comparingLevels && siteMode === 'compare' && (parts?.length ?? 0) > 1;

  // every setting that decides which numbers are on screen, shown once above the charts and the table.
  // Lines that are compared carry the colour they have in the charts and on the cards.
  type Chip = { key: string; text: string; title?: string; color?: string; clear?: () => void };
  // a mark only where there are several lines to tell apart
  const colorAt = (on: boolean, i: number, n: number) => (on && n > 1 && i < MAX_LINES ? GROUP_MARKS[i] : undefined);
  const lineNote = (on: boolean, n: number) => (n < 2 ? '' : on ? ', compared' : ', added up');
  const chipGroups: { name: string; chips: Chip[] }[] = [];
  chipGroups.push({
    name: 'Period',
    chips: [
      { key: 'period', text: `${presetLabel(range)}: ${period.start} to ${period.end}` },
      ...(comparing ? [{ key: 'vs', text: `${comparison === 'yoy' ? 'vs a year earlier' : 'vs previous period'}: ${prevPeriod.start} to ${prevPeriod.end}` }] : []),
    ],
  });
  chipGroups.push({ name: 'Search type', chips: [{ key: 'type', text: TYPES.find((t) => t.v === type)!.t, clear: type !== 'web' ? () => setType('web') : undefined }] });
  chipGroups.push({
    name: `Domain${sites.length > 1 ? 's' : ''}${lineNote(comparingSites, sites.length)}`,
    chips: sites.map((x, i) => ({
      key: 'site' + x, text: label(x), color: colorAt(comparingSites, i, sites.length),
      clear: sites.length > 1 ? () => { setSites(sites.filter((y) => y !== x)); setSelected([]); } : undefined,
    })),
  });
  if (levels.some((l) => l !== 0)) {
    chipGroups.push({
      name: `Path level${lineNote(comparingLevels, levels.length)}`,
      chips: [...levels].sort().map((l, i) => ({
        key: 'level' + l, text: levelName(l) === '/' ? '/ (all URLs)' : levelName(l), color: colorAt(comparingLevels, i, levels.length),
        clear: () => { const rest = levels.filter((x) => x !== l); setLevels(rest.length ? rest : [0]); setSelected([]); },
      })),
    });
  }
  if (selected.length) {
    chipGroups.push({
      name: `${unit === 'page' ? 'Page' : 'Section'}${selected.length > 1 ? 's' : ''}${lineNote(comparingUrls, selected.length)}`,
      chips: selected.map((u, i) => ({
        key: 'sel' + u, text: short(u) + (unit === 'section' ? '/*' : ''), title: u, color: colorAt(comparingUrls, i, selected.length),
        clear: () => setSelected(selected.filter((x) => x !== u)),
      })),
    });
  }
  if (urlOn) {
    chipGroups.push({ name: 'URL filter', chips: [{ key: 'url', text: `${URL_MODES.find((m) => m.v === urlF.mode)!.t}: ${urlF.text.trim()}`, clear: () => setUrlF({ mode: 'all', text: '' }) }] });
  }
  if (rate !== 'all') {
    const days = periodLength(period);
    chipGroups.push({
      name: 'Clicks',
      chips: [{
        key: 'rate',
        text: `${CLICK_RATES.find((r) => r.v === rate)!.t}: ${fmtInt(clicksNeeded(rate, period))}+ clicks in ${days} days`,
        title: comparing ? `Also kept: URLs that reach ${fmtInt(clicksNeeded(rate, prevPeriod))}+ clicks in the compared period (${periodLength(prevPeriod)} days)` : undefined,
        clear: () => setRate('all'),
      }],
    });
  }
  const canClear = urlOn || rate !== 'all' || levels.some((l) => l !== 0) || selected.length > 0 || type !== 'web' || sites.length > 1;
  const clearAll = () => { setUrlF({ mode: 'all', text: '' }); setRate('all'); setLevels([0]); setSelected([]); setType('web'); setSites(sites.slice(0, 1)); };
  const groups = useMemo<Group[]>(() => {
    if (!built || !parts) return [];
    const range = { start: addDays((comparing ? prevPeriod : period).start, -LEAD_DAYS), end: period.end };
    const series = (name: string, subset: typeof rows) => ({ name, days: dailySeries(subset, range, built.totals) });
    if (comparingUrls) {
      return selected.slice(0, MAX_LINES).map((u) =>
        unit === 'page' ? series(short(u), rows.filter((r) => r.page === u)) : series(short(u) + '/*', rows.filter((r) => inSection(r.page, u))),
      );
    }
    if (comparingLevels) {
      return [...levels].sort().map((l) => series(levelName(l), l === 0 ? rows : rows.filter((r) => levelOf.get(r.page) === l)));
    }
    if (comparingSites) {
      const keep = new Set(rows);
      return parts.slice(0, MAX_LINES).map((p) => ({
        name: label(p.site),
        days: exact ? dailyFromMap(p.built.totals, range) : dailySeries(p.built.rows.filter((r) => keep.has(r)), range, p.built.totals),
      }));
    }
    return [{ name: '', days: exact ? dailyFromMap(built.totals, range) : dailySeries(rows, range, built.totals) }];
  }, [rows, period, exact, built, parts, comparingUrls, comparingLevels, comparingSites, selected, unit, levels, levelOf, comparing, prevPeriod]); // prettier-ignore

  const splitLines = groups.length > 1; // several compared lines: the charts keep their own, quieter settings

  // one card row for every line the charts compare, added up from the same daily values
  const items = useMemo(
    () =>
      groups.length && isComparison(groups)
        ? groups.map((g, i) => ({ name: g.name, color: groups.length > 1 ? GROUP_MARKS[i] : '', cur: totalsFromDays(g.days, period), prev: comparing ? totalsFromDays(g.days, prevPeriod) : null }))
        : [],
    [groups, period, prevPeriod, comparing],
  );

  // the URLs behind the charts: everything filtered, or the URLs of each compared line
  const tableRows = useMemo<UrlRow[]>(() => {
    if (!built || !parts) return [];
    const before = comparing ? prevPeriod : null;
    if (comparingSites) {
      // a URL that two properties hold has one row for each, with that property's numbers
      const keep = new Set(rows);
      return parts.slice(0, MAX_LINES).flatMap((p, i) =>
        sumByUrl(p.built.rows.filter((r) => keep.has(r)), period, before).map((u) => ({ ...u, lines: [i] })),
      );
    }
    const all = sumByUrl(rows, period, before);
    if (comparingUrls) {
      const keys = selected.slice(0, MAX_LINES);
      if (unit === 'page') {
        // the order of the lines; a picked URL without data here still has its line and its row
        const byUrl = new Map(all.map((u) => [u.url, u]));
        return keys.map((k, i) => ({ ...(byUrl.get(k) ?? emptyUrlRow(k, [], comparing)), lines: [i] }));
      }
      return all.map((u) => ({ ...u, lines: keys.flatMap((k, i) => (inSection(u.url, k) ? [i] : [])) })).filter((u) => u.lines.length);
    }
    if (comparingLevels) {
      const order = [...levels].sort();
      return all.map((u) => ({ ...u, lines: order.flatMap((l, i) => (l === 0 || levelOf.get(u.url) === l ? [i] : [])) })).filter((u) => u.lines.length);
    }
    return all;
  }, [rows, period, prevPeriod, comparing, built, parts, comparingUrls, comparingLevels, comparingSites, selected, unit, levels, levelOf]);

  // the whole of the "% of all" columns: every page of the selected domains, no filter applied
  const whole = useMemo(() => sumRows(built?.rows ?? [], period), [built, period]);
  const wholeByTab = useMemo(
    () => (comparingSites ? (parts ?? []).slice(0, MAX_LINES).map((p) => sumRows(p.built.rows, period)) : null),
    [parts, period, comparingSites],
  );

  // signs that the API returned incomplete page-level data for a property
  const pageWarn = useMemo(() => {
    const w: string[] = [];
    for (const { site, built: b } of parts ?? []) {
      const found: string[] = [];
      if (b.aiCapDays > 0) found.push(`GenAI page rows hit the API cap of 5,000 per day on ${b.aiCapDays} day(s)`);
      if (b.webCoverage !== null && b.webCoverage < 0.95) found.push(`page-level Web data holds only ${(b.webCoverage * 100).toFixed(1)}% of the property's clicks`);
      if (b.violations > 0 || b.aiOnly > 0) found.push(`${fmtInt(b.violations)} page-days show more GenAI than Web and ${fmtInt(b.aiOnly)} GenAI rows have no Web row`);
      if (found.length) w.push(`${label(site)}: ${found.join('; ')}`);
    }
    return w;
  }, [parts]);
  const warnTag = pageWarn.length > 0 && <div className="warn-tag">⚠ Page-level data is incomplete: URL-filtered numbers may be unreliable.</div>;
  const sourceBadge = <span className="badge src">{exact ? 'property totals · exact' : 'page-level · filtered'}</span>;

  /** The rows behind the current view (domains, URL filter, level, picked pages or sections) as a CSV file. */
  const exportCsv = (by: 'url' | 'day') => {
    if (!parts) return;
    const keep = new Set(rows);
    const sectionsFor = new Map<string, string>();
    const sectionsText = (page: string) => {
      if (unit !== 'section' || !selected.length) return '';
      let t = sectionsFor.get(page);
      if (t === undefined) sectionsFor.set(page, (t = selected.filter((k) => inSection(page, k)).map((k) => short(k) + '/*').join(' | ')));
      return t;
    };
    const view: ViewRow[] = parts.flatMap((p) =>
      p.built.rows.filter((r) => keep.has(r)).map((r) => ({ ...r, property: p.site, level: levelOf.get(r.page)!, sections: sectionsText(r.page) })),
    );
    const prevView = comparing ? prevPeriod : null;
    const who = parts.length === 1 ? parts[0].site.replace(/^sc-domain:|^https?:\/\//, '').replace(/[^a-z0-9.-]+/gi, '_').replace(/_$/, '') : `${parts.length}-domains`;
    const name = `gsc_${who}_${type}_${period.start}_${period.end}_by-${by === 'url' ? 'url' : 'url-day'}.csv`;
    download(name, (by === 'url' ? csvByUrl : csvByDay)(view, period, prevView));
  };

  const noData = !!built && built.rows.length === 0;
  const noMatch = !!built && !noData && rows.length === 0;

  const showMain = !!built && !noData && !noMatch;
  return (
    <div className="app">
      <header className="top">
        <h1>Organic vs GenAI <span className="muted">Search Console</span></h1>
        <div className="grow" />
        {DEMO && <span className="badge warn">DEMO DATA — synthetic, not from Search Console</span>}
        {!signed && <button className="primary" onClick={doSignIn}>Sign in with Google</button>}
        {signed && !DEMO && <button onClick={doSignOut} title="Also removes the loaded data from this browser">Sign out</button>}
      </header>

      {error && <div className="banner err">{error}</div>}

      {!signed && !DEMO && (
        <div className="empty">
          <p>Sign in to load your Search Console properties. Data stays in this browser; nothing is sent to any server except Google.</p>
        </div>
      )}

      {signed && (
        <div className="layout">
          <aside className="sidebar" aria-label="Filters">
            <div className="field">Property
              <Picker
                title={sites.length === 1 ? label(sites[0]) : `${sites.length} domains selected`}
                noun="domain"
                items={props?.usable.map((p) => ({ value: p.siteUrl, text: label(p.siteUrl) })) ?? []}
                matches={(v, q) => label(v).toLowerCase().includes(q.trim().toLowerCase())}
                selected={sites}
                mode={siteMode}
                maxCompare={MAX_LINES}
                required
                onSelect={(v) => { setSites(v); setSelected([]); }}
                onMode={setSiteMode}
              />
            </div>
            <div className="group">
              <div className="field">Path level
                <Picker
                  title={[...levels].sort().map(levelName).join(', ')}
                  noun="level"
                  items={LEVELS.map((l) => ({ value: String(l.v), text: l.v === 0 ? '/ (all URLs)' : l.t }))}
                  selected={levels.map(String)}
                  mode={levelMode}
                  maxCompare={MAX_LINES}
                  required
                  onSelect={(v) => { setLevels(v.map(Number)); setSelected([]); }}
                  onMode={setLevelMode}
                />
              </div>
              <label className="check" title="Do not count a leading language segment such as /de or /en-in as a path level">
                <input type="checkbox" checked={skipLang} onChange={(e) => { setLangChoice({ ...langChoice, [langKey]: e.target.checked }); setSelected([]); }} /> ignore language prefix
              </label>
            </div>
            <Picker
              title={`Path clusters${selected.length ? ` (${selected.length} ${unit}${selected.length > 1 ? 's' : ''})` : ''}`}
              noun={unit === 'page' ? 'URL' : 'section'}
              extra={
                <span className="seg" role="group" aria-label="What a row stands for">
                  {(['page', 'section'] as const).map((u) => (
                    <button key={u} className={unit === u ? 'on' : ''} title={u === 'page' ? 'A row is one URL' : 'A row is a path with everything below it'} onClick={() => { setUnit(u); setSelected([]); }}>
                      {u === 'page' ? 'Page' : 'Section'}
                    </button>
                  ))}
                </span>
              }
              items={urlList.map(([u, c]) => ({ value: u, text: short(u) + (unit === 'section' ? '/*' : ''), count: c }))}
              matches={(u, q) => compileUrlFilter({ mode: 'contains', text: q })(u)}
              selected={selected}
              mode={selMode}
              maxCompare={MAX_LINES}
              onSelect={setSelected}
              onMode={setSelMode}
            />
            <div className="field">URL
              <select value={urlF.mode} aria-label="URL filter type" onChange={(e) => { const mode = e.target.value as UrlMode; setUrlF(mode === 'all' ? { mode, text: '' } : { ...urlF, mode }); }}>
                {URL_MODES.map((m) => <option key={m.v} value={m.v}>{m.t}</option>)}
              </select>
              <span className="clearable">
                <input
                  value={urlF.text}
                  aria-label="URL filter text"
                  aria-invalid={!!urlErr}
                  className={urlErr ? 'bad' : ''}
                  placeholder={URL_HINT[urlF.mode]}
                  // typing while "All URLs" is chosen starts a "contains" filter
                  onChange={(e) => setUrlF({ mode: urlF.mode === 'all' && e.target.value ? 'contains' : urlF.mode, text: e.target.value })}
                />
                {(urlF.text || urlF.mode !== 'all') && <button type="button" className="x" aria-label="Clear the URL filter" title="Clear the URL filter" onClick={() => setUrlF({ mode: 'all', text: '' })}>×</button>}
              </span>
              {urlErr && <span className="field-err" role="alert">Not a valid regex: {urlErr}</span>}
            </div>
            <label>Clicks per URL
              <select value={rate} aria-label="Minimum clicks per URL" title="Keeps the URLs that get at least one click a day, a week or a month on average over the period" onChange={(e) => setRate(e.target.value as ClickRate)}>
                {CLICK_RATES.map((r) => <option key={r.v} value={r.v}>{r.t}</option>)}
              </select>
            </label>
            <label>Search type
              <select value={type} onChange={(e) => setType(e.target.value as SearchType)}>
                {TYPES.map((t) => <option key={t.v} value={t.v}>{t.t}</option>)}
              </select>
            </label>
            <div className="group">
              <label>Period
                <select value={range} onChange={(e) => setRange(e.target.value as Preset)}>
                  {PRESETS.map((p) => {
                    const why = periodProblem(presetPeriod(p));
                    return <option key={p} value={p} disabled={!!why} title={why ?? ''}>{presetLabel(p)}{why ? ' (no data yet)' : ''}</option>;
                  })}
                </select>
              </label>
              <div className="radios" role="radiogroup" aria-label="Compare">
                {COMPARISONS.map((c) => {
                  const why = comparisonProblem(period, c.v);
                  return (
                    // a click on the chosen one switches the comparison off again
                    <label key={c.v} className="check" title={why ?? `${c.title}. Click again to switch off.`}>
                      <input type="radio" name="compare" value={c.v} checked={comparison === c.v} disabled={!!why} onChange={() => {}} onClick={() => setCmp(comparison === c.v ? 'off' : c.v)} />
                      {c.label}
                    </label>
                  );
                })}
              </div>
            </div>
            <label title={daily ? 'The 7-day period shows daily values' : ''}>Moving average
              <select value={win} disabled={daily} onChange={(e) => setSmoothing(Number(e.target.value))}>
                <option value={1}>1 day</option>
                <option value={7}>7 days</option>
                <option value={28}>28 days</option>
              </select>
            </label>
            <label>Export
              {/* an action, not a setting: the list falls back to its first line after each choice */}
              <select value="" disabled={!showMain || !!progress} onChange={(e) => e.target.value && exportCsv(e.target.value as 'url' | 'day')}>
                <option value="">Current view as CSV…</option>
                <option value="url">by URL</option>
                <option value="day">by URL and day</option>
              </select>
            </label>
          </aside>
          <div className="content">

          {built && (
            <div className="chips" role="group" aria-label="Applied filters">
              {chipGroups.map((g) => (
                <span key={g.name} className="chip-group">
                  <span className="chips-label">{g.name}</span>
                  {g.chips.map((c) => (
                    <span key={c.key} className={'chip' + (c.clear ? '' : ' fixed')} title={c.title ?? c.text}>
                      {c.color && <i className="dot" style={{ background: c.color }} />}
                      <span className="chip-text">{c.text}</span>
                      {c.clear && <button type="button" aria-label={`Remove: ${c.text}`} title="Remove" onClick={c.clear}>×</button>}
                    </span>
                  ))}
                </span>
              ))}
              {canClear && <button type="button" className="chips-clear" onClick={clearAll} title="Resets URL filter, path level, picked pages, search type and domains; keeps period and comparison">Clear all</button>}
              {showMain && filtered && <span className="chips-count">{fmtInt(cur.pages)} {cur.pages === 1 ? 'URL matches' : 'URLs match'}</span>}
            </div>
          )}
          {built && pageWarn.length > 0 && (
            <div className="banner warn">
              <b>Page-level data is incomplete:</b> {pageWarn.join(' · ')}.
              KPIs and charts use exact property totals; with a URL, path level or URL selection they rely on page data and may be unreliable.
            </div>
          )}
          {progress && (
            <div className="progress"><div style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} /><span>Loading {progress.step}{progress.done}/{progress.total} requests</span></div>
          )}

          {!progress && noData && (
            <div className="empty">
              <b>No Search Console data for this property in this period.</b>
              <p>The property may have no impressions (for example a test environment), or this search type has none.</p>
            </div>
          )}
          {!progress && noMatch && (
            <div className="empty"><b>No pages match the current URL, click and path filters.</b></div>
          )}

          {showMain && (
            <main>
              {filtered && warnTag}
              <section id="overview" className="block">
                <h2>Overview {sourceBadge}</h2>
                <Kpis cur={cur} prev={prev} versus={comparison === 'yoy' ? 'vs a year earlier' : 'vs previous period'} items={items} />
              </section>
              <TrendStack
                metrics={[
                  ...METRICS.map((m): { id: ChartMetric; title: string; anchor?: string; extra?: JSX.Element } => ({ id: m, title: METRIC_LABEL[m] })),
                  {
                    id: `share-${shareBy}`,
                    anchor: 'share',
                    title: 'GenAI share',
                    extra: (
                      <span className="seg share-by" role="group" aria-label="GenAI share of">
                        {(['clicks', 'impressions'] as ShareBy[]).map((k) => (
                          <button key={k} className={shareBy === k ? 'on' : ''} aria-pressed={shareBy === k} onClick={() => setShareBy(k)}>{k === 'clicks' ? 'Clicks' : 'Impressions'}</button>
                        ))}
                      </span>
                    ),
                  },
                ]}
                badge={sourceBadge}
                resetKey={sitesKey + type + range + selMode + siteMode + levelMode + unit}
                groups={groups}
                from={period.start}
                smoothing={win}
                hidden={splitLines ? hiddenSplit : hidden}
                trend={splitLines ? trendSplit : trendOn}
                log={logScale}
                previous={comparing ? prevPeriod.start : null}
                onToggle={toggleSeries}
                onTrend={() => (splitLines ? setTrendSplit : setTrendOn)((t) => !t)}
                onLog={() => setLogScale((l) => !l)}
              />
              <section id="paths" className="block">
                <PathSankey sources={sankeySources} period={period} skipLang={skipLang} by={flowBy} onBy={setFlowBy} badge={<span className="badge src">page-level</span>} />
              </section>
              <section id="urls" className="block">
                <h2>URLs <span className="badge src">page-level</span></h2>
                {!filtered && warnTag}
                <UrlTable
                  rows={tableRows}
                  lines={items}
                  whole={whole}
                  wholeByTab={wholeByTab}
                  narrowed={(urlOn && !urlErr) || rate !== 'all' || !allLevels || comparingLevels || selected.length > 0}
                  tabs={!(comparingUrls && unit === 'page')}
                  versus={comparing ? (comparison === 'yoy' ? 'vs a year earlier' : 'vs previous period') : null}
                  view={tableView}
                  onView={setTableView}
                />
              </section>
              <footer id="quality" className="dq block">
                <b>Data quality</b> · {fmtInt(built!.rows.length)} page-day rows loaded · {fmtInt(cur.pages)} pages in period ·
                page-level invariant AC≤WC & AI≤WI violations: <b>{built!.violations}</b> · AI rows without web row: <b>{built!.aiOnly}</b> ·
                page-level Web coverage of property clicks: <b>{built!.webCoverage === null ? '—' : (built!.webCoverage * 100).toFixed(1) + '%'}</b> ·
                GenAI days at the 5,000-row cap: <b>{built!.aiCapDays}</b> · property-total days with GenAI above Web: <b>{built!.totalViolations}</b> ·
                GenAI zero = no AI row on a day with a web row; before {AI_START} GenAI is unknown ·
                data through {lastFinalDate()} (Pacific time, last 3 days excluded) · page-level sums differ from Search Console property totals.
              </footer>
            </main>
          )}
          </div>
        </div>
      )}
    </div>
  );
}

