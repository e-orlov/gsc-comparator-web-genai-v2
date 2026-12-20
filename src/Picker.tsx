import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fmtInt } from './charts/theme';

export type SelMode = 'sum' | 'compare';

export interface PickItem {
  value: string;
  text: string;
  count?: number;
}

interface Props {
  title: string; // text of the closed control
  noun: string; // "URL" or "domain"
  items: PickItem[];
  matches?: (value: string, query: string) => boolean; // without it the list is short and has no search box
  extra?: ReactNode; // further switches above the list
  selected: string[];
  mode: SelMode;
  maxCompare: number;
  required?: boolean; // at least one item always stays selected
  onSelect: (values: string[]) => void;
  onMode: (m: SelMode) => void;
}

const SHOWN = 200;

export function Picker({ title, noun, items, matches, extra, selected, mode, maxCompare, required, onSelect, onMode }: Props) {
  const [q, setQ] = useState('');
  // the list opens beside the sidebar; it is positioned against the window so the sidebar cannot clip it
  const box = useRef<HTMLDetailsElement>(null);
  const [left, setLeft] = useState(0);
  const place = () => setLeft((box.current?.closest('aside')?.getBoundingClientRect().right ?? 0) + 8);
  useEffect(() => {
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, []);

  const found = matches && q.trim() ? items.filter((i) => matches(i.value, q)) : items;
  // selected items stay visible on top, whatever the search says
  const byValue = new Map(items.map((i) => [i.value, i]));
  const rest = found.filter((i) => !selected.includes(i.value)).slice(0, SHOWN);
  // a short list keeps its natural order
  const list = matches ? [...selected.map((v) => byValue.get(v) ?? { value: v, text: v, count: 0 }), ...rest] : items;
  const full = mode === 'compare' && selected.length >= maxCompare; // no further line can be compared
  const toggle = (v: string) => {
    const next = selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v];
    if (next.length || !required) onSelect(next);
  };

  return (
    // the shared name closes the other picker when one is opened
    <details className="clusters" name="picker" ref={box} onToggle={place}>
      <summary>{title}</summary>
      <div className={matches ? 'cl-list' : 'cl-list narrow'} style={{ left }}>
        <div className="cl-tools">
          <span className="seg" role="group" aria-label={`Several ${noun}s`}>
            <button className={mode === 'sum' ? 'on' : ''} onClick={() => onMode('sum')}>Sum</button>
            <button className={mode === 'compare' ? 'on' : ''} onClick={() => onMode('compare')}>Compare</button>
          </span>
          {!required && <button onClick={() => onSelect([])} disabled={!selected.length}>Clear</button>}
        </div>
        {extra}
        {matches && <input value={q} placeholder={`search ${noun}`} onChange={(e) => setQ(e.target.value)} />}
        <div className="muted small">
          {matches && <>{fmtInt(found.length)} {noun}s</>}{matches && found.length > SHOWN ? `, top ${SHOWN} by clicks shown: search to find others` : ''}
          {mode === 'compare' && selected.length > maxCompare ? ` · charts, cards and the table show the first ${maxCompare} selected` : ''}
        </div>
        <div className="cl-items">
          {list.map((i) => (
            <div key={i.value} className="cl-item">
              <label className="check" title={full && !selected.includes(i.value) ? `At most ${maxCompare} can be compared` : i.value}>
                <input type="checkbox" checked={selected.includes(i.value)} disabled={full && !selected.includes(i.value)} onChange={() => toggle(i.value)} />
                <span className="cl-url">{i.text}</span>
              </label>
              <button className="only" onClick={() => onSelect([i.value])}>only</button>
              {i.count !== undefined && <span className="muted">{fmtInt(i.count)}</span>}
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}
