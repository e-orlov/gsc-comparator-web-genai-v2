export const COLORS = {
  web: '#3b6fb6',
  ai: '#d9822b',
  classic: '#8a94a6',
};

// one colour per URL when URLs are compared; also the limit of URLs shown at once
export const URL_COLORS = ['#3b6fb6', '#d9822b', '#2e9e6b', '#c0476d', '#7b5fc0', '#1f9bb5', '#9a7a1e', '#5c6b7a'];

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
