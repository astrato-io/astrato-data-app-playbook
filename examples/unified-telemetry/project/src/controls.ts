/** Styled controls in place of the browser's own: dropdown, calendar popover, range slider and tabs. */

import { el } from './ui';

const dismiss = (root: HTMLElement, close: () => void): (() => void) => {
  const down = (e: MouseEvent) => !root.contains(e.target as Node) && close();
  const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
  document.addEventListener('mousedown', down);
  document.addEventListener('keydown', key);
  return () => {
    document.removeEventListener('mousedown', down);
    document.removeEventListener('keydown', key);
  };
};

export interface Option<T> {
  readonly value: T;
  readonly label: string;
}

export const dropdown = <T extends string>(caption: string, options: readonly Option<T>[], value: T, pick: (v: T) => void): HTMLElement => {
  const root = el('div', 'pick');
  const button = el('button', 'pick-button');
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'listbox');
  const cap = el('span', 'pick-caption', caption);
  const label = el('span', 'pick-value');
  button.append(cap, label, el('i', 'pick-chevron'));
  const list = el('div', 'pick-pop');
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  root.append(button, list);
  let current = value;
  let release: (() => void) | undefined;
  const close = () => {
    list.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    release?.();
    release = undefined;
  };
  const paint = () => {
    label.textContent = options.find((o) => o.value === current)?.label ?? '';
    list.replaceChildren(
      ...options.map((o) => {
        const item = el('button', `pick-item${o.value === current ? ' is-on' : ''}`, o.label);
        item.type = 'button';
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(o.value === current));
        item.addEventListener('click', () => {
          current = o.value;
          paint();
          close();
          pick(o.value);
        });
        return item;
      }),
    );
  };
  button.addEventListener('click', () => {
    if (!list.hidden) return close();
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    release = dismiss(root, close);
  });
  paint();
  return root;
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
export const longDate = (v: string): string =>
  v ? new Date(`${v}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';

export const datePicker = (caption: string, value: string, pick: (v: string) => void): HTMLElement => {
  const root = el('div', 'pick');
  const button = el('button', 'pick-button');
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'dialog');
  const label = el('span', 'pick-value');
  button.append(el('span', 'pick-caption', caption), label, el('i', 'pick-cal'));
  const pop = el('div', 'pick-pop cal');
  pop.hidden = true;
  root.append(button, pop);
  let current = value;
  const start = new Date(`${value || new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  let year = start.getUTCFullYear();
  let month = start.getUTCMonth();
  let release: (() => void) | undefined;
  const close = () => {
    pop.hidden = true;
    release?.();
    release = undefined;
  };
  const draw = () => {
    const head = el('div', 'cal-head');
    const prev = el('button', 'cal-nav', '‹');
    const next = el('button', 'cal-nav', '›');
    prev.type = next.type = 'button';
    prev.setAttribute('aria-label', 'Previous month');
    next.setAttribute('aria-label', 'Next month');
    prev.addEventListener('click', () => {
      if (--month < 0) [month, year] = [11, year - 1];
      draw();
    });
    next.addEventListener('click', () => {
      if (++month > 11) [month, year] = [0, year + 1];
      draw();
    });
    head.append(prev, el('b', undefined, `${MONTHS[month]} ${year}`), next);
    const grid = el('div', 'cal-grid');
    for (const d of ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']) grid.append(el('span', 'cal-dow', d));
    const lead = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
    for (let k = 0; k < lead; k++) grid.append(el('span'));
    const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    for (let d = 1; d <= days; d++) {
      const v = iso(year, month, d);
      const cell = el('button', `cal-day${v === current ? ' is-on' : ''}`, String(d));
      cell.type = 'button';
      cell.addEventListener('click', () => {
        current = v;
        label.textContent = longDate(v);
        close();
        pick(v);
      });
      grid.append(cell);
    }
    pop.replaceChildren(head, grid);
  };
  button.addEventListener('click', () => {
    if (!pop.hidden) return close();
    draw();
    pop.hidden = false;
    release = dismiss(root, close);
  });
  label.textContent = current ? longDate(current) : 'Pick a date';
  return root;
};

export const slider = (caption: string, opts: { min: number; max: number; step: number; value: number; unit: string }, change: (v: number) => void): HTMLElement => {
  const root = el('label', 'slide');
  const top = el('span', 'slide-top');
  const out = el('b', 'slide-value');
  top.append(el('span', undefined, caption), out);
  const input = el('input');
  input.type = 'range';
  input.min = String(opts.min);
  input.max = String(opts.max);
  input.step = String(opts.step);
  input.value = String(opts.value);
  const paint = () => {
    const v = Number(input.value);
    out.textContent = `${v}${opts.unit}`;
    input.style.setProperty('--fill', `${((v - opts.min) / (opts.max - opts.min)) * 100}%`);
  };
  input.addEventListener('input', () => {
    paint();
    change(Number(input.value));
  });
  paint();
  root.append(top, input);
  return root;
};

export const tabs = <T extends string>(items: readonly Option<T>[], value: T, pick: (v: T) => void): HTMLElement => {
  const root = el('div', 'tabs');
  root.setAttribute('role', 'tablist');
  const paint = (current: T) =>
    root.replaceChildren(
      ...items.map((o) => {
        const b = el('button', `tab${o.value === current ? ' is-on' : ''}`, o.label);
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', String(o.value === current));
        b.addEventListener('click', () => {
          paint(o.value);
          pick(o.value);
        });
        return b;
      }),
    );
  paint(value);
  return root;
};
