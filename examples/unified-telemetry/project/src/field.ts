/**
 * The background: Astrato's dark grid with slow dashed orbits, drawn on a 2D canvas behind the
 * cards. A few signal dots travel the orbits, one per platform. Still under prefers-reduced-motion.
 */

import { getMode } from './theme';

const ORBITS = [
  { r: 0.22, dash: [6, 7], speed: 0.00005, dot: '#5ab8f0' },
  { r: 0.34, dash: [3, 9], speed: -0.000035, dot: '#f2c94c' },
  { r: 0.47, dash: [10, 8], speed: 0.000025, dot: '#3ecf8e' },
  { r: 0.61, dash: [2, 10], speed: -0.00002, dot: '#8a7cf6' },
];

export const startField = (canvas: HTMLCanvasElement): void => {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let w = 0;
  let h = 0;
  const size = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const draw = (t: number) => {
    const light = getMode() === 'light';
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = light ? 'rgba(16, 17, 17, 0.045)' : 'rgba(255, 240, 225, 0.035)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }
    const cx = w * 0.82;
    const cy = h * 0.08;
    const base = Math.max(w, h);
    for (const o of ORBITS) {
      const r = o.r * base;
      const a = t * o.speed;
      ctx.save();
      ctx.setLineDash(o.dash);
      ctx.lineDashOffset = -t * o.speed * 400;
      ctx.strokeStyle = light ? 'rgba(16, 17, 17, 0.1)' : 'rgba(255, 240, 225, 0.07)';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = o.dot;
      ctx.globalAlpha = light ? 0.7 : 0.55;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = 'rgba(225, 44, 74, 0.5)';
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
  };
  let raf = 0;
  const loop = (t: number) => {
    draw(t);
    raf = still.matches || document.hidden ? 0 : requestAnimationFrame(loop);
  };
  const resume = () => {
    if (!raf && !still.matches && !document.hidden) raf = requestAnimationFrame(loop);
    else if (still.matches) draw(0);
  };
  size();
  draw(0);
  resume();
  window.addEventListener('resize', () => {
    size();
    draw(performance.now());
  });
  document.addEventListener('visibilitychange', resume);
  still.addEventListener('change', resume);
  window.addEventListener('themechange', () => draw(performance.now()));
};
