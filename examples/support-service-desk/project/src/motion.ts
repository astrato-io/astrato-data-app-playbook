/**
 * The page's small motions: a count-up for the headline figures, bars that grow, and a burst of
 * confetti when a bug is resolved. Every one is skipped under `prefers-reduced-motion` (the CSS
 * switches the rest off), and none of them is allowed to hold a figure back: a tab that is not
 * being painted never runs animation frames, so a timer delivers the final value regardless.
 */

export const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Runs `work` after the next paint so a width set from zero transitions instead of appearing. */
export const afterPaint = (work: () => void): void => {
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    work();
  };
  requestAnimationFrame(() => requestAnimationFrame(once));
  window.setTimeout(once, 250);
};

const running = new WeakMap<HTMLElement, { frame: number; timer: number }>();

export const countUp = (element: HTMLElement, to: number, format: (value: number) => string, duration = 900): void => {
  const previous = running.get(element);
  if (previous) {
    cancelAnimationFrame(previous.frame);
    clearTimeout(previous.timer);
    running.delete(element);
  }
  const from = Number(element.dataset.value ?? 0);
  element.dataset.value = String(to);
  if (reducedMotion() || from === to) {
    element.textContent = format(to);
    return;
  }
  const start = performance.now();
  const state = { frame: 0, timer: 0 };
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / duration);
    element.textContent = format(from + (to - from) * (1 - Math.pow(1 - t, 3)));
    if (t < 1) state.frame = requestAnimationFrame(step);
    else running.delete(element);
  };
  state.frame = requestAnimationFrame(step);
  state.timer = window.setTimeout(() => {
    cancelAnimationFrame(state.frame);
    running.delete(element);
    element.textContent = format(to);
  }, duration + 400);
  running.set(element, state);
};

const CONFETTI_TONES = ['--cat-1', '--cat-2', '--cat-3', '--cat-4', '--cat-5'];

/** Pieces fall from the button that resolved the bug; each removes itself when its animation ends. */
export const confetti = (origin: HTMLElement): void => {
  if (reducedMotion()) return;
  const box = origin.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.className = 'confetti';
  layer.style.left = `${box.left + box.width / 2}px`;
  layer.style.top = `${box.top + box.height / 2}px`;
  for (let i = 0; i < 28; i++) {
    const piece = document.createElement('i');
    const angle = (Math.PI * 2 * i) / 28 + Math.random() * 0.4;
    const distance = 60 + Math.random() * 90;
    piece.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
    piece.style.setProperty('--dy', `${Math.sin(angle) * distance - 30}px`);
    piece.style.setProperty('--rot', `${Math.round(Math.random() * 540 - 270)}deg`);
    piece.style.setProperty('--tone', `var(${CONFETTI_TONES[i % CONFETTI_TONES.length]})`);
    piece.style.animationDelay = `${Math.round(Math.random() * 80)}ms`;
    layer.append(piece);
  }
  document.body.append(layer);
  window.setTimeout(() => layer.remove(), 1400);
};
