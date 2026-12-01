/**
 * Two quiet effects, both stopped under prefers-reduced-motion.
 *
 * `startShader`: a slow wash of pale sky and warm gold behind the cards, one fullscreen triangle drawn at a quarter of the
 * resolution and capped near 30 fps. One still frame under reduced motion; paused while the tab is hidden.
 *
 * `startPawTrail`: soft paw prints walk across the navy header from the logo, alternating left and right, and fade.
 */

import { reduced } from './ui';

const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';

const FRAG = `
precision mediump float;
uniform vec2 res;
uniform float t;
float blob(vec2 uv, vec2 c, float r) { return smoothstep(r, 0.0, length(uv - c)); }
void main() {
  vec2 uv = gl_FragCoord.xy / res.xy;
  float a = res.x / res.y;
  uv.x *= a;
  vec3 base = vec3(0.957, 0.980, 0.992);   // #f4fafd
  vec3 sky = vec3(0.486, 0.824, 1.0);      // #7cd2ff
  vec3 gold = vec3(1.0, 0.875, 0.498);     // #ffdf7f
  vec3 navy = vec3(0.0, 0.169, 0.357);     // #002b5b
  float s = t * 0.04;
  vec2 c1 = vec2(0.20 * a + 0.20 * sin(s * 1.3), 0.80 + 0.10 * cos(s * 1.1));
  vec2 c2 = vec2(0.88 * a + 0.18 * cos(s * 0.9), 0.28 + 0.14 * sin(s * 1.4));
  vec2 c3 = vec2(0.55 * a + 0.28 * sin(s * 0.7 + 2.0), 0.60 + 0.16 * cos(s * 0.8 + 1.0));
  vec2 c4 = vec2(0.06 * a + 0.10 * sin(s), 0.10 + 0.08 * cos(s * 1.7));
  vec3 col = base;
  col = mix(col, sky, 0.30 * blob(uv, c1, 0.62));
  col = mix(col, gold, 0.26 * blob(uv, c2, 0.50));
  col = mix(col, sky, 0.18 * blob(uv, c3, 0.52));
  col = mix(col, gold, 0.18 * blob(uv, c4, 0.42));
  col = mix(col, navy, 0.025);
  float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  col += (g - 0.5) * 0.010;
  gl_FragColor = vec4(col, 1.0);
}`;

export const startShader = (canvas: HTMLCanvasElement): void => {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return;
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uRes = gl.getUniformLocation(program, 'res');
  const uT = gl.getUniformLocation(program, 't');
  const resize = () => {
    canvas.width = Math.max(2, Math.floor(window.innerWidth * 0.25));
    canvas.height = Math.max(2, Math.floor(window.innerHeight * 0.25));
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  resize();
  window.addEventListener('resize', resize);
  const draw = (ms: number) => {
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uT, ms / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  if (reduced()) {
    draw(9000);
    return;
  }
  let last = 0;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (document.hidden || now - last < 33) return;
    last = now;
    draw(now);
  };
  requestAnimationFrame(frame);
};

// ── Paw trail ────────────────────────────────────────────────────────────────────────────────
interface Print {
  x: number;
  y: number;
  angle: number;
  size: number;
  born: number;
  life: number;
  alpha: number;
}

const paw = (ctx: CanvasRenderingContext2D, s: number): void => {
  ctx.beginPath();
  ctx.ellipse(0, s * 0.28, s * 0.52, s * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const [x, y, r] of [[-0.62, -0.1, 0.19], [-0.24, -0.5, 0.2], [0.24, -0.5, 0.2], [0.62, -0.1, 0.19]] as const) {
    ctx.beginPath();
    ctx.ellipse(x * s, y * s, r * s, r * s * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();
  }
};

export const startPawTrail = (canvas: HTMLCanvasElement): void => {
  const ctx = canvas.getContext('2d');
  if (!ctx || reduced()) return;
  let w = 0;
  let h = 0;
  const resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  new ResizeObserver(resize).observe(canvas);

  const prints: Print[] = [];
  let x = 190;
  let step = 0;
  let lastStep = 0;
  let phase = Math.random() * 6;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (document.hidden) {
      lastStep = now;
      return;
    }
    if (now - lastStep > 640) {
      lastStep = now;
      step += 1;
      x += 34;
      if (x > w - 30) {
        x = 190 + Math.random() * 40;
        phase = Math.random() * 6;
      }
      const wob = Math.sin(x / 140 + phase) * (h * 0.12);
      const side = step % 2 ? -1 : 1;
      prints.push({ x, y: h / 2 + wob + side * h * 0.16, angle: Math.PI / 2 + Math.cos(x / 140 + phase) * 0.25, size: h * 0.1, born: now, life: 4200, alpha: 0.26 });
    }
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#ffdf7f';
    for (let i = prints.length - 1; i >= 0; i -= 1) {
      const p = prints[i]!;
      const age = (now - p.born) / p.life;
      if (age >= 1) {
        prints.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = p.alpha * Math.min(1, age * 8) * (1 - age);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      paw(ctx, p.size);
      ctx.restore();
    }
  };
  requestAnimationFrame(frame);
};
