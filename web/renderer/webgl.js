// The renderer consumes the Blood frame in place. A single instanced draw
// keeps the particle and mesh counts independent of JS work per frame.
import { renderer as fallback, labels, load } from './render.js';

const STRIDE = 80;
const ATTRS = [
  [0, 4, false, 0],
  [1, 4, false, 16],
  [2, 2, true, 32],
  [3, 2, true, 40],
  [4, 2, true, 48],
  [5, 2, true, 56],
  [6, 2, true, 64],
  [7, 2, true, 72],
];

export async function renderer(back, fail, overlay) {
  let canvas = null;
  let gl = null;
  let program = null;
  let vs = null;
  let fs = null;
  let vbo = null;
  let capacity = 0;
  let lost = false;
  let dead = false;
  const uniform = {};
  const textures = [];

  const reportLoss = () => {
    const error = new Error('WebGL2 context lost');
    try {
      const result = fail(error);
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {}
  };

  const onLost = () => {
    lost = true;
    reportLoss();
  };

  const destroy = () => {
    if (dead) return;
    dead = true;
    if (canvas && canvas.removeEventListener) canvas.removeEventListener('webglcontextlost', onLost);
    if (gl) {
      for (const texture of textures) gl.deleteTexture(texture);
      if (vbo) gl.deleteBuffer(vbo);
      if (program) gl.deleteProgram(program);
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
    }
    vbo = program = vs = fs = gl = null;
  };

  try {
    canvas = back.cloneNode(false);
    gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
    });
    if (!gl) throw new Error('WebGL2 unavailable');

    const [vsrc, fsrc] = await Promise.all([
      load(new URL('reef.vert', import.meta.url)).then(r => r.text()),
      load(new URL('reef.frag', import.meta.url)).then(r => r.text()),
    ]);

    const compile = (type, source) => {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('Unable to create shader');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(shader);
        gl.deleteShader(shader);
        throw new Error(log || 'Shader compile failed');
      }
      return shader;
    };

    vs = compile(gl.VERTEX_SHADER, vsrc);
    fs = compile(gl.FRAGMENT_SHADER, fsrc);
    program = gl.createProgram();
    if (!program) throw new Error('Unable to create program');
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || 'Program link failed');
    }

    uniform.size = gl.getUniformLocation(program, 'uSize');
    uniform.scale = gl.getUniformLocation(program, 'uScale');
    uniform.scene = gl.getUniformLocation(program, 'uScene');
    uniform.depth = gl.getUniformLocation(program, 'uDepth');

    vbo = gl.createBuffer();
    if (!vbo) throw new Error('Unable to create vertex buffer');
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    for (const [location, size, integer, offset] of ATTRS) {
      gl.enableVertexAttribArray(location);
      if (integer) gl.vertexAttribIPointer(location, size, gl.UNSIGNED_INT, STRIDE, offset);
      else gl.vertexAttribPointer(location, size, gl.FLOAT, false, STRIDE, offset);
      gl.vertexAttribDivisor(location, 1);
    }
    gl.useProgram(program);
    // Hold a complete 1px texture until each fish's artwork has decoded.
    const fishUniform = gl.getUniformLocation(program, 'uFishReady');
    let ready = 0;
    for (const [unit, name, file] of [[0, 'uOrange', 'anthias'], [1, 'uYellow', 'butterfly']]) {
      const texture = gl.createTexture();
      if (!texture) throw Error('Cannot allocate fish texture');
      textures.push(texture);
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.uniform1i(gl.getUniformLocation(program, name), unit);
      const image = new Image();
      image.onload = () => {
        if (dead || lost) return;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.generateMipmap(gl.TEXTURE_2D);
        if (++ready === 2) gl.uniform1i(fishUniform, 1);
      };
      image.src = new URL('../art/' + file + '.webp', import.meta.url);
    }
    if (gl.isContextLost()) throw Error('Lost graphics context during setup');
    canvas.addEventListener('webglcontextlost', onLost);
    back.replaceWith(canvas);
  } catch (error) {
    console.warn("WebGL2 unavailable, trying WebGPU:",error.message);
    destroy();
    return await fallback(back, fail, overlay);
  }

  const draw = (frame, width, height, scale, targets) => {
    if (lost || dead || !gl || gl.isContextLost()) return false;

    const count = frame && frame.count ? frame.count : 0;
    const bytes = frame && frame.quads ? frame.quads : null;
    const need = count * STRIDE;

    const cw = Math.max(1, Math.round(width * scale));
    const ch = Math.max(1, Math.round(height * scale));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    if (need > capacity) {
      let size = capacity ? capacity * 2 : STRIDE * 64;
      while (size < need) size *= 2;
      gl.bufferData(gl.ARRAY_BUFFER, size, gl.DYNAMIC_DRAW);
      capacity = size;
    }
    if (need) {
      if (!bytes || bytes.byteLength < need) return false;
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, bytes, 0, need);
    }

    let phase = 0, departure = 0, yaw = 0, pitch = 0, depth = 0;
    if (need >= STRIDE) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, STRIDE);
      if (view.getUint32(32, true) === 9) {
        phase = view.getFloat32(48, true);
        departure = view.getFloat32(52, true);
        yaw = view.getFloat32(64, true);
        pitch = view.getFloat32(68, true);
        depth = view.getFloat32(72, true) * .24;
      }
    }
    gl.viewport(0, 0, cw, ch);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);

    if (uniform.size) gl.uniform2f(uniform.size, width, height);
    if (uniform.scale) gl.uniform1f(uniform.scale, scale);
    if (uniform.scene) gl.uniform4f(uniform.scene, phase, departure, yaw, pitch);
    if (uniform.depth) gl.uniform1f(uniform.depth, depth);

    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);

    labels(targets.baseInk, frame.runs, width, height, scale, 'all', true);
    return false;
  };

  return ['WebGL2', draw, destroy];
}

const LO = 0x10dn, HI = 0x112n, REVIEW = 0x124n;
let hot = null, hid = null;
const clear = () => {
  if (hot) { hot.style.backgroundSize = ""; hot.style.backgroundPosition = ""; }
  hot = null; hid = null;
};
export function inspectImage(surface, frame, width, height, point, pressed) {
  if (!pressed || !point || !frame.modal) return clear();
  const c = frame.controls?.find(k => {
    const id = BigInt(k.id);
    return (id >= LO && id <= HI) || id === REVIEW;
  });
  if (!c) return clear();
  const [x, y, w, h] = c.rect, [px, py] = point;
  if (!w || !h || px < x || py < y || px > x + w || py > y + h) return clear();
  if (hid !== c.id) {
    clear();
    hid = c.id;
    hot = surface.querySelector(`#access-overlay button[data-id="${c.id.toString(16).padStart(16, "0")}"]`);
    if (!hot) { hid = null; return; }
  }
  hot.style.backgroundSize = "225% 225%";
  hot.style.backgroundPosition = `${((px - x) / w) * 100}% ${((py - y) / h) * 100}%`;
}

// Only synchronize project transforms while a project is in view.
// The scene timestamp, camera and chapter all come from Blood.
export function projectMotion(surface, frame) {
  if (frame.modal || !frame.count || frame.quads.byteLength < STRIDE) return;
  const q = new DataView(frame.quads.buffer, frame.quads.byteOffset, STRIDE);
  if (q.getUint32(32, true) !== 9) return;
  const scroll = q.getFloat32(72,true);
  if (scroll < 1 || scroll > 8) return;
  const still = frame.controls.some(c => c.id === 7n && c.name === 'Play motion');
  for (const c of frame.controls) {
    if (c.id < 269n || c.id > 274n || c.flags & 8) continue;
    const el = surface.querySelector(`[data-id="${c.id.toString(16).padStart(16,'0')}"]`);
    if (!el) continue;
    el.style.setProperty('--still', still ? '1' : '0');
    el.style.setProperty('--travel', String(Number(c.id) - 267 - scroll));
    el.style.setProperty('--yaw', String(q.getFloat32(64,true)));
    el.style.setProperty('--pitch', String(q.getFloat32(68,true)));
  }
}
