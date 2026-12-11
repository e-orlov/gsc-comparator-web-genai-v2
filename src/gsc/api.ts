import { dropToken, getToken } from './auth';

const BASE = 'https://www.googleapis.com/webmasters/v3/sites';

export type SearchType = 'web' | 'webMultimodal' | 'discover';
export type Scope = 'web' | 'generativeAi';

export interface SiteEntry {
  siteUrl: string;
  permissionLevel: string;
}

export class GscError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call<T>(url: string, init: RequestInit = {}): Promise<T> {
  let renewed = false;
  for (let attempt = 0; ; attempt++) {
    const token = await getToken();
    const r = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    if (r.ok) return r.json();
    if (r.status === 401 && !renewed) {
      renewed = true;
      await dropToken(token);
      continue;
    }
    if ([429, 500, 502, 503].includes(r.status) && attempt < 4) {
      await sleep(600 * 2 ** attempt);
      continue;
    }
    throw new GscError(r.status, (await r.text()).slice(0, 300));
  }
}

export async function listSites(): Promise<SiteEntry[]> {
  const j = await call<{ siteEntry?: SiteEntry[] }>(BASE);
  return j.siteEntry ?? [];
}

export interface ApiRow {
  keys: string[];
  clicks: number;
  impressions: number;
}

export interface QueryBody {
  startDate: string;
  endDate: string;
  type: SearchType;
  scope?: 'generativeAi';
  dimensions: string[];
  rowLimit?: number;
  startRow?: number;
}

export async function queryRows(site: string, body: QueryBody): Promise<ApiRow[]> {
  const url = `${BASE}/${encodeURIComponent(site)}/searchAnalytics/query`;
  const j = await call<{ rows?: ApiRow[] }>(url, { method: 'POST', body: JSON.stringify(body) });
  return j.rows ?? [];
}

export async function queryAll(site: string, body: QueryBody): Promise<ApiRow[]> {
  const out: ApiRow[] = [];
  for (let startRow = 0; ; startRow += 25000) {
    const rows = await queryRows(site, { ...body, rowLimit: 25000, startRow });
    for (const r of rows) out.push(r);
    if (rows.length < 25000) return out;
  }
}
