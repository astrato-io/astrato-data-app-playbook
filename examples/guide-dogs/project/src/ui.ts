/** DOM helpers, number formats, count-up, toast and storage. */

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

const gbpC = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', notation: 'compact', maximumFractionDigits: 1 });
const gbp0 = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 });
const gbp2 = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numC = new Intl.NumberFormat('en-GB', { notation: 'compact', maximumFractionDigits: 1 });
const int = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });

export const fmt = {
  gbp: (v: number) => gbp0.format(v),
  gbp2: (v: number) => gbp2.format(v),
  gbpC: (v: number) => gbpC.format(v),
  sgbpC: (v: number) => `${v >= 0 ? '+' : '−'}${gbpC.format(Math.abs(v))}`,
  numC: (v: number) => numC.format(v),
  int: (v: number) => int.format(v),
  sint: (v: number) => `${v >= 0 ? '+' : '−'}${int.format(Math.abs(v))}`,
  dec1: (v: number) => v.toFixed(1),
  pence: (v: number) => `${(v * 100).toFixed(1)}p`,
  pct: (v: number, d = 1) => `${(v * 100).toFixed(d)}%`,
  spct: (v: number, d = 1) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(d)}%`,
  pp: (v: number, d = 2) => `${v >= 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(d)} pp`,
};

export const monthLabel = (m: string): string => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y!, (mo ?? 1) - 1, 1).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
};

export const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const countUp = (node: HTMLElement, to: number, format: (v: number) => string, ms = 1100): void => {
  if (reduced() || !Number.isFinite(to)) {
    node.textContent = Number.isFinite(to) ? format(to) : '–';
    return;
  }
  const start = performance.now();
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    node.textContent = format(to * (1 - Math.pow(1 - t, 4)));
    if (t < 1 && node.isConnected) requestAnimationFrame(tick);
    else node.textContent = format(to);
  };
  requestAnimationFrame(tick);
};

/** Move a figure from its last value to a new one so a change reads as a change. */
export const tweenTo = (node: HTMLElement, from: number, to: number, format: (v: number) => string, ms = 600): void => {
  const token = String(performance.now());
  node.dataset['tween'] = token;
  if (reduced() || !Number.isFinite(from) || !Number.isFinite(to) || from === to) {
    node.textContent = Number.isFinite(to) ? format(to) : '–';
    return;
  }
  const start = performance.now();
  const tick = (now: number) => {
    if (node.dataset['tween'] !== token) return;
    const t = Math.min(1, (now - start) / ms);
    node.textContent = format(from + (to - from) * (1 - Math.pow(1 - t, 3)));
    if (t < 1 && node.isConnected) requestAnimationFrame(tick);
    else node.textContent = format(to);
  };
  requestAnimationFrame(tick);
};

export const toast = (text: string): void => {
  const t = el('div', 'toast', text);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => {
    t.classList.remove('in');
    setTimeout(() => t.remove(), 300);
  }, 2800);
};

export const download = (name: string, blob: Blob): void => {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
    // Not remembered.
  }
};
