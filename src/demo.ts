// Synthetic data for UI work without signing in (?demo=1). Never mixed with real data.
import { AI_START, dateRange } from './lib/dates';
import type { Raw, RawRow } from './gsc/loader';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const SECTIONS = ['products', 'guides', 'service', 'company', 'shop'];

export function makeDemoRaw(start: string, end: string): Raw {
  const rand = rng(42);
  const deep = Array.from({ length: 220 }, (_, i) => {
    const s = SECTIONS[i % SECTIONS.length];
    return { url: `https://www.demo.example/${s}/${['a', 'b', 'c', 'd'][i % 4]}/page-${i}/`, base: 4 + Math.pow(rand(), 3) * 400, ai: 0.05 + rand() * 0.4 };
  });
  // section and sub-section pages, so every path level has URLs
  const hubs = SECTIONS.flatMap((s) => [s, `${s}/a`, `${s}/b`]).map((path) => ({ url: `https://www.demo.example/${path}/`, base: 40 + rand() * 300, ai: 0.05 + rand() * 0.4 }));
  const pages = [...deep, ...hubs];
  const web: RawRow[] = [];
  const ai: RawRow[] = [];
  for (const [k, d] of dateRange(start, end).entries()) {
    const wk = [0.8, 1.05, 1.1, 1.1, 1.05, 0.9, 0.75][new Date(d).getUTCDay()];
    const trend = 1 - 0.0016 * k;
    for (const p of pages) {
      const wi = Math.round(p.base * 22 * wk * (0.8 + rand() * 0.4));
      const wc = Math.min(wi, Math.round(wi * 0.022 * (0.7 + rand() * 0.6) * trend));
      if (wi < 1) continue;
      web.push([d, p.url, wc, wi]);
      if (d >= AI_START && rand() < 0.8) {
        const share = Math.min(1, p.ai * (1 + k * 0.004));
        const aiI = Math.min(wi, Math.round(wi * share * (0.8 + rand() * 0.4)));
        const aiC = Math.min(wc, Math.round(aiI * 0.018 * (0.6 + rand() * 0.8)));
        if (aiI > 0) ai.push([d, p.url, aiC, aiI]);
      }
    }
  }
  const sum = (rows: RawRow[]): RawRow[] => {
    const m = new Map<string, [number, number]>();
    for (const [d, , c, i] of rows) {
      const e = m.get(d) ?? [0, 0];
      m.set(d, [e[0] + c, e[1] + i]);
    }
    return [...m].map(([d, v]) => [d, '', v[0], v[1]] as RawRow);
  };
  return { web, ai, totWeb: sum(web), totAi: sum(ai) };
}
