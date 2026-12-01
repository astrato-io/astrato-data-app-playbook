/**
 * The small amount of motion the page has: numbers that count up, charts that wipe in, and the
 * constellation behind the title. All of it is off under `prefers-reduced-motion`.
 */

const query = window.matchMedia('(prefers-reduced-motion: reduce)');
export const reducedMotion = (): boolean => query.matches;

const easeOut = (t: number): number => 1 - (1 - t) ** 3;

/** Runs `paint` with values from `from` to `to`; a newer call on the same element cancels the older. */
const running = new WeakMap<HTMLElement, number>();
export const countUp = (element: HTMLElement, from: number, to: number, paint: (value: number) => string, ms = 900): void => {
  const previous = running.get(element);
  if (previous !== undefined) cancelAnimationFrame(previous);
  if (reducedMotion() || from === to || document.hidden) {
    element.textContent = paint(to);
    return;
  }
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    element.textContent = paint(from + (to - from) * easeOut(t));
    if (t < 1) running.set(element, requestAnimationFrame(step));
    else running.delete(element);
  };
  running.set(element, requestAnimationFrame(step));
};

/**
 * Replays the wipe that makes a chart appear to grow: bars rise from the baseline, horizontal ones
 * and lines sweep in from the left. The charts draw on a canvas the page cannot reach into, so the
 * wipe is a clip on the host that holds them (styles.css, `.is-revealing`).
 */
export const reveal = (area: Element | null): void => {
  if (!(area instanceof HTMLElement) || reducedMotion()) return;
  area.classList.remove('is-revealing');
  // Reading a layout property flushes the style, so the animation restarts from its first frame.
  void area.offsetWidth;
  area.classList.add('is-revealing');
  area.addEventListener('animationend', () => area.classList.remove('is-revealing'), { once: true });
};

interface Dot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

export interface Constellation {
  /** Repaint with the current theme's colours (a static frame when motion is off). */
  restyle(): void;
}

/**
 * A faint field of drifting points joined by short lines, drawn behind the title. Cheap on purpose:
 * a few dozen points, no per-frame allocation, 30 frames a second at most, and no frames at all
 * while the tab is hidden or the canvas is scrolled out of view.
 */
export const createConstellation = (canvas: HTMLCanvasElement): Constellation => {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let nodes: Dot[] = [];
  let raf = 0;
  let last = 0;
  let visible = true;
  let dot = 'rgba(255,255,255,0.5)';
  let link = '255,255,255';

  const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const colours = () => {
    dot = token('--hero-dot') || dot;
    link = token('--hero-link') || link;
  };

  const seed = () => {
    const count = Math.max(16, Math.min(56, Math.round((width * height) / 14000)));
    nodes = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.18,
      vy: (Math.random() - 0.5) * 0.18,
      r: 0.8 + Math.random() * 1.4,
    }));
  };

  const resize = () => {
    const box = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    width = Math.max(1, Math.round(box.width));
    height = Math.max(1, Math.round(box.height));
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    seed();
    draw();
  };

  const LINK_DISTANCE = 120;
  function draw(): void {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i]!;
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j]!;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > LINK_DISTANCE * LINK_DISTANCE) continue;
        ctx.strokeStyle = `rgba(${link},${(1 - Math.sqrt(d2) / LINK_DISTANCE) * 0.5})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    ctx.fillStyle = dot;
    for (const n of nodes) {
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (now - last < 33) return;
    last = now;
    for (const n of nodes) {
      n.x += n.vx;
      n.y += n.vy;
      if (n.x < 0 || n.x > width) n.vx *= -1;
      if (n.y < 0 || n.y > height) n.vy *= -1;
    }
    draw();
  };

  const sync = () => {
    const run = visible && !document.hidden && !reducedMotion();
    // The CSS mesh behind the canvas pauses with it.
    canvas.parentElement?.toggleAttribute('data-paused', !run);
    if (run && !raf) raf = requestAnimationFrame(frame);
    if (!run && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };

  colours();
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    sync();
  }).observe(canvas);
  document.addEventListener('visibilitychange', sync);
  query.addEventListener('change', () => {
    sync();
    draw();
  });
  sync();

  return {
    restyle() {
      colours();
      draw();
    },
  };
};
