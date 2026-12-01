/**
 * An on-brand background shader: slow NHS-blue ribbons drifting behind the white cards.
 *
 * One fixed full-screen WebGL canvas under the page (z-index 0; the shell sits above it). It draws at
 * a third of the screen's resolution and is scaled by CSS, since it is soft by design. It stops when
 * the tab is hidden, draws a single still frame under `prefers-reduced-motion`, and does nothing if
 * WebGL is unavailable, in which case the plain page colour shows.
 */

const VERTEX = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAGMENT = `
precision mediump float;
uniform vec2 res;
uniform float t;
uniform vec3 base;
uniform vec3 blue;
uniform vec3 light;
uniform float strength;

float wave(vec2 uv, float speed, float freq, float phase) {
  return sin(uv.x * freq + t * speed + phase + sin(uv.y * freq * 0.7 + t * speed * 0.6) * 1.4);
}

void main() {
  vec2 uv = gl_FragCoord.xy / res.y;
  float a = wave(uv, 0.18, 3.2, 0.0) + wave(uv + 3.1, 0.12, 2.1, 1.7);
  float b = wave(uv * 1.3, 0.1, 2.6, 4.0) + wave(uv.yx, 0.15, 1.8, 2.2);
  float ribbonA = smoothstep(0.55, 0.0, abs(a * 0.5 - 0.1 * uv.y));
  float ribbonB = smoothstep(0.5, 0.0, abs(b * 0.5 + 0.15));
  vec3 colour = base;
  colour = mix(colour, blue, ribbonA * strength);
  colour = mix(colour, light, ribbonB * strength * 0.9);
  float vignette = smoothstep(1.4, 0.2, length(gl_FragCoord.xy / res - 0.5) * 1.4);
  gl_FragColor = vec4(mix(base, colour, 0.55 + 0.45 * vignette), 1.0);
}`;

const hex = (value: string): [number, number, number] => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value.trim());
  return m ? [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255] : [1, 1, 1];
};

const palette = () => {
  const dark = document.documentElement.dataset.theme === 'dark';
  const style = getComputedStyle(document.documentElement);
  return dark
    ? { base: hex(style.getPropertyValue('--page') || '#0b1620'), blue: hex('#005eb8'), light: hex('#003087'), strength: 0.5 }
    : { base: hex(style.getPropertyValue('--page') || '#f0f4f5'), blue: hex('#41b6e6'), light: hex('#005eb8'), strength: 0.2 };
};

export const startShader = (): void => {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'shader';
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return;

  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : undefined;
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

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const [res, time, base, blue, light, strength] = ['res', 't', 'base', 'blue', 'light', 'strength'].map(uniform);

  const resize = () => {
    canvas.width = Math.max(2, Math.round(window.innerWidth / 3));
    canvas.height = Math.max(2, Math.round(window.innerHeight / 3));
    gl.viewport(0, 0, canvas.width, canvas.height);
  };

  const draw = (seconds: number) => {
    const colours = palette();
    gl.uniform2f(res, canvas.width, canvas.height);
    gl.uniform1f(time, seconds);
    gl.uniform3fv(base, colours.base);
    gl.uniform3fv(blue, colours.blue);
    gl.uniform3fv(light, colours.light);
    gl.uniform1f(strength, colours.strength);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  resize();
  window.addEventListener('resize', () => {
    resize();
    draw(performance.now() / 1000);
  });
  document.body.prepend(canvas);

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  const loop = (now: number) => {
    draw(now / 1000);
    frame = requestAnimationFrame(loop);
  };
  const run = () => {
    cancelAnimationFrame(frame);
    if (reduced.matches || document.hidden) draw(12);
    else frame = requestAnimationFrame(loop);
  };
  document.addEventListener('visibilitychange', run);
  reduced.addEventListener('change', run);
  // A theme switch changes the palette; redraw even while paused.
  new MutationObserver(() => draw(performance.now() / 1000)).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  run();
};
