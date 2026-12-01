/**
 * Price Slider shader: faint iso-revenue curves (price x quantity = constant) drifting across a pale page,
 * with a soft orange glow that slides along one curve like a price being dragged. Fixed behind the cards,
 * half resolution, paused under prefers-reduced-motion and when the tab is hidden.
 */
const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
const FRAG = `
precision mediump float;
uniform vec2 res; uniform float t;
vec3 paper = vec3(0.957, 0.968, 0.972);
vec3 navy  = vec3(0.071, 0.149, 0.227);
vec3 green = vec3(0.059, 0.561, 0.435);
vec3 orange= vec3(0.949, 0.439, 0.114);
void main(){
  vec2 uv = gl_FragCoord.xy / res.xy;
  float asp = res.x / res.y;
  vec2 q = vec2(uv.x * asp, uv.y) + vec2(0.06, 0.08);
  float xy = max(q.x * q.y, 0.0004);
  float k = log(xy) * 3.1 - t * 0.035;
  float line = smoothstep(0.035, 0.0, abs(fract(k) - 0.5) - 0.455);
  float fade = smoothstep(0.0, 0.5, uv.y) * smoothstep(1.25, 0.35, uv.x * 0.8 + (1.0 - uv.y) * 0.3);
  // a slow marker running along one curve (price slider thumb)
  float ph = 0.5 + 0.42 * sin(t * 0.18);
  float cx = mix(0.25, 1.35, ph) * asp * 0.78;
  float cy = 0.17 / max(cx, 0.05);
  float d = distance(q, vec2(cx, cy));
  float glow = exp(-d * d * 120.0);
  vec3 col = paper;
  col = mix(col, navy, line * 0.075 * (0.4 + 0.6 * fade));
  col = mix(col, green, line * smoothstep(0.65, 1.0, uv.x) * 0.05);
  col = mix(col, orange, glow * 0.22);
  gl_FragColor = vec4(col, 1.0);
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
    if (reduced.matches) draw(9);
    else raf = requestAnimationFrame(loop);
  };
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', () => (document.hidden ? cancelAnimationFrame(raf) : sync()));
  sync();
};
