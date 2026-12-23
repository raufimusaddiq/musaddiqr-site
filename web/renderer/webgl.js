// Blood owns the camera, water field, coral skeleton and instanced UI.
import { renderer as fallback, labels, load } from './render.js';

const STRIDE = 80;
// Pixels for the water behind the page, largest first. It is soft, so a
// phone spends its time on the text, coral and models in front instead.
const FIELD = matchMedia('(pointer: coarse)').matches ? [340000, 230000, 150000] : [720000, 420000, 240000];
// Samples of the models traced in one frame, and the size of their atlas.
const TRACE = [300000, 160000, 80000];
const ATLAS = 2048;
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

// Canvas text doesn't wait for a web font. Give the two small files a moment
// so the first lines are already set in Space Grotesk.
const fonts = Promise.race([
  Promise.all([400, 700].map(weight => document.fonts.load(`${weight} 16px "Space Grotesk"`))).catch(() => {}),
  new Promise(done => setTimeout(done, 1200)),
]);

export async function renderer(back, fail, overlay) {
  await fonts;
  let canvas = null;
  let gl = null;
  const programs = [];
  let basin, coral, ink, lens, water, branches, indices, mesh, coralVAO, quadVAO;
  const ridges = [];
  let sun, lightMap, lightTarget;
  let fieldTarget, field, fieldW = 0, fieldH = 0;
  let vbo = null;
  let models, atlas, atlasTarget, still = 0, resting = 0;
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
      if (field) gl.deleteTexture(field);
      for (const t of ridges) gl.deleteTexture(t);
      if (atlasTarget) gl.deleteFramebuffer(atlasTarget);
      if (atlas) gl.deleteTexture(atlas);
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
      antialias: true,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 unavailable');

    const [vsrc, fsrc, basinSrc, coralVS, coralFS, solidSrc, ridgeSrc] = await Promise.all(
      ['reef.vert', 'reef.frag', 'basin.frag', 'coral.vert', 'coral.frag', 'solid.frag', 'ridges.frag'].map(
        name => load(new URL(name, import.meta.url)).then(res => res.text())
      )
    );
    // Start with `begin` and let the driver compile in the background; the
    // first use of the result waits for it.
    const begin = (vertex, fragment) => {
      const p = gl.createProgram();
      if (!p) throw Error('Cannot allocate shader program');
      programs.push(p);
      for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type);
        if (!shader) throw Error('Cannot allocate shader');
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        gl.attachShader(p, shader);
      }
      gl.linkProgram(p);
      return p;
    };
    const finish = p => {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const log = gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)).filter(Boolean).join('\n');
        throw Error(log || gl.getProgramInfoLog(p) || 'Shader link failed');
      }
      for (const shader of gl.getAttachedShaders(p)) gl.deleteShader(shader);
      const u = { program: p };
      for (const key of ['Size','Buffer','Scene','Scale','Depth','Scroll','Hand','Shadow','Mode','Water','Sun','Travel','Rise','Beam','Grain','Field','Samples','Atlas','Model','Origin','Rect','Info','Ink','Relief','Rock']) {
        u[key] = gl.getUniformLocation(p, 'u' + key);
      }
      return u;
    };
    const link = (vertex, fragment) => finish(begin(vertex, fragment));
    basin = link(`#version 300 es
      void main() {
        vec2 xy = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        gl_Position = vec4(xy * 2. - 1., 0., 1.);
      }`, basinSrc);
    coral = link(coralVS, coralFS);
    // Bake the ridges, then keep both pictures bound for the water pass.
    const bake = link(`#version 300 es
      void main() {
        vec2 xy = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        gl_Position = vec4(xy * 2. - 1., 0., 1.);
      }`, ridgeSrc);
    const bakeTarget = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, bakeTarget);
    for (let i = 0; i < 2; i++) {
      const t = gl.createTexture();
      if (!t) throw Error('Cannot allocate ridges');
      ridges.push(t);
      gl.activeTexture(gl.TEXTURE4 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 4096, 256);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
    }
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('Incomplete ridge framebuffer');
    gl.viewport(0, 0, 4096, 256);
    gl.useProgram(bake.program);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(bakeTarget);
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(basin.program);
    gl.uniform1i(basin.Relief, 4);
    gl.uniform1i(basin.Rock, 5);
    ink = link(vsrc, fsrc);
    // This is by far the longest shader. Compile it in a quiet moment, never
    // under a moving finger, and don't wait for it: the models appear once
    // the driver is done.
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    let pending = null, ready;
    models = quiet => {
      if (ready !== undefined) return ready;
      if (!pending) {
        if (quiet) pending = begin(`#version 300 es
          void main() {
            vec2 xy = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
            gl_Position = vec4(xy * 2. - 1., 0., 1.);
          }`, solidSrc);
        return null;
      }
      if (parallel && !gl.getProgramParameter(pending, parallel.COMPLETION_STATUS_KHR)) return null;
      try { ready = finish(pending); } catch (error) { ready = null; console.warn('Models unavailable:', error.message); }
      return ready;
    };    atlas = gl.createTexture();
    atlasTarget = gl.createFramebuffer();
    if (!atlas || !atlasTarget) throw Error('Cannot allocate model atlas');
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, atlas);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, ATLAS, ATLAS);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, atlasTarget);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, atlas, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('Incomplete model atlas');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(ink.program);
    gl.uniform1i(ink.Atlas, 3);
    // The water is soft, so it can be drawn smaller than the screen. A
    // Catmull-Rom filter puts it back without the blocks of a plain stretch,
    // and the film grain is added here, one grain to a device pixel.
    lens = link(`#version 300 es
      void main() {
        vec2 xy = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        gl_Position = vec4(xy * 2. - 1., 0., 1.);
      }`, `#version 300 es
      precision highp float;
      uniform sampler2D uField;
      uniform vec2 uBuffer;
      uniform vec2 uSize;
      uniform float uScale;
      out vec4 frag;
      void main() {
        vec2 at = gl_FragCoord.xy / (uSize * uScale) * uBuffer;
        vec2 c = floor(at - .5) + .5, f = at - c;
        vec2 w0 = f * (-.5 + f * (1. - .5 * f));
        vec2 w1 = 1. + f * f * (-2.5 + 1.5 * f);
        vec2 w2 = f * (.5 + f * (2. - 1.5 * f));
        vec2 w3 = f * f * (-.5 + .5 * f);
        vec2 w = w1 + w2, a = (c - 1.) / uBuffer, m = (c + w2 / w) / uBuffer, b = (c + 2.) / uBuffer;
        vec3 sum = texture(uField, m).rgb * w.x * w.y;
        sum += texture(uField, vec2(m.x, a.y)).rgb * w.x * w0.y;
        sum += texture(uField, vec2(m.x, b.y)).rgb * w.x * w3.y;
        sum += texture(uField, vec2(a.x, m.y)).rgb * w0.x * w.y;
        sum += texture(uField, vec2(b.x, m.y)).rgb * w3.x * w.y;
        vec3 col = clamp(sum / (w.x * w.y + w.x * (w0.y + w3.y) + w.y * (w0.x + w3.x)), 0., 1.);
        float grain = fract(52.982 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) - .5;
        frag = vec4(clamp(col + grain * (.010 + .018 * min(1., length(col))), 0., 1.), 1.);
      }`);
    gl.useProgram(lens.program);
    gl.uniform1i(lens.Field, 2);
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
    field = gl.createTexture();
    fieldTarget = gl.createFramebuffer();
    if (!field || !fieldTarget) throw Error('Cannot allocate ocean framebuffer');
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, field);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    fieldW = fieldH = 1;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fieldTarget);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, field, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('Incomplete ocean framebuffer');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);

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

  // Lower the water's resolution once, for good, on a GPU that keeps missing
  // frames. If a smaller picture is no faster (a 30 Hz power-saving screen,
  // a busy main thread), go back up and leave it there.
  let level = 0, last = 0, gap = 0, seen = 0, before = 0, settled = false;
  const pace = now => {
    const dt = now - last;
    last = now;
    if (settled || dt <= 0 || dt > 250) return;
    gap = seen ? gap + (dt - gap) * .06 : dt;
    if (++seen < 45) return;
    if (before && gap > before * .88) { level--; settled = true; return; }
    before = 0;
    if (gap < 21) return;
    if (level === FIELD.length - 1) { settled = true; return; }
    before = gap;
    level++;
    seen = 0;
  };

  // Models about agents. Tracing one costs far more than drawing it, so each
  // keeps its last picture in an atlas. A frame traces a fixed number of
  // pixels: new models first, then changed ones, then the liveliest.
  const slots = new Map();
  let turn = 0, shelfX = 0, shelfY = 0, shelfH = 0;
  const place = (w, h) => {
    if (shelfX + w > ATLAS) { shelfX = 0; shelfY += shelfH; shelfH = 0; }
    if (shelfY + h > ATLAS) return null;
    const slot = { x: shelfX, y: shelfY, w, h, at: -1, sign: '' };
    shelfX += w + 2;
    shelfH = Math.max(shelfH, h + 2);
    return slot;
  };
  const sculpt = (view, count, width, height, glScale, eye, travel) => {
    const found = [];
    for (let i = 0; i < count; i++) {
      const at = i * STRIDE;
      if (view.getUint32(at + 32, true) === 24) found.push(at);
    }
    if (!found.length) return;
    const tracer = models(true);
    turn++;
    let jobs;
    for (let attempt = 0; attempt < 2; attempt++) {
      jobs = [];
      for (const at of found) {
        const f = o => view.getFloat32(at + o, true), u = o => view.getUint32(at + o, true);
        const model = u(72), id = u(76), w = f(8), h = f(12), on = f(52);
        const scale = Math.min(glScale, (model === 20 ? 1400 : 480) / w);
        const pw = Math.max(1, Math.round(w * scale)), ph = Math.max(1, Math.round(h * scale));
        let slot = slots.get(id);
        if (!slot || slot.w !== pw || slot.h !== ph) {
          slot = place(pw, ph);
          if (!slot) break;
          slots.set(id, slot);
        }
        const sign = `${model},${u(56)},${u(60)},${on}`;
        const rate = model === 6 ? 1 + on * 7 : model === 20 ? .05 : model === 11 || model === 2 ? 2 : .7;
        const need = slot.at < 0 ? 1e9 : sign !== slot.sign ? 1e6 : (turn - slot.at) * rate;
        jobs.push({ at, slot, scale, model, on, sign, need });
      }
      if (jobs.length === found.length) break;
      // The atlas is full of old sizes. Start it again.
      slots.clear();
      shelfX = shelfY = shelfH = 0;
    }
    const samples = level ? 2 : 4;
    if (tracer) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, atlasTarget);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(tracer.program);
      gl.uniform2f(tracer.Size, width, height);
      gl.uniform4f(tracer.Scene, eye[0], eye[1], eye[2], eye[3]);
      gl.uniform1f(tracer.Depth, travel * .24);
      gl.uniform1i(tracer.Samples, samples);
      let left = TRACE[level];
      for (const job of [...jobs].sort((a, b) => b.need - a.need)) {
        const { at, slot } = job, f = o => view.getFloat32(at + o, true);
        const cost = slot.w * slot.h * samples;
        // Objects coming into view may take three frames' worth at once.
        const spare = job.need === 1e9 ? left + 2 * TRACE[level] : left;
        if (job.need < 2 || left < TRACE[level] && cost > spare) break;
        left -= cost;
        gl.viewport(slot.x, slot.y, slot.w, slot.h);
        gl.uniform1i(tracer.Model, job.model);
        gl.uniform2f(tracer.Origin, slot.x, slot.y);
        gl.uniform1f(tracer.Scale, job.scale);
        gl.uniform4f(tracer.Rect, f(0), f(4), f(8), f(12));
        gl.uniform4f(tracer.Info, f(48), f(52), f(64), f(68));
        gl.uniform2ui(tracer.Ink, view.getUint32(at + 56, true), view.getUint32(at + 60, true));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        slot.at = turn;
        slot.sign = job.sign;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    // Point each record at its picture, half a pixel in so that no neighbor
    // bleeds into it. One without a picture yet is skipped.
    for (const { at, slot } of jobs) {
      if (slot.at < 0) { view.setUint32(at + 32, 9, true); continue; }
      view.setFloat32(at + 48, (slot.x + .5) / ATLAS, true);
      view.setFloat32(at + 52, (slot.y + .5) / ATLAS, true);
      view.setFloat32(at + 64, (slot.w - 1) / ATLAS, true);
      view.setFloat32(at + 68, (slot.h - 1) / ATLAS, true);
    }
  };
  let written = '', inkCanvas = null;
  // Text only needs drawing again when a line moved or changed.
  const write = (ink, runs, width, height, scale) => {
    let key = `${width},${height},${scale},${document.fonts?.status}`;
    for (const r of runs) key += `|${r.x},${r.y},${r.w},${r.size},${r.face},${r.align},${r.ink},${r.bounds},${r.radii},${r.text}`;
    if (key === written && ink.canvas === inkCanvas) return;
    written = key;
    inkCanvas = ink.canvas;
    labels(ink, runs, width, height, scale, 'all', true);
  };

  const draw = (frame, width, height, scale, targets) => {
    if (lost || dead || !gl || gl.isContextLost()) return false;

    const count = frame && frame.count ? frame.count : 0;
    const bytes = frame && frame.quads ? frame.quads : null;
    const need = count * STRIDE;

    pace(performance.now());

    // Text has its own canvas at the full density of the screen. Multisampled
    // shapes are sharp at two pixels to a point, and very large windows stay
    // within six million pixels.
    const glScale = Math.min(scale, Math.max(1, Math.min(2, Math.sqrt(6000000 / (width * height)))));
    const cw = Math.max(1, Math.round(width * glScale));
    const ch = Math.max(1, Math.round(height * glScale));
    // Everything is painted into two canvases. Give back the memory of the
    // host's other two.
    for (const spare of [overlay, targets.overlayInk?.canvas]) {
      if (spare && spare.width > 1) spare.width = spare.height = 1;
    }
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    let phase = 0, departure = 0, yaw = 0, pitch = 0, travel = 0, scroll = 0, rise = 0, beam = 0;
    if (need && (!bytes || bytes.byteLength < need)) return false;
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
    if (need) sculpt(new DataView(bytes.buffer, bytes.byteOffset, need), count, width, height, glScale, [phase, departure, yaw, pitch], travel);
    still = travel === resting && !(departure > 0 && departure < 1) ? still + 1 : 0;
    resting = travel;
    if (still > 24) models(true);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    if (need > capacity) {
      let size = capacity ? capacity * 2 : STRIDE * 64;
      while (size < need) size *= 2;
      gl.bufferData(gl.ARRAY_BUFFER, size, gl.DYNAMIC_DRAW);
      capacity = size;
    }
    if (need) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, bytes, 0, need);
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
      // The refraction and terrain pass has its own pixel budget. It never
      // changes with scrolling, so the picture stays put under a finger.
      const budget = departure > 0 && !frame.mode ? FIELD[level] : 1600000;
      const ratio = Math.min(1, Math.sqrt(budget / (cw * ch)));
      const w = Math.max(1, Math.round(cw * ratio)), h = Math.max(1, Math.round(ch * ratio));
      if (ratio < 1) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, field);
        if (w !== fieldW || h !== fieldH) {
          fieldW = w;
          fieldH = h;
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fieldTarget);
        gl.viewport(0, 0, w, h);
      }
      gl.uniform2f(basin.Buffer, w, h);
      gl.uniform1f(basin.Scale, glScale);
      gl.uniform1f(basin.Grain, ratio < 1 ? 0 : 1);
      gl.uniform1f(basin.Mode, frame.mode);
      gl.uniform1f(basin.Travel, travel);
      gl.uniform3f(basin.Beam, (beam >> 16 & 255) / 255, (beam >> 8 & 255) / 255, (beam & 255) / 255);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (ratio < 1) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, cw, ch);
        gl.useProgram(lens.program);
        gl.uniform2f(lens.Buffer, w, h);
        gl.uniform2f(lens.Size, cw, ch);
        gl.uniform1f(lens.Scale, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }    gl.enable(gl.BLEND);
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
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    scene(ink);
    gl.uniform1f(ink.Scale, glScale);
    gl.uniform1f(ink.Depth, travel * .24);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);

    write(targets.baseInk, frame.runs, width, height, scale);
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
