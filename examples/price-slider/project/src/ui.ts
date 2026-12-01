/** Small DOM and formatting helpers. Formatting only: no business numbers are computed here. */
export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
export const html = (markup: string): HTMLElement => {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild as HTMLElement;
};
export const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const nf = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
export const int = (v: number): string => nf.format(Math.round(v));
const MINUS = '−';
export const gbp = (v: number, dp = 0): string => {
  const a = Math.abs(v);
  const s = dp ? `£${a.toFixed(dp)}` : a >= 100_000 ? `£${(a / 1e3).toFixed(0)}k` : a >= 10_000 ? `£${(a / 1e3).toFixed(1)}k` : `£${nf.format(a)}`;
  return v < 0 ? `${MINUS}${s}` : s;
};
export const signedGbp = (v: number): string => (Math.round(v) === 0 ? '£0' : `${v >= 0 ? '+' : MINUS}${gbp(Math.abs(v))}`);
export const signedPct = (v: number, d = 1): string => `${v >= 0 ? '+' : MINUS}${Math.abs(v).toFixed(d)}%`;
export const arrowPct = (v: number, d = 1): string => `${v >= 0 ? '▲' : '▼'} ${Math.abs(v).toFixed(d)}%`;
export const download = (name: string, blob: Blob): void => {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
export const toast = (text: string): void => {
  const t = el('div', 'toast', text);
  document.body.append(t);
  setTimeout(() => t.remove(), 3200);
};
export const card = (title: string, sub?: string, cls = ''): { box: HTMLElement; host: HTMLElement; head: HTMLElement } => {
  const box = el('section', `card ${cls}`.trim());
  const head = el('div', 'card-head');
  const text = el('div');
  text.append(el('h3', undefined, title));
  if (sub) text.append(el('p', undefined, sub));
  head.append(text);
  const host = el('div', 'chart');
  box.append(head, host);
  return { box, host, head };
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
    // storage unavailable: the app works without it
  }
};
/** Animate a number inside an element (display only). */
export const tween = (node: HTMLElement, to: number, fmt: (v: number) => string, ms = 380): void => {
  const from = Number(node.dataset.v ?? to);
  node.dataset.v = String(to);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || from === to) {
    node.textContent = fmt(to);
    return;
  }
  const t0 = performance.now();
  const step = (now: number) => {
    const p = Math.min(1, (now - t0) / ms);
    node.textContent = fmt(from + (to - from) * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};
