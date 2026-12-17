/**
 * Light (default) and dark themes. CSS reads `data-theme` on <html>; native charts read `tone()` when
 * they are composed, so a theme change re-renders the page. Colours are named, not hex, wherever a
 * page picks one: `contrast` is ink on light and cream on dark.
 */

import { safeGet, safeSet } from './ui';

export type Mode = 'light' | 'dark';

export interface Tone {
  readonly ink: string;
  readonly muted: string;
  readonly hair: string;
  readonly card: string;
  /** Behind data labels, so they read over bars and lines. */
  readonly labelBg: string;
  readonly heat: readonly string[];
  readonly named: Readonly<Record<string, string>>;
  readonly series: readonly string[];
}

const ACCENT = '#e12c4a';

const LIGHT: Tone = {
  ink: '#101111',
  muted: '#5f6262',
  hair: '#e2e2de',
  card: '#ffffff',
  labelBg: '#ffffffe6',
  heat: ['#f7f4f1', '#f5b8c2', '#e12c4a', '#7a1426'],
  named: { accent: ACCENT, contrast: '#101111', blue: '#2b8fd6', amber: '#c98a00', green: '#1f9d63', violet: '#6f5ce6', orange: '#e2703a', grey: '#9a9d9d' },
  series: [ACCENT, '#101111', '#2b8fd6', '#c98a00', '#1f9d63', '#6f5ce6', '#e2703a', '#9a9d9d'],
};

const DARK: Tone = {
  ink: '#f8f8f8',
  muted: '#9c9e9e',
  hair: '#2d2e2e',
  card: '#1c1d1d',
  labelBg: '#1c1d1de6',
  heat: ['#1f2121', '#7a2232', '#e12c4a', '#fff0e1'],
  named: { accent: ACCENT, contrast: '#fff0e1', blue: '#5ab8f0', amber: '#f2c94c', green: '#3ecf8e', violet: '#8a7cf6', orange: '#f39a6b', grey: '#828585' },
  series: [ACCENT, '#fff0e1', '#5ab8f0', '#f2c94c', '#3ecf8e', '#8a7cf6', '#f39a6b', '#828585'],
};

const KEY = 'astrato-telemetry-theme';
let mode: Mode = safeGet(KEY) === 'dark' ? 'dark' : 'light';

export const getMode = (): Mode => mode;
export const tone = (): Tone => (mode === 'dark' ? DARK : LIGHT);
/** A named colour (`contrast`, `amber`…) or a hex value, as hex for the current theme. */
export const colour = (c: string): string => (c.startsWith('#') ? c : (tone().named[c] ?? c));

export const applyMode = (next: Mode = mode): void => {
  mode = next;
  safeSet(KEY, mode);
  document.documentElement.dataset.theme = mode;
  document.querySelectorAll<HTMLImageElement>('img[data-logo]').forEach((img) => {
    img.src = mode === 'dark' ? '/astrato-logo-white.svg' : '/astrato-logo-ink.svg';
  });
};
