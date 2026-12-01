/** Small DOM helpers and the styled controls: dropdown, month picker, number stepper, toast, download. */

export const reduced = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
    // Storage can be blocked; the page works without it.
  }
};

// ── Formatting ───────────────────────────────────────────────────────────────────────────────
export const money = (n: number, digits = 1): string => {
  const a = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(digits)}M`;
  if (a >= 1e3) return `${sign}$${(a / 1e3).toFixed(a >= 1e5 ? 0 : digits)}K`;
  return `${sign}$${a.toFixed(0)}`;
};
export const moneyFull = (n: number): string => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-GB')}`;
export const num = (n: number): string => Math.round(n).toLocaleString('en-GB');
export const pct = (n: number, digits = 1): string => `${(n * 100).toFixed(digits)}%`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** `2026-10` reads as `Oct 2026`. */
export const monthName = (label: string, short = false): string => {
  const [y, m] = label.split('-');
  return `${MONTHS[Number(m) - 1]} ${short ? `'${y!.slice(2)}` : y}`;
};

export const toast = (message: string): void => {
  const node = el('div', 'toast', message);
  document.body.append(node);
  requestAnimationFrame(() => node.classList.add('show'));
  window.setTimeout(() => {
    node.classList.remove('show');
    window.setTimeout(() => node.remove(), 300);
  }, 2600);
};

export const download = (name: string, blob: Blob): void => {
  const url = URL.createObjectURL(blob);
  const a = el('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
};

// ── Popovers ─────────────────────────────────────────────────────────────────────────────────
let closeOpen: (() => void) | undefined;
document.addEventListener('click', () => closeOpen?.());
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeOpen?.();
});

const popover = (anchor: HTMLElement, pop: HTMLElement): { toggle: () => void; close: () => void } => {
  const close = () => {
    pop.hidden = true;
    anchor.classList.remove('open');
    if (closeOpen === close) closeOpen = undefined;
  };
  const toggle = () => {
    const wasHidden = pop.hidden;
    closeOpen?.();
    if (wasHidden) {
      pop.hidden = false;
      anchor.classList.add('open');
      closeOpen = close;
    }
  };
  pop.addEventListener('click', (e) => e.stopPropagation());
  anchor.addEventListener('click', (e) => {
    e.stopPropagation();
    toggle();
  });
  return { toggle, close };
};

export interface Option {
  readonly value: string;
  readonly label: string;
}

/** A styled dropdown: a button that opens a list. `value` '' is the "All" entry. */
export const dropdown = (config: { label: string; options: readonly Option[]; value: string; allLabel?: string; onChange: (value: string) => void; width?: string }): HTMLElement => {
  const root = el('div', 'dd');
  if (config.width) root.style.minWidth = config.width;
  const button = el('button', 'dd-button');
  button.type = 'button';
  const caption = el('span', 'dd-caption', config.label);
  const current = el('span', 'dd-value');
  const chevron = html('<svg class="dd-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>');
  button.append(caption, current, chevron);
  const list = el('div', 'dd-list');
  list.hidden = true;
  const all: Option[] = config.allLabel !== undefined ? [{ value: '', label: config.allLabel }, ...config.options] : [...config.options];
  const paint = (value: string) => {
    current.textContent = all.find((o) => o.value === value)?.label ?? '';
    for (const item of list.children) item.classList.toggle('on', (item as HTMLElement).dataset['value'] === value);
  };
  for (const option of all) {
    const item = el('button', 'dd-item', option.label);
    item.type = 'button';
    item.dataset['value'] = option.value;
    item.addEventListener('click', () => {
      pop.close();
      paint(option.value);
      config.onChange(option.value);
    });
    list.append(item);
  }
  root.append(button, list);
  const pop = popover(button, list);
  paint(config.value);
  return root;
};

/** A month picker: a popover of years, each a row of twelve month chips, with step arrows. */
export const monthPicker = (config: { months: readonly string[]; value: string; onChange: (value: string) => void }): HTMLElement => {
  const root = el('div', 'dd month');
  const prev = el('button', 'step', '‹');
  const next = el('button', 'step', '›');
  prev.type = 'button';
  next.type = 'button';
  prev.setAttribute('aria-label', 'Previous month');
  next.setAttribute('aria-label', 'Next month');
  const button = el('button', 'dd-button');
  button.type = 'button';
  const caption = el('span', 'dd-caption', 'Month');
  const current = el('span', 'dd-value');
  button.append(caption, current, html('<svg class="dd-chevron" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'));
  const pane = el('div', 'dd-list month-pane');
  pane.hidden = true;
  const set = new Set(config.months);
  const years = [...new Set(config.months.map((m) => m.slice(0, 4)))];
  const chips = new Map<string, HTMLButtonElement>();
  for (const year of years) {
    const row = el('div', 'month-year');
    row.append(el('span', 'month-year-label', year));
    const grid = el('div', 'month-grid');
    for (let m = 1; m <= 12; m += 1) {
      const label = `${year}-${String(m).padStart(2, '0')}`;
      const chip = el('button', 'month-chip', MONTHS[m - 1]);
      chip.type = 'button';
      chip.disabled = !set.has(label);
      chip.addEventListener('click', () => {
        pop.close();
        choose(label);
      });
      chips.set(label, chip);
      grid.append(chip);
    }
    row.append(grid);
    pane.append(row);
  }
  let value = config.value;
  const paint = () => {
    current.textContent = monthName(value);
    for (const [label, chip] of chips) chip.classList.toggle('on', label === value);
    const at = config.months.indexOf(value);
    prev.disabled = at <= 0;
    next.disabled = at >= config.months.length - 1;
  };
  const choose = (label: string) => {
    value = label;
    paint();
    config.onChange(label);
  };
  prev.addEventListener('click', () => choose(config.months[config.months.indexOf(value) - 1] ?? value));
  next.addEventListener('click', () => choose(config.months[config.months.indexOf(value) + 1] ?? value));
  root.append(prev, button, next, pane);
  const pop = popover(button, pane);
  paint();
  return root;
};

/** A number field with steppers: styled text input, never the browser's number input. */
export const numberField = (config: { label: string; value: number; min: number; max: number; step: number; suffix?: string; onChange: (value: number) => void }): HTMLElement => {
  const root = el('div', 'nf');
  root.append(el('span', 'nf-label', config.label));
  const box = el('div', 'nf-box');
  const minus = el('button', 'nf-step', '−');
  const plus = el('button', 'nf-step', '+');
  minus.type = 'button';
  plus.type = 'button';
  const input = el('input', 'nf-input');
  input.type = 'text';
  input.inputMode = 'decimal';
  let value = config.value;
  const clamp = (n: number) => Math.min(config.max, Math.max(config.min, Math.round(n / config.step) * config.step));
  const paint = () => {
    input.value = `${Number(value.toFixed(2))}${config.suffix ?? ''}`;
    minus.disabled = value <= config.min;
    plus.disabled = value >= config.max;
  };
  const set = (n: number) => {
    value = clamp(n);
    paint();
    config.onChange(value);
  };
  minus.addEventListener('click', () => set(value - config.step));
  plus.addEventListener('click', () => set(value + config.step));
  input.addEventListener('change', () => {
    const parsed = Number.parseFloat(input.value.replace(/[^0-9.-]/g, ''));
    set(Number.isFinite(parsed) ? parsed : value);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
  });
  box.append(minus, input, plus);
  root.append(box);
  paint();
  return root;
};

/** A segmented control for two or three choices. */
export const segmented = (config: { options: readonly Option[]; value: string; onChange: (value: string) => void }): HTMLElement => {
  const root = el('div', 'seg');
  const buttons = config.options.map((o) => {
    const b = el('button', 'seg-item', o.label);
    b.type = 'button';
    b.addEventListener('click', () => {
      for (const x of buttons) x.classList.toggle('on', x === b);
      config.onChange(o.value);
    });
    b.classList.toggle('on', o.value === config.value);
    root.append(b);
    return b;
  });
  return root;
};

/** A styled range slider with a live value readout: the track fills up to the thumb. Never the browser's default. */
export const slider = (config: { label: string; value: number; min: number; max: number; step: number; format: (n: number) => string; hint?: string; onChange: (value: number) => void }): HTMLElement => {
  const root = el('div', 'sl');
  const head = el('div', 'sl-head');
  const readout = el('output', 'sl-value');
  head.append(el('span', 'sl-label', config.label), readout);
  const input = el('input', 'sl-input');
  input.type = 'range';
  input.min = String(config.min);
  input.max = String(config.max);
  input.step = String(config.step);
  input.value = String(config.value);
  input.setAttribute('aria-label', config.label);
  const paint = () => {
    const value = Number(input.value);
    readout.textContent = config.format(value);
    input.style.setProperty('--fill', `${((value - config.min) / (config.max - config.min)) * 100}%`);
  };
  input.addEventListener('input', () => {
    paint();
    config.onChange(Number(input.value));
  });
  const scale = el('div', 'sl-scale');
  scale.append(el('span', undefined, config.format(config.min)), el('span', undefined, config.hint ?? ''), el('span', undefined, config.format(config.max)));
  root.append(head, input, scale);
  paint();
  return root;
};
