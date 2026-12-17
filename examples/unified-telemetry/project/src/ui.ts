/** Small DOM and formatting helpers. */

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export const num = (v: number, digits = 0): string =>
  Number.isFinite(v) ? v.toLocaleString('en-GB', { maximumFractionDigits: digits, minimumFractionDigits: digits }) : '–';

export const compact = (v: number): string => {
  if (!Number.isFinite(v)) return '–';
  const a = Math.abs(v);
  if (a >= 1e9) return `${num(v / 1e9, 1)}B`;
  if (a >= 1e6) return `${num(v / 1e6, 1)}M`;
  if (a >= 1e4) return `${num(v / 1e3, 1)}k`;
  return num(v, a < 10 && a % 1 ? 2 : 0);
};

export const pct = (v: number, digits = 1): string => (Number.isFinite(v) ? `${num(v * 100, digits)}%` : '–');
export const usd = (v: number): string => (Number.isFinite(v) ? `$${num(v, v < 100 ? 2 : 0)}` : '–');
export const secs = (v: number): string => (Number.isFinite(v) ? (v < 1 ? `${num(v * 1000)} ms` : `${num(v, v < 10 ? 2 : 1)} s`) : '–');

export const monthName = (label: string): string => {
  const [y, m] = label.split('-').map(Number);
  return new Date(Date.UTC(y!, (m ?? 1) - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};

export const safeGet = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

export const safeSet = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the value lives for this visit only.
  }
};

export const download = (blob: Blob, name: string): void => {
  const a = el('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

export const toast = (text: string): void => {
  const t = el('div', 'toast', text);
  t.setAttribute('role', 'status');
  document.body.append(t);
  window.setTimeout(() => t.classList.add('is-gone'), 2600);
  window.setTimeout(() => t.remove(), 3200);
};

/** A titled card with a chart host; returns the host. */
export const card = (parent: HTMLElement, title: string, note?: string, size: 'sm' | 'md' | 'lg' | 'wide' | 'half' = 'md'): HTMLElement => {
  const c = el('section', `card card-${size}`);
  const head = el('header', 'card-head');
  head.append(el('h3', undefined, title));
  if (note) head.append(el('p', 'card-note', note));
  const host = el('div', 'viz');
  c.append(head, host);
  parent.append(c);
  return host;
};
