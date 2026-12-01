/** Small DOM helpers shared by every part of the page. Text always goes in as text, never as HTML. */

import { PRIORITIES, type PriorityTone } from './config';
import type { User } from './data';

export const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text?: string,
): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export const button = (className: string, label: string, onClick: () => void): HTMLButtonElement => {
  const node = el('button', className, label);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
};

const NS = 'http://www.w3.org/2000/svg';

export const svg = (viewBox: string, markup: string, className = ''): SVGSVGElement => {
  const node = document.createElementNS(NS, 'svg');
  node.setAttribute('viewBox', viewBox);
  node.setAttribute('aria-hidden', 'true');
  if (className) node.setAttribute('class', className);
  node.innerHTML = markup;
  return node;
};

/** Strokes on a 16 grid. Static markup only. */
const PRIORITY_GLYPHS: Record<PriorityTone, string> = {
  critical: '<path d="M8 1.5c.4 2.2 3.6 3.6 3.6 7.2A3.6 3.6 0 0 1 8 14.5a3.6 3.6 0 0 1-3.6-3.8c0-1.4.7-2.3 1.4-3 .1 1 .6 1.5 1.1 1.7C6.6 6 7 3.6 8 1.5Z"/>',
  high: '<path d="m3.5 8.5 4.5-4.5 4.5 4.5M3.5 13l4.5-4.5 4.5 4.5"/>',
  medium: '<path d="M3.5 6.5h9M3.5 9.5h9"/>',
  low: '<path d="m3.5 6.5 4.5 4.5 4.5-4.5"/>',
};

export const priorityIcon = (tone: PriorityTone): SVGSVGElement =>
  svg('0 0 16 16', PRIORITY_GLYPHS[tone], `glyph glyph--${tone}`);

export const ICONS = {
  open: '<path d="M6 3.5 10.5 8 6 12.5"/>',
  close: '<path d="m4 4 8 8M12 4l-8 8"/>',
  check: '<path d="m3.5 8.5 3 3 6-7"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1.5"/><path d="M5.5 7V5.5a2.5 2.5 0 0 1 5 0V7"/>',
  search: '<circle cx="7" cy="7" r="4.2"/><path d="m10.2 10.2 3.3 3.3"/>',
  sun: '<circle cx="8" cy="8" r="2.8"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1"/>',
  moon: '<path d="M13 9.6A5.4 5.4 0 0 1 6.4 3 5.5 5.5 0 1 0 13 9.6Z"/>',
  bug: '<ellipse cx="8" cy="9.5" rx="3" ry="4"/><path d="M5.5 6.5 3.5 5M10.5 6.5 12.5 5M5 9.5H2.5M11 9.5h2.5M5.5 12.5 3.5 14M10.5 12.5l2 1.5M6.5 5.6C6.8 4.4 7.3 3 8 3s1.2 1.4 1.5 2.6"/>',
} as const;

export const icon = (name: keyof typeof ICONS, className = 'glyph'): SVGSVGElement => svg('0 0 16 16', ICONS[name], className);

export interface Segmented<T extends string> {
  readonly element: HTMLElement;
  set(value: T): void;
  /** A count beside each pill's label; ids missing from `counts` show none. */
  setCounts(counts: Partial<Record<T, number>>): void;
}

/** A row of mutually exclusive pills: the status scope on the table, the windows on the side cards. */
export const segmented = <T extends string>(
  label: string,
  items: readonly { readonly id: T; readonly label: string }[],
  initial: T,
  onChange: (value: T) => void,
): Segmented<T> => {
  const element = el('div', 'segmented');
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', label);
  const pills = items.map((item) => {
    const pill = button('pill', '', () => {
      set(item.id);
      onChange(item.id);
    });
    const count = el('span', 'pill-count');
    pill.append(el('span', 'pill-label', item.label), count);
    element.append(pill);
    return { id: item.id, pill, count };
  });
  const set = (value: T) => {
    for (const { id, pill } of pills) pill.setAttribute('aria-pressed', String(id === value));
  };
  set(initial);
  return {
    element,
    set,
    setCounts(counts) {
      for (const { id, count } of pills) {
        const value = counts[id];
        count.textContent = value === undefined ? '' : integer.format(value);
      }
    },
  };
};

export interface PriorityPicker {
  readonly element: HTMLElement;
  /** `undefined` leaves every button unchecked. */
  set(id: number | undefined): void;
  setDisabled(disabled: boolean): void;
}

/** Four icon buttons, one checked: the panel's priority and the new-bug form's. */
export const priorityPicker = (label: string, initial: number | undefined, onPick: (id: number) => void): PriorityPicker => {
  const element = el('div', 'priority-set');
  element.setAttribute('role', 'radiogroup');
  element.setAttribute('aria-label', label);
  const buttons = PRIORITIES.map((p) => {
    const node = el('button', `prio prio--${p.tone}`);
    node.type = 'button';
    node.setAttribute('role', 'radio');
    node.append(priorityIcon(p.tone), el('span', '', p.name));
    node.addEventListener('click', () => onPick(p.id));
    element.append(node);
    return { id: p.id, node };
  });
  const set = (id: number | undefined) => {
    for (const { id: own, node } of buttons) node.setAttribute('aria-checked', String(own === id));
  };
  set(initial);
  return {
    element,
    set,
    setDisabled(disabled) {
      for (const { node } of buttons) node.disabled = disabled;
    },
  };
};

const initialsOf = (name: string): string => {
  const parts = name.split(/[\s._+@-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1]![0]! : '')).toUpperCase();
};

/** One of the six category colours per person, stable across the page. */
const toneOf = (key: string): number => {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return (hash % 6) + 1;
};

export const avatar = (user: User | undefined, email: string, size: 'sm' | 'md' = 'sm'): HTMLElement => {
  const name = user?.name || email || 'Nobody';
  const node = el('span', `avatar avatar--${size}`);
  node.style.setProperty('--tone', `var(--cat-${toneOf(email || name)})`);
  node.title = name;
  const initials = el('span', 'avatar-initials', initialsOf(name));
  node.append(initials);
  if (user?.image) {
    const image = el('img', 'avatar-image');
    image.alt = '';
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    // A picture that does not load leaves the initials showing.
    image.addEventListener('load', () => node.classList.add('is-loaded'));
    image.src = user.image;
    node.append(image);
  }
  return node;
};

const WHEN = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const DAY = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' });

export const fullDate = (ms: number): string => (ms ? WHEN.format(ms) : '');

/** "3 days ago" for the table; the full date goes in the tooltip. */
export const ago = (ms: number, now = Date.now()): string => {
  if (!ms) return '';
  const minutes = Math.round((now - ms) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return DAY.format(ms);
};

const STATUS_TONE: Record<string, number> = {
  Backlog: 6,
  'In Development': 5,
  'Code review': 4,
  'In QA': 3,
  'Tested on RC': 1,
  Done: 1,
  Rejected: 2,
  Discontinued: 6,
};

/** A status as a soft pill; the tone is one of the category colours, so light and dark both work. */
export const statusPill = (status: string): HTMLElement => {
  const pill = el('span', `status status--${status === 'Done' ? 'done' : 'open'}`, status || 'No status');
  pill.style.setProperty('--tone', `var(--cat-${STATUS_TONE[status] ?? 6})`);
  return pill;
};

export const priorityLabel = (tone: PriorityTone, name: string): HTMLElement => {
  const node = el('span', `priority priority--${tone}`);
  node.append(priorityIcon(tone), el('span', 'priority-name', name));
  return node;
};

export const integer = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });

/** The reason a failed request gives, without the query that travelled with it. */
export const reasonOf = (error: unknown): string => {
  const text = error instanceof Error ? error.message : String(error);
  return text.split('\nQuery:')[0]!.trim() || 'The request failed.';
};
