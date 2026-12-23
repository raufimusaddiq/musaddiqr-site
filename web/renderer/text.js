// Draws Blood's text runs at the full density of the screen. Each run is set
// once into an atlas; after that a frame only places the finished pictures,
// so scrolling never sets type again.
import { FACES } from './render.js';

const SIZE = 2048;
const WORDS = 16;

export function typesetter(labels) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, `#version 300 es
    layout(location=0) in vec4 aRect;
    layout(location=1) in vec4 aCell;
    layout(location=2) in vec4 aClip;
    layout(location=3) in vec4 aInk;
    uniform vec2 uSize;
    out vec2 vUV;
    flat out vec4 vInk;
    void main() {
      vec2 lo = max(aRect.xy, aClip.xy), hi = max(lo, min(aRect.xy + aRect.zw, aClip.zw));
      vec2 p = mix(lo, hi, vec2(gl_VertexID & 1, gl_VertexID >> 1));
      vUV = (aCell.xy + (p - aRect.xy) / aRect.zw * aCell.zw) / ${SIZE}.;
      vInk = aInk;
      gl_Position = vec4(p / uSize * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
    }`], [gl.FRAGMENT_SHADER, `#version 300 es
    precision highp float;
    uniform sampler2D uAtlas;
    in vec2 vUV;
    flat in vec4 vInk;
    out vec4 frag;
    void main() { frag = vInk * texture(uAtlas, vUV).r; }`]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Text layer unavailable:', gl.getProgramInfoLog(program));
    return null;
  }
  const size = gl.getUniformLocation(program, 'uSize');
  const buffer = gl.createBuffer(), atlas = gl.createTexture();
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, atlas);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, SIZE, SIZE);
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ]) gl.texParameteri(gl.TEXTURE_2D, name, value);
  // White ink on a clear page: premultiplied red is the coverage.
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, WORDS * 4, i * 16);
    gl.vertexAttribDivisor(i, 1);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const page = document.createElement('canvas');
  const pen = page.getContext('2d', { willReadFrequently: true });
  const cells = new Map(), inks = new Map();
  let x = 0, y = 0, row = 0;
  const reset = () => { cells.clear(); x = y = row = 0; };
  const set = (run, density) => {
    const font = FACES[run.face] ?? FACES[0];
    pen.font = font.replace('{s}', String(run.size));
    const natural = pen.measureText(run.text).width;
    const scale = Math.min(density, (SIZE - 80) / Math.max(1, natural + run.size * .4));
    const pad = Math.ceil(run.size * scale * .2) + 2;
    const w = Math.ceil(natural * scale) + 2 * pad, h = Math.ceil(run.size * scale * 1.6) + 4;
    if (x + w > SIZE) { x = 0; y += row; row = 0; }
    if (y + h > SIZE || w > SIZE) return null;
    if (page.width < w || page.height < h) {
      page.width = Math.max(page.width, w);
      page.height = Math.max(page.height, h);
    }
    const middle = Math.round(h / 2);
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, page.width, page.height);
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.font = font.replace('{s}', String(run.size));
    pen.textBaseline = 'middle';
    pen.fillStyle = '#fff';
    pen.fillText(run.text, pad / scale, middle / scale);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RED, gl.UNSIGNED_BYTE, page);
    const cell = { x, y, w, h, pad, middle, natural, scale, density, size: run.size };
    x += w;
    row = Math.max(row, h);
    return cell;
  };
  // While the page moves, type that is zooming a little reuses its last
  // picture. It is set again, exactly, when the page rests.
  const find = (run, density, moving) => {
    const key = run.face + run.text;
    let list = cells.get(key);
    if (!list) cells.set(key, list = []);
    let near = null;
    for (const cell of list) {
      if (cell.density !== density) continue;
      if (cell.size === run.size) return cell;
      const off = Math.abs(run.size / cell.size - 1);
      if (off < .2 && (!near || off < Math.abs(run.size / near.size - 1))) near = cell;
    }
    if (moving && near) return near;
    const cell = set(run, density);
    if (cell) list.push(cell);
    return cell;
  };
  const inkOf = css => {
    let v = inks.get(css);
    if (!v) {
      const [r, g, b, a] = css.match(/[\d.e-]+/g).map(Number);
      v = [r / 255 * a, g / 255 * a, b / 255 * a, a];
      if (inks.size > 1024) inks.clear();
      inks.set(css, v);
    }
    return v;
  };

  let data = new Float32Array(WORDS * 64), shown = new Float32Array(0), held = 0, stale = true;
  const fonts = () => { reset(); stale = true; };
  document.fonts?.addEventListener('loadingdone', fonts);
  const layer = {
    lost: false,
    destroy() {
      layer.lost = true;
      document.fonts?.removeEventListener('loadingdone', fonts);
      canvas.remove();
    },
    draw(runs, width, height, density, moving) {
      const cw = Math.round(width * density), ch = Math.round(height * density);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
        stale = true;
      }
      if (data.length < runs.length * WORDS) data = new Float32Array(runs.length * WORDS * 2);
      let n = 0;
      for (let attempt = 0; attempt < 2; attempt++) {
        n = 0;
        let full = false;
        for (const over of [false, true]) {
          for (const r of runs) {
            if (!!r.overlay !== over || !(r.w > 0 && r.h > 0) || !r.text) continue;
            const c = find(r, density, moving);
            if (!c) { full = true; break; }
            // Cell pixels to screen pixels: one to one unless the type zooms
            // or has to be squeezed into its box.
            const k = r.size / c.size * density / c.scale;
            const wide = c.natural * r.size / c.size, squeeze = wide > r.w ? r.w / wide : 1;
            const left = (r.x + r.align * (r.w - wide * squeeze) / 2) * density;
            const [bx, by, bw, bh] = r.bounds, ink = inkOf(r.ink), at = n * WORDS;
            data[at] = Math.round(left - (c.pad - 1) * k * squeeze);
            data[at + 1] = Math.round(Math.round((r.y + r.h / 2) * density) - (c.middle - 1) * k);
            data[at + 2] = (c.w - 2) * k * squeeze;
            data[at + 3] = (c.h - 2) * k;
            data[at + 4] = c.x + 1;
            data[at + 5] = c.y + 1;
            data[at + 6] = c.w - 2;
            data[at + 7] = c.h - 2;
            data[at + 8] = Math.round(bx * density);
            data[at + 9] = Math.round(by * density);
            data[at + 10] = Math.round((bx + bw) * density);
            data[at + 11] = Math.round((by + bh) * density);
            data.set(ink, at + 12);
            n++;
          }
          if (full) break;
        }
        if (!full) break;
        reset();
      }
      const used = n * WORDS;
      let same = !stale && n === held;
      for (let i = 0; same && i < used; i++) same = data[i] === shown[i];
      if (same) return;
      stale = false;
      held = n;
      if (shown.length < used) shown = new Float32Array(data.length);
      shown.set(data.subarray(0, used));
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!n) return;
      gl.uniform2f(size, cw, ch);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, used), gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    },
  };
  canvas.addEventListener('webglcontextlost', () => layer.destroy());
  labels.after(canvas);
  return layer;
}
