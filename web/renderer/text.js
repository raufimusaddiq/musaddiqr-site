// Draws the text at the full density of the screen. Blood places every line
// and looks after the atlas; this measures and draws the letters, because
// only the browser has the font.
import { FACES } from './render.js';
import { build } from './webgl.js';

const SIZE = 2048;
const LABEL = 64, ORDER = 10;
const MOVING = 1, REDRAW = 2, FORGET = 4;

export function typesetter(labels) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if (!gl) return null;
  const { make, link, texture } = build(gl);
  let ink;
  try {
    ink = link(`#version 300 es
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
      }`, `#version 300 es
      precision highp float;
      uniform sampler2D uAtlas;
      in vec2 vUV;
      flat in vec4 vInk;
      out vec4 frag;
      void main() { frag = vInk * texture(uAtlas, vUV).r; }`);
    texture(0, gl.R8, SIZE, SIZE);
    gl.bindBuffer(gl.ARRAY_BUFFER, make('Buffer'));
  } catch (error) {
    console.warn('Text layer unavailable:', error.message);
    return null;
  }
  gl.useProgram(ink.program);
  // White ink on a clear page: premultiplied red is the coverage.
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 4, gl.FLOAT, false, LABEL, i * 16);
    gl.vertexAttribDivisor(i, 1);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const page = document.createElement('canvas');
  const pen = page.getContext('2d', { willReadFrequently: true });
  const fontOf = run => (FACES[run.face] ?? FACES[0]).replace('{s}', String(run.size));
  const set = (run, x, y, w, h, pad, middle, scale) => {
    if (page.width < w || page.height < h) {
      page.width = Math.max(page.width, w);
      page.height = Math.max(page.height, h);
    }
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, page.width, page.height);
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.font = fontOf(run);
    pen.textBaseline = 'middle';
    pen.fillStyle = '#fff';
    pen.fillText(run.text, pad / scale, middle / scale);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RED, gl.UNSIGNED_BYTE, page);
  };

  let flags = REDRAW;
  const fonts = () => { flags = REDRAW | FORGET; };
  document.fonts?.addEventListener('loadingdone', fonts);
  const layer = {
    lost: false,
    destroy() {
      layer.lost = true;
      document.fonts?.removeEventListener('loadingdone', fonts);
      canvas.remove();
    },
    draw(ui, frame, width, height, density, moving) {
      const cw = Math.round(width * density), ch = Math.round(height * density);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
        flags |= REDRAW;
      }
      if (moving) flags |= MOVING;
      let words = ui.words(frame, density, flags, 0);
      if (words.asks) {
        for (let i = 0; i < words.asks; i++) {
          const run = frame.runs[words.order[i * ORDER]];
          pen.font = fontOf(run);
          words.orderF[i * ORDER + 1] = pen.measureText(run.text).width;
        }
        words = ui.words(frame, density, flags & ~FORGET, words.asks);
      }
      flags = 0;
      for (let i = 0; i < words.fresh; i++) {
        const at = i * ORDER, [run, , x, y, w, h, pad, middle] = words.order.subarray(at, at + 8);
        set(frame.runs[run], x, y, w, h, pad, middle, words.orderF[at + 8]);
      }
      if (words.same) return;
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (!words.count) return;
      gl.uniform2f(ink.Size, cw, ch);
      gl.bufferData(gl.ARRAY_BUFFER, words.labels, gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, words.count);
    },
  };
  canvas.addEventListener('webglcontextlost', () => layer.destroy());
  labels.after(canvas);
  return layer;
}
