/**
 * The page header background: slow diagonal ribbons in a five-colour gradient (magenta, orange,
 * yellow, violet, cyan), drawn at the display's resolution (up to 2x) and capped near 30 fps. It fades into
 * the page surface so cards stay legible. One still frame under reduced motion; paused while hidden.
 */

import { reduced } from './ui';

const VERTEX = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';

const FRAGMENT = `precision highp float;
uniform vec2 r; uniform float t;
// Dither only: a precision-safe hash (no sin), used to hide banding.
float h(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 ramp(float x){
  vec3 c0 = vec3(1.00, 0.84, 0.00);  // yellow
  vec3 c1 = vec3(1.00, 0.38, 0.09);  // orange
  vec3 c2 = vec3(0.93, 0.19, 0.98);  // magenta
  vec3 c3 = vec3(0.39, 0.36, 1.00);  // violet
  vec3 c4 = vec3(0.00, 0.83, 1.00);  // cyan
  x = clamp(x, 0.0, 1.0) * 4.0;
  if (x < 1.0) return mix(c0, c1, x);
  if (x < 2.0) return mix(c1, c2, x - 1.0);
  if (x < 3.0) return mix(c2, c3, x - 2.0);
  return mix(c3, c4, x - 3.0);
}
void main(){
  vec2 uv = gl_FragCoord.xy / r; uv.y = 1.0 - uv.y;
  vec2 p = vec2(uv.x * r.x / r.y, uv.y);
  // Smooth domain warp from layered sines: continuous everywhere, no lattice, no seams.
  float w = 0.30 * sin(p.x * 1.9 + t * 0.045 + 1.4 * sin(p.y * 2.3 - t * 0.037))
          + 0.18 * sin(p.y * 3.1 - t * 0.031 + 1.1 * sin(p.x * 2.7 + t * 0.026))
          + 0.08 * sin((p.x + p.y) * 5.3 + t * 0.05);
  float band = p.x * 0.34 + p.y * 0.62 + w;
  // A triangle wave rather than fract(): the ramp runs forward then back, so it never jumps.
  float v = band * 0.9 - t * 0.012;
  float x = abs(fract(v * 0.5) * 2.0 - 1.0);
  vec3 col = ramp(smoothstep(0.0, 1.0, x));
  float soft = 0.5 + 0.5 * sin(band * 30.0 - t * 0.2);
  col = mix(col, vec3(1.0), 0.07 * soft);
  // pastel wash, strongest on the left where the title sits, and a fade into the page surface
  float left = smoothstep(0.0, 0.62, uv.x);
  col = mix(vec3(0.965, 0.976, 0.988), col, 0.12 + 0.5 * left);
  float fade = smoothstep(0.62, 1.0, uv.y);
  col = mix(col, vec3(0.965, 0.976, 0.988), fade);
  col += (h(gl_FragCoord.xy + fract(t)) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

export const startShader = (canvas: HTMLCanvasElement): void => {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return;
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uR = gl.getUniformLocation(program, 'r');
  const uT = gl.getUniformLocation(program, 't');
  const size = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(2, Math.floor(canvas.clientWidth * dpr));
    canvas.height = Math.max(2, Math.floor(canvas.clientHeight * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  size();
  window.addEventListener('resize', size);
  const draw = (ms: number) => {
    gl.uniform2f(uR, canvas.width, canvas.height);
    gl.uniform1f(uT, ms / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  if (reduced()) {
    draw(9000);
    return;
  }
  let last = 0;
  const frame = (now: number) => {
    if (now - last > 32 && !document.hidden) {
      last = now;
      draw(now + 9000);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
};
