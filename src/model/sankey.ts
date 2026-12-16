// The path flow: a domain splits into its first path segments, those into the second, and so on.
// A node is a path prefix, and the numbers of a node are the sums of every page below it.
import type { Period } from '../lib/dates';
import { sectionsOf } from './aggregate';
import type { Row } from './rows';
import { sumByUrl, type Sums } from './table';

export type SankeyBy = 'clicks' | 'impressions';
export const DEPTH = 4; // path levels after the domain; deeper pages are counted in their level-4 prefix

export interface SankeySource {
  id: string;
  label: string;
  rows: Row[];
}

export interface SankeyNode {
  id: string;
  col: number; // 0 is the domain, 1 to DEPTH are path levels
  root: number; // index of the source this node belongs to
  parent: string | null;
  name: string;
  title: string; // the whole prefix
  web: number;
  ai: number; // GenAI, never above web
  hidden: number; // for an "other" node: how many nodes it stands for
  pos: number; // order inside the column, top to bottom
}

export interface SankeyLink {
  source: string;
  target: string;
  web: number;
  ai: number;
}

export interface SankeyData {
  nodes: SankeyNode[];
  links: SankeyLink[];
  columns: number; // domain column plus the path levels that exist
  total: { web: number; ai: number };
}

const pick = (s: Sums, by: SankeyBy) => {
  const web = by === 'clicks' ? s.wc : s.wi;
  const ai = by === 'clicks' ? s.ac : s.ai;
  return { web, ai: Math.min(ai, web) }; // a page-day with more GenAI than Web is clamped, as the warning below the charts says
};

export function buildSankey(sources: SankeySource[], period: Period, skipLang: boolean, by: SankeyBy, top: number): SankeyData {
  const nodes: SankeyNode[] = [];
  const links: SankeyLink[] = [];
  let columns = 1;
  const total = { web: 0, ai: 0 };

  sources.forEach((src, root) => {
    const rootId = `${root}|`;
    const all = new Map<string, SankeyNode>();
    const rootNode: SankeyNode = { id: rootId, col: 0, root, parent: null, name: src.label, title: src.label, web: 0, ai: 0, hidden: 0, pos: 0 };
    for (const u of sumByUrl(src.rows, period, null)) {
      const v = pick(u.cur, by);
      if (v.web <= 0) continue;
      rootNode.web += v.web;
      rootNode.ai += v.ai;
      sectionsOf(u.url, skipLang).slice(0, DEPTH).forEach((s, i, list) => {
        const id = `${root}|${s.key}`;
        let n = all.get(id);
        if (!n) {
          const seg = s.key.slice(s.key.lastIndexOf('/') + 1);
          all.set(id, (n = { id, col: i + 1, root, parent: i === 0 ? rootId : `${root}|${list[i - 1].key}`, name: seg, title: s.key.replace(/^https:\/\//, ''), web: 0, ai: 0, hidden: 0, pos: 0 }));
        }
        n.web += v.web;
        n.ai += v.ai;
      });
    }
    nodes.push(rootNode);
    total.web += rootNode.web;
    total.ai += rootNode.ai;

    // top-down: the biggest `top` children of the visible nodes of a column stay, the rest of them become one "other" node
    const visible = new Set<string>([rootId]);
    for (let col = 1; col <= DEPTH; col++) {
      const cand = [...all.values()].filter((n) => n.col === col && visible.has(n.parent!));
      if (!cand.length) break;
      columns = Math.max(columns, col + 1);
      cand.sort((a, b) => b.web - a.web || (a.id < b.id ? -1 : 1));
      const kept = cand.slice(0, top), rest = cand.slice(top);
      for (const n of kept) {
        visible.add(n.id);
        nodes.push(n);
        links.push({ source: n.parent!, target: n.id, web: n.web, ai: n.ai });
      }
      if (rest.length) {
        const id = `${root}|other|${col}`;
        nodes.push({ id, col, root, parent: null, name: `other (${rest.length})`, title: `${rest.length} more paths`, web: rest.reduce((s, n) => s + n.web, 0), ai: rest.reduce((s, n) => s + n.ai, 0), hidden: rest.length, pos: 0 });
        const byParent = new Map<string, { web: number; ai: number }>();
        for (const n of rest) {
          const e = byParent.get(n.parent!) ?? { web: 0, ai: 0 };
          e.web += n.web;
          e.ai += n.ai;
          byParent.set(n.parent!, e);
        }
        for (const [p, v] of byParent) links.push({ source: p, target: id, web: v.web, ai: v.ai });
      }
    }
  });

  // order in a column: domains in their order, below a domain by the position of the parent, then by size; "other" last
  const index = new Map(nodes.map((n) => [n.id, n]));
  for (let col = 0; col < columns; col++) {
    const here = nodes.filter((n) => n.col === col);
    here.sort((a, b) => {
      if (a.root !== b.root) return a.root - b.root;
      const oa = a.hidden > 0, ob = b.hidden > 0;
      if (oa !== ob) return oa ? 1 : -1;
      const pa = a.parent ? index.get(a.parent)!.pos : 0, pb = b.parent ? index.get(b.parent)!.pos : 0;
      if (pa !== pb) return pa - pb;
      return b.web - a.web || (a.id < b.id ? -1 : 1);
    });
    here.forEach((n, i) => (n.pos = i));
  }
  return { nodes, links, columns, total };
}

export interface Placed {
  x: number;
  y: number;
  h: number;
}

/** Positions for a drawing area: `xs` is where each column starts, one scale for every column, nodes from the top, gaps between them. */
export function layout(data: SankeyData, xs: number[], height: number, nodeWidth: number, gap: number) {
  const cols = Array.from({ length: data.columns }, (_, c) => data.nodes.filter((n) => n.col === c).sort((a, b) => a.pos - b.pos));
  let k = Infinity;
  for (const col of cols) {
    const sum = col.reduce((s, n) => s + n.web, 0);
    if (sum > 0) k = Math.min(k, (height - gap * (col.length - 1)) / sum);
  }
  if (!Number.isFinite(k) || k <= 0) k = 0;
  const place = new Map<string, Placed>();
  cols.forEach((col, c) => {
    let y = 0;
    for (const n of col) {
      const h = Math.max(1, n.web * k);
      place.set(n.id, { x: xs[c], y, h });
      y += h + gap;
    }
  });
  // where each link leaves its source and enters its target: slots stacked from the top of the node, in the order of the other end
  const out = new Map<string, number>(), inn = new Map<string, number>();
  const pos = new Map(data.nodes.map((n) => [n.id, n.pos]));
  const links = [...data.links].sort((a, b) => pos.get(a.target)! - pos.get(b.target)! || pos.get(a.source)! - pos.get(b.source)!);
  const ends = links.map((l) => {
    const s = place.get(l.source)!, t = place.get(l.target)!;
    const h = l.web * k;
    const sy = s.y + (out.get(l.source) ?? 0), ty = t.y + (inn.get(l.target) ?? 0);
    out.set(l.source, (out.get(l.source) ?? 0) + h);
    inn.set(l.target, (inn.get(l.target) ?? 0) + h);
    return { link: l, x0: s.x + nodeWidth, x1: t.x, y0: sy, y1: ty, h, hai: l.ai * k };
  });
  return { place, ends, k };
}
