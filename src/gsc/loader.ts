import { clear, createStore, get, set } from 'idb-keyval';
import { AI_START, addDays, diffDays, lastFinalDate, maxDate, minDate } from '../lib/dates';
import { queryAll, type Scope, type SearchType } from './api';

// Raw row: [date, page, clicks, impressions]. For property totals the page is ''.
export type RawRow = [string, string, number, number];
export interface Raw {
  web: RawRow[]; // page x date
  ai: RawRow[]; // page x date, generativeAi scope
  totWeb: RawRow[]; // date only: exact property totals, as Search Console shows them
  totAi: RawRow[];
}

type Kind = 'page' | 'date';

const store = createStore('gsc-cache', 'chunks');
export const clearCache = () => clear(store);
const ANCHOR = '2025-01-01';
const CHUNK_DAYS = 14;
const CONCURRENCY = 4;

interface Cached {
  rows: RawRow[];
  coversTo: string;
  fetchedAt: number;
}

const chunkStart = (d: string) => addDays(ANCHOR, Math.floor(diffDays(ANCHOR, d) / CHUNK_DAYS) * CHUNK_DAYS);

/** Cached chunk is reusable if it covers what we need and is either settled or recent. */
function usable(c: Cached | undefined, needTo: string): c is Cached {
  if (!c || c.coversTo !== needTo) return false;
  const settled = c.fetchedAt >= Date.parse(needTo) + 5 * 864e5; // fetched 5+ days after the last day
  return settled || Date.now() - c.fetchedAt < 6 * 3600e3;
}

async function getChunk(site: string, type: SearchType, scope: Scope, kind: Kind, cs: string, ce: string): Promise<RawRow[]> {
  const from = scope === 'generativeAi' ? maxDate(cs, AI_START) : cs;
  const to = minDate(ce, lastFinalDate());
  if (from > to) return [];
  const key = [site, type, scope, kind, cs].join('|');
  const hit = await get<Cached>(key, store);
  if (usable(hit, to)) return hit.rows;

  const api = await queryAll(site, {
    startDate: from,
    endDate: to,
    type,
    ...(scope === 'generativeAi' ? { scope: 'generativeAi' as const } : {}),
    dimensions: kind === 'page' ? ['date', 'page'] : ['date'],
  });
  const rows: RawRow[] = api.map((r) => [r.keys[0], kind === 'page' ? r.keys[1] : '', r.clicks, r.impressions]);
  await set(key, { rows, coversTo: to, fetchedAt: Date.now() } satisfies Cached, store);
  return rows;
}

export async function loadRaw(
  site: string,
  type: SearchType,
  start: string,
  end: string,
  onProgress?: (done: number, total: number) => void,
): Promise<Raw> {
  const last = lastFinalDate();
  end = minDate(end, last);
  const jobs: { scope: Scope; kind: Kind; cs: string; ce: string }[] = [];
  for (let cs = chunkStart(start); cs <= end; cs = addDays(cs, CHUNK_DAYS)) {
    const ce = addDays(cs, CHUNK_DAYS - 1);
    for (const kind of ['page', 'date'] as const) {
      jobs.push({ scope: 'web', kind, cs, ce });
      if (minDate(ce, last) >= AI_START) jobs.push({ scope: 'generativeAi', kind, cs, ce });
    }
  }
  const out: Raw = { web: [], ai: [], totWeb: [], totAi: [] };
  let done = 0;
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const j = jobs[next++];
      const rows = await getChunk(site, type, j.scope, j.kind, j.cs, j.ce);
      const target = j.kind === 'page' ? (j.scope === 'web' ? out.web : out.ai) : j.scope === 'web' ? out.totWeb : out.totAi;
      for (const r of rows) if (r[0] >= start && r[0] <= end) target.push(r);
      onProgress?.(++done, jobs.length);
    }
  };
  onProgress?.(0, jobs.length);
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, worker));
  return out;
}
