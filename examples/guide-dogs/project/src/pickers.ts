/** Styled controls in the app's own look: a dropdown, a slider with steppers, and a segmented switch. No native select, range or number input. */

import { el } from './ui';

const outside = (root: HTMLElement, close: () => void): (() => void) => {
  const onDown = (e: MouseEvent) => {
    if (!root.contains(e.target as Node)) close();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('mousedown', onDown);
  document.addEventListener('keydown', onKey);
  return () => {
    document.removeEventListener('mousedown', onDown);
    document.removeEventListener('keydown', onKey);
  };
};

/** A button that opens a list of options. */
export const dropdown = (options: readonly { value: string; label: string }[], value: string, pick: (value: string) => void): HTMLElement => {
  const root = el('div', 'picker');
  const button = el('button', 'picker-button');
  button.type = 'button';
  button.setAttribute('aria-haspopup', 'listbox');
  const label = el('span');
  button.append(label, el('i', 'picker-chevron'));
  const list = el('div', 'picker-pop picker-list');
  list.setAttribute('role', 'listbox');
  list.hidden = true;
  root.append(button, list);
  let current = value;
  let release: (() => void) | undefined;
  const close = () => {
    list.hidden = true;
    release?.();
    release = undefined;
  };
  const paint = () => {
    label.textContent = options.find((o) => o.value === current)?.label ?? '';
    list.replaceChildren();
    for (const o of options) {
      const item = el('button', `picker-item${o.value === current ? ' is-on' : ''}`, o.label);
      item.type = 'button';
      item.setAttribute('role', 'option');
      item.addEventListener('click', () => {
        current = o.value;
        paint();
        close();
        pick(o.value);
      });
      list.append(item);
    }
  };
  button.addEventListener('click', () => {
    if (!list.hidden) return close();
    list.hidden = false;
    release = outside(root, close);
  });
  paint();
  return root;
};

export interface SliderApi {
  readonly root: HTMLElement;
  set(value: number): void;
}

/** A track with a draggable thumb, keyboard arrows, and minus and plus steppers. */
export const slider = (opts: { min: number; max: number; step: number; value: number; format: (v: number) => string }, change: (v: number) => void): SliderApi => {
  const root = el('div', 'sld');
  const minus = el('button', 'sld-step', '−');
  const plus = el('button', 'sld-step', '+');
  minus.type = plus.type = 'button';
  minus.setAttribute('aria-label', 'Decrease');
  plus.setAttribute('aria-label', 'Increase');
  const track = el('div', 'sld-track');
  const fill = el('div', 'sld-fill');
  const zero = el('i', 'sld-zero');
  const thumb = el('button', 'sld-thumb');
  thumb.type = 'button';
  thumb.setAttribute('role', 'slider');
  thumb.setAttribute('aria-valuemin', String(opts.min));
  thumb.setAttribute('aria-valuemax', String(opts.max));
  const readout = el('output', 'sld-out');
  track.append(fill, zero, thumb);
  root.append(minus, track, plus, readout);
  let value = opts.value;
  const clamp = (v: number) => Math.min(opts.max, Math.max(opts.min, Math.round(v / opts.step) * opts.step));
  const pos = (v: number) => ((v - opts.min) / (opts.max - opts.min)) * 100;
  const paint = () => {
    const p = pos(value);
    const z = pos(0);
    thumb.style.left = `${p}%`;
    fill.style.left = `${Math.min(p, z)}%`;
    fill.style.width = `${Math.abs(p - z)}%`;
    zero.style.left = `${z}%`;
    readout.textContent = opts.format(value);
    thumb.setAttribute('aria-valuenow', String(value));
    thumb.setAttribute('aria-valuetext', opts.format(value));
  };
  const apply = (v: number, emit: boolean) => {
    const next = clamp(v);
    if (next === value) return;
    value = Math.round(next * 100) / 100;
    paint();
    if (emit) change(value);
  };
  const fromPointer = (e: PointerEvent) => {
    const r = track.getBoundingClientRect();
    apply(opts.min + ((e.clientX - r.left) / r.width) * (opts.max - opts.min), true);
  };
  track.addEventListener('pointerdown', (e) => {
    track.setPointerCapture(e.pointerId);
    fromPointer(e);
    const move = (ev: PointerEvent) => fromPointer(ev);
    const up = () => {
      track.removeEventListener('pointermove', move);
      track.removeEventListener('pointerup', up);
    };
    track.addEventListener('pointermove', move);
    track.addEventListener('pointerup', up);
  });
  thumb.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') apply(value - opts.step, true);
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') apply(value + opts.step, true);
  });
  minus.addEventListener('click', () => apply(value - opts.step, true));
  plus.addEventListener('click', () => apply(value + opts.step, true));
  paint();
  return {
    root,
    set(v) {
      value = clamp(v);
      paint();
    },
  };
};

/** A segmented switch. */
export const segmented = (options: readonly { id: string; label: string }[], current: string, pick: (id: string) => void, className = 'seg'): HTMLElement => {
  const seg = el('div', className);
  for (const o of options) {
    const b = el('button', o.id === current ? 'is-on' : undefined, o.label);
    b.type = 'button';
    b.dataset['id'] = o.id;
    b.addEventListener('click', () => {
      seg.querySelectorAll('button').forEach((x) => x.classList.toggle('is-on', x === b));
      pick(o.id);
    });
    seg.append(b);
  }
  return seg;
};
