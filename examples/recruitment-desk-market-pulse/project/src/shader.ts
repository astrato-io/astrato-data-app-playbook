/**
 * A quiet "contour map" behind the page: faint topographic isolines in navy drifting very slowly across cool paper,
 * with a thin aqua highlight. Peak contrast is a few percent so data stays legible. Fixed behind the shell, pauses when
 * the tab is hidden, draws one still frame under prefers-reduced-motion and does nothing without WebGL.
 */
const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';
const FRAGMENT = `
precision mediump float;
uniform vec2 res;
uniform float t;
float field(vec2 q) {
  return sin(q.x * 1.7 + t * 0.05) * 0.5 + sin(q.y * 2.3 - t * 0.04) * 0.4 + sin((q.x + q.y) * 1.1 + t * 0.03) * 0.6 + sin(length(q - vec2(1.3, 0.4)) * 3.2 - t * 0.05) * 0.5;
}
void main() {
  vec2 uv = gl_FragCoord.xy / res;
  vec2 q = vec2(uv.x * res.x / res.y, uv.y) * 2.2;
  float f = field(q) * 4.0;
  float d = abs(fract(f) - 0.5);
  float iso = smoothstep(0.47, 0.5, d);
  float gold = smoothstep(0.485, 0.5, abs(fract(f * 0.2) - 0.5));
  vec3 col = vec3(0.961, 0.969, 0.984);
  col = mix(col, vec3(0.74, 0.80, 0.90), iso * 0.45);
  col = mix(col, vec3(0.45, 0.88, 0.85), gold * iso * 0.5);
  float fade = smoothstep(0.0, 0.55, uv.y);
  col = mix(col, vec3(0.961, 0.969, 0.984), fade * 0.55);
  gl_FragColor = vec4(col, 1.0);
}`;

export const startShader = (): void => {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'shader';
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return;
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : undefined;
  };
  const vs = compile(gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT);
  if (!vs || !fs) return;
  const program = gl.createProgram()!;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const pos = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(pos);
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
  const res = gl.getUniformLocation(program, 'res');
  const time = gl.getUniformLocation(program, 't');
  const resize = () => {
    const scale = Math.min(window.devicePixelRatio || 1, 1) * 0.6;
    canvas.width = Math.max(2, Math.floor(window.innerWidth * scale));
    canvas.height = Math.max(2, Math.floor(window.innerHeight * scale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(res, canvas.width, canvas.height);
  };
  document.body.prepend(canvas);
  resize();
  window.addEventListener('resize', resize);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const draw = (ms: number) => {
    gl.uniform1f(time, ms / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  draw(8000);
  if (still) return;
  let raf = 0;
  const loop = (ms: number) => {
    draw(ms + 8000);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf);
    if (!document.hidden) raf = requestAnimationFrame(loop);
  });
};
