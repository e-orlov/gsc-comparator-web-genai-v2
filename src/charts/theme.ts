export const COLORS = {
  web: '#3b6fb6',
  ai: '#d9822b',
  classic: '#8a94a6',
};

/** How many pages, sections, levels or domains can be compared at once: more shades of one colour cannot be told apart. */
export const MAX_LINES = 4;

// A colour always says which source it is. Compared lines are shades of it: the usual colour first, so that one
// compared line looks like no comparison at all, then a darker, a lighter and a turned shade of the same family.
export const SHADES = {
  Web: ['#3b6fb6', '#16345e', '#8db8ea', '#1597c4'],
  GenAI: ['#d9822b', '#8a4b0b', '#f3bc7a', '#d9481e'],
  'Web − GenAI': ['#8a94a6', '#3f4858', '#c0c7d3', '#8a7aa6'],
};

/** Marks a compared line where no source is meant (chips, table rows, the two cards with all sources). */
export const GROUP_MARKS = ['#6b7587', '#2f3645', '#b3bac6', '#8a7f72'];

export const fmtInt = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : Math.round(v).toLocaleString('en-US');

export const fmtCompact = (v: number) =>
  Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.abs(v) >= 1e3 ? (v / 1e3).toFixed(1) + 'k' : String(Math.round(v));

export const fmtPct = (v: number | null | undefined, digits = 1) =>
  v === null || v === undefined ? '—' : (v * 100).toFixed(digits) + '%';

// One place to tune chart animation speed (milliseconds).
export const ANIM = {
  appear: { duration: 2400, easing: 'cubicInOut' },
  update: { duration: 1400, easing: 'cubicInOut' },
};
