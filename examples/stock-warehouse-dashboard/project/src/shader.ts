/**
 * Pick Rush shader: a faint field of diagonal conveyor stripes drifting slowly across a warm paper background,
 * with two soft glows (rush orange, signal teal). Fixed behind the cards; paused under prefers-reduced-motion.
 */

const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
const FRAG = `
precision mediump float;
uniform vec2 res; uniform float t;
void main(){
  vec2 uv = gl_FragCoord.xy / res.xy;
  float asp = res.x / res.y;
  vec2 q = vec2(uv.x * asp, uv.y);
  vec3 paper  = vec3(0.985, 0.972, 0.953);
  vec3 orange = vec3(0.949, 0.361, 0.122);
  vec3 teal   = vec3(0.059, 0.639, 0.561);
  vec2 c1 = vec2(0.05 * asp + 0.06 * sin(t * 0.11), 1.0 + 0.04 * cos(t * 0.09));
  vec2 c2 = vec2(0.98 * asp + 0.05 * cos(t * 0.08), 0.08 + 0.05 * sin(t * 0.1));
  float a = smoothstep(1.0, 0.0, distance(q, c1));
  float b = smoothstep(0.9, 0.0, distance(q, c2));
  float s = fract((q.x * 0.9 + q.y) * 14.0 - t * 0.035);
  float stripe = smoothstep(0.0, 0.06, s) * smoothstep(0.16, 0.10, s);
  vec3 col = paper;
  col = mix(col, orange, a * 0.16);
  col = mix(col, teal, b * 0.14);
  col = mix(col, orange, stripe * a * 0.22);
  col = mix(col, teal, stripe * b * 0.18);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

export const startShader = (canvas: HTMLCanvasElement): void => {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false });
  if (!gl) return;
  const compile = (type: number, src: string): WebGLShader | null => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  const program = gl.createProgram();
  if (!vs || !fs || !program) return;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uRes = gl.getUniformLocation(program, 'res');
  const uT = gl.getUniformLocation(program, 't');

  const resize = () => {
    canvas.width = Math.max(2, Math.floor(window.innerWidth * 0.5));
    canvas.height = Math.max(2, Math.floor(window.innerHeight * 0.5));
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  const draw = (seconds: number) => {
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uT, seconds);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  resize();
  window.addEventListener('resize', () => {
    resize();
    draw(performance.now() / 1000);
  });
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0;
  const loop = (ms: number) => {
    draw(ms / 1000);
    raf = requestAnimationFrame(loop);
  };
  const sync = () => {
    cancelAnimationFrame(raf);
    if (reduced.matches) draw(8);
    else raf = requestAnimationFrame(loop);
  };
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', () => (document.hidden ? cancelAnimationFrame(raf) : sync()));
  sync();
};
