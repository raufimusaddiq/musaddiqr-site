// Blood owns the camera, water field, coral skeleton and instanced UI.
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
  const programs = [];
  let basin, coral, ink, water, branches, indices, mesh, coralVAO, quadVAO;
  let sun, lightMap, lightTarget;
  let fieldTarget, fieldBuffer, fieldW = 0, fieldH = 0;
  let vbo = null;
  let capacity = 0;
  let lost = false;
  let dead = false;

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
      if (fieldTarget) gl.deleteFramebuffer(fieldTarget);
      if (fieldBuffer) gl.deleteRenderbuffer(fieldBuffer);
      if (lightTarget) gl.deleteFramebuffer(lightTarget);
      if (lightMap) gl.deleteTexture(lightMap);
      if (water) gl.deleteTexture(water);
      if (indices) gl.deleteBuffer(indices);
      if (branches) gl.deleteBuffer(branches);
      if (vbo) gl.deleteBuffer(vbo);
      if (coralVAO) gl.deleteVertexArray(coralVAO);
      if (quadVAO) gl.deleteVertexArray(quadVAO);
      for (const p of programs) gl.deleteProgram(p);
    }
    gl = mesh = null;
  };

  try {
    canvas = back.cloneNode(false);
    gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
    });
    if (!gl) throw new Error('WebGL2 unavailable');

    const [vsrc, fsrc, basinSrc, coralVS, coralFS] = await Promise.all(
      ['reef.vert', 'reef.frag', 'basin.frag', 'coral.vert', 'coral.frag'].map(
        name => load(new URL(name, import.meta.url)).then(res => res.text())
      )
    );
    const link = (vertex, fragment) => {
      const p = gl.createProgram();
      if (!p) throw Error('Cannot allocate shader program');
      programs.push(p);
      for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type);
        if (!shader) throw Error('Cannot allocate shader');
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          const msg = gl.getShaderInfoLog(shader);
          gl.deleteShader(shader);
          throw Error(msg || 'Shader failed to compile');
        }
        gl.attachShader(p, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) || 'Shader link failed');
      const u = { program: p };
      for (const key of ['Size','Buffer','Scene','Scale','Depth','Scroll','Hand','Shadow','Mode','Water','Sun','Travel','Rise','Beam']) {
        u[key] = gl.getUniformLocation(p, 'u' + key);
      }
      return u;
    };
    basin = link(`#version 300 es
      void main() {
        vec2 xy = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        gl_Position = vec4(xy * 2. - 1., 0., 1.);
      }`, basinSrc);
    coral = link(coralVS, coralFS);
    ink = link(vsrc, fsrc);

    // R8 height samples from the solver, updated with one 4 KiB upload.
    water = gl.createTexture();
    if (!water) throw Error('Cannot allocate wave field');
    gl.bindTexture(gl.TEXTURE_2D, water);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 128, 32, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(4096).fill(128));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.useProgram(basin.program);
    gl.uniform1i(basin.Water, 0);

    // Render from the sun once when a colony is uploaded. The branches
    // carry their light coordinates through the gentle sway and parallax.
    // This avoids a second mesh pass on every phone frame.
    sun = link(coralVS, `#version 300 es
      precision highp float;
      void main() {}`);
    lightMap = gl.createTexture();
    lightTarget = gl.createFramebuffer();
    if (!lightTarget || !lightMap) throw Error('Cannot allocate reef shadow map');
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, lightMap);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 1024, 512);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lightTarget);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, lightMap, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('Incomplete shadow framebuffer');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(coral.program);
    gl.uniform1i(coral.Sun, 1);
    gl.uniform1i(coral.Water, 0);
    fieldBuffer = gl.createRenderbuffer();
    fieldTarget = gl.createFramebuffer();
    if (!fieldBuffer || !fieldTarget) throw Error('Cannot allocate ocean framebuffer');

    // Four vec4s per branch. The vertex shader sweeps a tube around
    // each pair of endpoints, and keeps the vertex indices fixed.
    branches = gl.createBuffer();
    coralVAO = gl.createVertexArray();
    quadVAO = gl.createVertexArray();
    if (!branches || !coralVAO || !quadVAO) throw Error('Cannot allocate mesh');
    gl.bindVertexArray(coralVAO);
    indices = gl.createBuffer();
    if (!indices) throw Error("Cannot allocate tube indices");
    const faces = [];
    for (let ring = 0; ring < 3; ++ring) {
      for (let edge = 0; edge < 8; ++edge) {
        const a = ring * 8 + edge, b = ring * 8 + (edge + 1) % 8;
        faces.push(a, b, a + 8, a + 8, b, b + 8);
      }
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(faces), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, branches);
    for (let i = 0; i < 4; ++i) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(quadVAO);
    vbo = gl.createBuffer();
    if (!vbo) throw new Error('Unable to create vertex buffer');
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    for (const [location, size, integer, offset] of ATTRS) {
      gl.enableVertexAttribArray(location);
      if (integer) gl.vertexAttribIPointer(location, size, gl.UNSIGNED_INT, STRIDE, offset);
      else gl.vertexAttribPointer(location, size, gl.FLOAT, false, STRIDE, offset);
      gl.vertexAttribDivisor(location, 1);
    }
    if (gl.isContextLost()) throw Error('Lost graphics context during setup');
    canvas.addEventListener('webglcontextlost', onLost);
    back.replaceWith(canvas);
  } catch (error) {
    console.warn("WebGL2 unavailable, trying WebGPU:",error.message);
    destroy();
    // Both fallback canvases are transparent. Put Blood's software relief
    // under the ray; refresh its pixels only when the viewport changes.
    const [kind, paint, dispose] = await fallback(back, fail, overlay);
    const terrain = document.createElement('canvas');
    terrain.setAttribute('aria-hidden', 'true');
    const surface = document.getElementById('surface');
    surface.prepend(terrain);
    const ctx = terrain.getContext('2d');
    function drawFallback(frame, w, h, scale, targets) {
      const q = frame.quads.byteLength >= STRIDE
        ? new DataView(frame.quads.buffer, frame.quads.byteOffset, STRIDE) : null;
      // Blood fades its reef over the relief while the dive is under way.
      terrain.hidden = !q || !(frame.mode === 3 || frame.mode === 0 && q.getFloat32(52, true) < .94);
      if (!terrain.hidden) {
        if (frame.caldera) {
          const { pixels, width, height } = frame.caldera;
          terrain.width = width;
          terrain.height = height;
          const data = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength);
          ctx.putImageData(new ImageData(data, width, height), 0, 0);
        }
        const phase = q.getFloat32(48, true);
        const x = q.getFloat32(64, true), y = q.getFloat32(68, true);
        const zoom = Math.max(1.024 + .012 * Math.sin(phase * Math.PI * 2), 1.001 + .078 * Math.max(Math.abs(x), Math.abs(y)));
        terrain.style.transform = `translate(${-3.9*x}%,${-3.6*y}%) scale(${zoom})`;
      }
      return paint(frame, w, h, scale, targets);
    }
    return [kind, drawFallback, () => { terrain.remove(); dispose(); }];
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

    let phase = 0, departure = 0, yaw = 0, pitch = 0, travel = 0, scroll = 0, rise = 0, beam = 0;
    if (need >= STRIDE) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, STRIDE);
      if (view.getUint32(32, true) === 9) {
        phase = view.getFloat32(48, true);
        departure = view.getFloat32(52, true);
        yaw = view.getFloat32(64, true);
        pitch = view.getFloat32(68, true);
        travel = view.getFloat32(72, true);
        beam = view.getUint32(40, true);
        rise = view.getFloat32(44, true);
        // Contact returns to the reef: the dive runs backwards.
        scroll = rise > 0 ? 1.25 * (1 - rise) : travel;
      }
    }
    gl.viewport(0, 0, cw, ch);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    const scene = u => {
      gl.useProgram(u.program);
      gl.uniform2f(u.Size, width, height);
      gl.uniform4f(u.Scene, phase, departure, yaw, pitch);
      gl.uniform1f(u.Scroll, scroll);
      gl.uniform1f(u.Rise, rise);
    };
    if (frame.mode === 2) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    } else {
      scene(basin);
      if (frame.water?.byteLength === 4096) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 128, 32, gl.RED, gl.UNSIGNED_BYTE, frame.water);
      }
      // Limit the more expensive refraction and terrain pass independently
      // from text, particles, the ray and the coral's detailed silhouette.
      const moving = Math.abs(travel - Math.round(travel)) > .015;
      const maxPixels = moving ? 190000 : scroll < 1.18 ? 560000 : 420000;
      const ratio = departure > 0 && !frame.mode
        ? Math.min(1, Math.sqrt(maxPixels / (cw * ch))) : 1;
      const w = Math.max(1, Math.round(cw * ratio)), h = Math.max(1, Math.round(ch * ratio));
      if (ratio < 1) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fieldTarget);
        if (w > fieldW || h > fieldH) {
          fieldW = Math.max(w, fieldW);
          fieldH = Math.max(h, fieldH);
          gl.bindRenderbuffer(gl.RENDERBUFFER, fieldBuffer);
          gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, fieldW, fieldH);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, fieldBuffer);
        }
        gl.viewport(0, 0, w, h);
      }
      gl.uniform2f(basin.Buffer, w, h);
      gl.uniform1f(basin.Mode, frame.mode);
      gl.uniform1f(basin.Travel, travel);
      gl.uniform3f(basin.Beam, (beam >> 16 & 255) / 255, (beam >> 8 & 255) / 255, (beam & 255) / 255);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (ratio < 1) {
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, cw, ch, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.viewport(0, 0, cw, ch);
      }
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    if (frame.colony && departure > .24 && scroll < 1.1) {
      gl.bindVertexArray(coralVAO);
      gl.enable(gl.DEPTH_TEST);
      if (mesh !== frame.colony) {
        gl.bindBuffer(gl.ARRAY_BUFFER, branches);
        gl.bufferData(gl.ARRAY_BUFFER, frame.colony, gl.STATIC_DRAW);
        mesh = frame.colony;
        gl.bindFramebuffer(gl.FRAMEBUFFER, lightTarget);
        gl.viewport(0, 0, 1024, 512);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(sun.program);
        gl.uniform1f(sun.Shadow, 1);
        gl.drawElementsInstanced(gl.TRIANGLES, 144, gl.UNSIGNED_BYTE, 0, mesh.byteLength / 64);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, cw, ch);
      }
      scene(coral);
      gl.uniform3f(coral.Hand, frame.handX, frame.handY, frame.strength);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.drawElementsInstanced(gl.TRIANGLES, 144, gl.UNSIGNED_BYTE, 0, mesh.byteLength / 64);
      gl.disable(gl.DEPTH_TEST);
    }

    gl.bindVertexArray(quadVAO);
    scene(ink);
    gl.uniform1f(ink.Scale, scale);
    gl.uniform1f(ink.Depth, travel * .24);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);

    labels(targets.baseInk, frame.runs, width, height, scale, 'all', true);
    return false;
  };

  return ['WebGL2', draw, destroy];
}

const LO = 0x10en, HI = 0x112n, REVIEW = 0x124n;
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
    if (c.id < 270n || c.id > 274n || c.flags & 8) continue;
    const el = surface.querySelector(`[data-id="${c.id.toString(16).padStart(16,'0')}"]`);
    if (!el) continue;
    el.style.setProperty('--still', still ? '1' : '0');
    el.style.setProperty('--travel', String(Number(c.id) - 267 - scroll));
    el.style.setProperty('--yaw', String(q.getFloat32(64,true)));
    el.style.setProperty('--pitch', String(q.getFloat32(68,true)));
  }
}
