/** A light fall of snow on a canvas above the map. Off for reduced motion, paused in a hidden tab. */

interface Flake {
  x: number;
  y: number;
  r: number;
  speed: number;
  drift: number;
  phase: number;
}

export const startSnow = (canvas: HTMLCanvasElement, reduceMotion: boolean): void => {
  const ctx = canvas.getContext('2d');
  if (!ctx || reduceMotion) {
    canvas.hidden = true;
    return;
  }
  let width = 0;
  let height = 0;
  let flakes: Flake[] = [];
  const size = (): void => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const count = Math.round(Math.min(90, Math.max(30, (width * height) / 22000)));
    flakes = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.8 + Math.random() * 2.2,
      speed: 12 + Math.random() * 26,
      drift: 6 + Math.random() * 14,
      phase: Math.random() * Math.PI * 2,
    }));
  };
  size();
  window.addEventListener('resize', size);

  // The colour follows the theme (--snow); read it twice a second, not every frame.
  let colour = '#6cbfe3';
  let colourAt = 0;
  let last = performance.now();
  const frame = (now: number): void => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (now - colourAt > 500) {
      colour = getComputedStyle(canvas).getPropertyValue('--snow').trim() || colour;
      colourAt = now;
    }
    ctx.clearRect(0, 0, width, height);
    for (const f of flakes) {
      f.y += f.speed * dt;
      f.phase += dt * 0.8;
      f.x += Math.sin(f.phase) * f.drift * dt;
      if (f.y > height + 4) {
        f.y = -4;
        f.x = Math.random() * width;
      }
      ctx.globalAlpha = 0.25 + f.r * 0.16;
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!document.hidden) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      last = performance.now();
      requestAnimationFrame(frame);
    }
  });
};
