/** Small DOM and formatting helpers. Formatting only: no business number is computed here. */

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const nf = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
export const gbp = (v: number): string => `${v < 0 ? '−' : ''}£${nf.format(Math.abs(v))}`;
export const pct1 = (fraction: number): string => `${(fraction * 100).toFixed(1)}%`;
export const signed = (v: number, digits: number): string => {
  const s = Math.abs(v).toFixed(digits);
  return Number(s) === 0 ? (0).toFixed(digits) : `${v > 0 ? '+' : '−'}${s}`;
};

export const download = (name: string, blob: Blob): void => {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
