/**
 * Dispatch Board shader: a faint street grid on warm paper with two slow route pulses (teal and amber) travelling
 * along it from a depot glow. Fixed behind the cards, quiet by design, paused under prefers-reduced-motion.
 */

const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
const FRAG = `
precision mediump float;
uniform vec2 res; uniform float t;
float line(float v, float w){ return smoothstep(w, 0.0, abs(fract(v) - 0.5) - 0.5 + w); }
void main(){
  vec2 uv = gl_FragCoord.xy / res.xy;
  float asp = res.x / res.y;
  vec2 q = vec2(uv.x * asp, uv.y);
  float a = 0.52;
  mat2 r = mat2(cos(a), -sin(a), sin(a), cos(a));
  vec2 g = r * (q * 9.0);
  float grid = max(line(g.x, 0.018), line(g.y, 0.018));
  vec3 bg = vec3(0.957, 0.965, 0.961);
  vec3 teal = vec3(0.12, 0.62, 0.54);
  vec3 amber = vec3(0.94, 0.63, 0.18);
  vec2 depot = vec2(0.28 * asp, 0.3);
  float glow = smoothstep(0.85, 0.0, distance(q, depot));
  float pulse = smoothstep(0.03, 0.0, abs(fract(distance(q, depot) * 1.4 - t * 0.035) - 0.5) - 0.47);
  float sweep = smoothstep(0.02, 0.0, abs(g.x - (6.0 + 5.0 * sin(t * 0.05))));
  vec3 col = bg;
  col -= vec3(0.02, 0.015, 0.012) * grid;
  col = mix(col, teal, glow * 0.07);
  col = mix(col, teal, pulse * glow * 0.16 * grid + pulse * glow * 0.03);
  col = mix(col, amber, sweep * grid * 0.10);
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
    canvas.width = Math.max(2, Math.floor(window.innerWidth * 0.6));
    canvas.height = Math.max(2, Math.floor(window.innerHeight * 0.6));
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
