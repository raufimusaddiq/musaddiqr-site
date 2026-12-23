// Draws what Blood decides: the camera, water field, coral skeleton, shapes,
// models, text, pace and quality all come from there.
import { renderer as fallback, labels, load } from './render.js';
import { typesetter } from './text.js';

const STRIDE = 80;
const TOUCH = matchMedia('(pointer: coarse)').matches;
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

const probe = new URLSearchParams(location.search).has('fps') ? document.createElement('pre') : null;
const costs = { app: 0, draw: 0, from: 0, n: 0, worst: 0, since: 0, painted: 0, gpu: '' };
// Called with every display frame. True means: leave this one out.
export function beat(ui, now) {
  let pace = 0;
  // A stopped program is reported by the step that follows.
  try { pace = ui.beat(now); } catch {}
  if (pace & 1) return true;
  costs.from = performance.now();
  if (probe) report(now, pace);
  return false;
}
// Open the site with ?fps to read these on the phone itself.
function report(now, pace) {
  costs.n++;
  costs.worst = Math.max(costs.worst, now - costs.painted);
  costs.painted = now;
  if (now - costs.since < 500) return;
  if (!probe.isConnected) {
    probe.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9;margin:0;padding:8px;background:#000c;color:#fff;font:12px/1.4 monospace;pointer-events:none;white-space:pre-wrap;max-width:70vw';
    document.body.append(probe);
  }
  probe.textContent = `${Math.round(costs.n * 1000 / (now - costs.since))} fps, worst ${costs.worst.toFixed(0)} ms\n`
    + `display ${pace >> 8} Hz${pace & 8 ? ', held at half' : ''}, quality ${3 - (pace >> 1 & 3)}/3\n`
    + `app ${(costs.app / costs.n).toFixed(1)} ms, draw ${(costs.draw / costs.n).toFixed(1)} ms\n`
    + `${innerWidth}x${innerHeight} @${devicePixelRatio} ${costs.gpu}`;
  Object.assign(costs, { app: 0, draw: 0, n: 0, worst: 0, since: now });
}
// Canvas text doesn't wait for a web font. Give the two small files a moment
// so the first lines are already set in Space Grotesk.
const fonts = Promise.race([
  Promise.all([400, 700].map(weight => document.fonts.load(`${weight} 16px "Space Grotesk"`))).catch(() => {}),
  new Promise(done => setTimeout(done, 1200)),
]);

// One triangle that covers the whole target.
const FULL = `#version 300 es
  void main() {
    vec2 xy = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(xy * 2. - 1., 0., 1.);
  }`;
// The water is soft, so it can be drawn smaller than the screen. A
// Catmull-Rom filter puts it back without the blocks of a plain stretch,
// and the film grain is added here, one grain to a device pixel.
const LENS = `#version 300 es
  precision highp float;
  uniform sampler2D uField;
  uniform vec2 uBuffer;
  uniform vec2 uSize;
  out vec4 frag;
  void main() {
    vec2 at = gl_FragCoord.xy / uSize * uBuffer;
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
  }`;

// The parts of WebGL that every pass needs. `free` returns all of it.
export function build(gl) {
  const made = [];
  const make = (kind, ...args) => {
    const object = gl['create' + kind](...args);
    if (!object) throw Error(`Cannot allocate a WebGL ${kind}`);
    made.push([kind, object]);
    return object;
  };
  // Start with `begin` and let the driver compile in the background; the
  // first use of the result waits for it.
  const begin = (vertex, fragment) => {
    const program = make('Program');
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      if (!shader) throw Error('Cannot allocate a WebGL shader');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    return program;
  };
  // Uniforms are keyed by name without their `u`.
  const finish = program => {
    const shaders = gl.getAttachedShaders(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = shaders.map(s => gl.getShaderInfoLog(s)).filter(Boolean).join('\n');
      throw Error(log || gl.getProgramInfoLog(program) || 'Shader link failed');
    }
    for (const shader of shaders) gl.deleteShader(shader);
    const u = { program };
    for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i--;) {
      const { name } = gl.getActiveUniform(program, i);
      u[name.slice(1)] = gl.getUniformLocation(program, name);
    }
    return u;
  };
  const link = (vertex, fragment) => finish(begin(vertex, fragment));
  // Leaves the new texture bound to its unit.
  const texture = (unit, format, w, h, filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE) => {
    const t = make('Texture');
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (format) gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, filter);
    for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, wrap);
    return t;
  };
  // Leaves the new framebuffer bound.
  const target = (textures, depth) => {
    const buffer = make('Framebuffer');
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    gl.drawBuffers(textures.length ? textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('Incomplete framebuffer');
    return buffer;
  };
  const free = () => { for (const [kind, object] of made.splice(0)) gl['delete' + kind](object); };
  return { make, begin, finish, link, texture, target, free };
}

export async function renderer(back, fail, overlay) {
  await fonts;
  let canvas = null, gl = null, free = null, type = null;
  let basin, coral, ink, lens, sun, models;
  let mesh, branches, coralVAO, quadVAO, vbo, lightTarget, fieldTarget, atlasTarget;
  let fieldW = 1, fieldH = 1, capacity = 0;
  let lost = false, dead = false;

  const onLost = () => {
    lost = true;
    try {
      const result = fail(new Error('WebGL2 context lost'));
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch {}
  };
  const destroy = () => {
    if (dead) return;
    dead = true;
    type?.destroy();
    canvas?.removeEventListener('webglcontextlost', onLost);
    free?.();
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
    const kit = build(gl);
    const { make, begin, finish, link, texture, target } = kit;
    free = kit.free;

    const [vsrc, fsrc, basinSrc, coralVS, coralFS, solidSrc, ridgeSrc, noiseSrc] = await Promise.all(
      ['reef.vert', 'reef.frag', 'basin.frag', 'coral.vert', 'coral.frag', 'solid.frag', 'ridges.frag', 'noise.frag'].map(
        name => load(new URL(name, import.meta.url)).then(res => res.text())
      )
    );
    basin = link(FULL, basinSrc);
    coral = link(coralVS, coralFS);
    // Bake the ridges and the random corners behind the water's noise once.
    // They stay bound for the water pass.
    const bake = (source, w, h, ...textures) => {
      const program = link(FULL, source).program;
      target(textures);
      gl.viewport(0, 0, w, h);
      gl.useProgram(program);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    bake(ridgeSrc, 4096, 256, texture(4, gl.RGBA8, 4096, 256), texture(5, gl.RGBA8, 4096, 256));
    bake(noiseSrc, 256, 256, texture(6, gl.RGBA8, 256, 256, gl.NEAREST, gl.REPEAT));
    ink = link(vsrc, fsrc);
    // This is by far the longest shader. Compile it in a quiet moment, never
    // under a moving finger, and don't wait for it: the models appear once
    // the driver is done.
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    let pending = null, ready;
    models = start => {
      if (ready !== undefined) return ready;
      if (!pending) {
        if (start) pending = begin(FULL, solidSrc);
        return null;
      }
      if (parallel && !gl.getProgramParameter(pending, parallel.COMPLETION_STATUS_KHR)) return null;
      try { ready = finish(pending); } catch (error) { ready = null; console.warn('Models unavailable:', error.message); }
      return ready;
    };
    atlasTarget = target([texture(3, gl.RGBA8, 2048, 2048)]);
    lens = link(FULL, LENS);
    // Render from the sun once when a colony is uploaded. The branches
    // carry their light coordinates through the gentle sway and parallax.
    // This avoids a second mesh pass on every phone frame.
    sun = link(coralVS, `#version 300 es
      precision highp float;
      void main() {}`);
    const lightMap = texture(1, gl.DEPTH_COMPONENT24, 1024, 512);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    lightTarget = target([], lightMap);
    // The water changes size with the quality, so its storage isn't fixed.
    const field = texture(2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    fieldTarget = target([field]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // R8 height samples from the solver, updated with one 4 KiB upload.
    texture(0, gl.R8, 128, 32);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 128, 32, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(4096).fill(128));
    for (const [pass, units] of [
      [basin, { Water: 0, Relief: 4, Rock: 5, Noise: 6 }],
      [coral, { Water: 0, Sun: 1, Noise: 6 }],
      [ink, { Atlas: 3 }],
      [lens, { Field: 2 }],
    ]) {
      gl.useProgram(pass.program);
      for (const name in units) gl.uniform1i(pass[name], units[name]);
    }

    // Four vec4s per branch. The vertex shader sweeps a tube around
    // each pair of endpoints, and keeps the vertex indices fixed.
    branches = make('Buffer');
    coralVAO = make('VertexArray');
    quadVAO = make('VertexArray');
    vbo = make('Buffer');
    gl.bindVertexArray(coralVAO);
    const faces = [];
    for (let ring = 0; ring < 3; ++ring) {
      for (let edge = 0; edge < 8; ++edge) {
        const a = ring * 8 + edge, b = ring * 8 + (edge + 1) % 8;
        faces.push(a, b, a + 8, a + 8, b, b + 8);
      }
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, make('Buffer'));
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(faces), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, branches);
    for (let i = 0; i < 4; ++i) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(quadVAO);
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
    if (probe) {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      costs.gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
    }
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

  // Trace the models that Blood picked into their places in the atlas.
  const sculpt = (tracer, plan, width, height, eye, travel) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, atlasTarget);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(tracer.program);
    gl.uniform2f(tracer.Size, width, height);
    gl.uniform4f(tracer.Scene, ...eye);
    gl.uniform1f(tracer.Depth, travel * .24);
    gl.uniform1i(tracer.Samples, plan.samples);
    for (let i = 0; i < plan.count; i++) {
      const f = plan.jobF.subarray(i * 16, i * 16 + 16), u = plan.job.subarray(i * 16, i * 16 + 16);
      gl.viewport(u[0], u[1], u[2], u[3]);
      gl.uniform2f(tracer.Origin, u[0], u[1]);
      gl.uniform4f(tracer.Rect, f[4], f[5], f[6], f[7]);
      gl.uniform4f(tracer.Info, f[8], f[9], f[10], f[11]);
      gl.uniform2ui(tracer.Ink, u[12], u[13]);
      gl.uniform1i(tracer.Model, u[14]);
      gl.uniform1f(tracer.Scale, f[15]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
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

  type = typesetter(document.getElementById('labels'));
  const draw = (frame, width, height, scale, targets) => {
    if (lost || dead || !gl || gl.isContextLost()) return false;

    const count = frame && frame.count ? frame.count : 0;
    const bytes = frame && frame.quads ? frame.quads : null;
    const need = count * STRIDE;

    const began = performance.now();
    costs.app += began - costs.from;

    // Everything is painted into two canvases. Give back the memory of the
    // host's other two.
    for (const spare of [overlay, targets.overlayInk?.canvas]) {
      if (spare && spare.width > 1) spare.width = spare.height = 1;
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
    // Blood sizes the canvases, picks the models to trace and points their
    // shapes at the finished pictures.
    const tracer = models(false);
    const plan = targets.ui.plan(frame, scale, TOUCH, !!tracer);
    const { cw, ch, w, h, density } = plan;
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    if (plan.count) sculpt(tracer, plan, width, height, [phase, departure, yaw, pitch], travel);
    if (plan.prepare) models(true);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    if (need > capacity) {
      let size = capacity ? capacity * 2 : STRIDE * 64;
      while (size < need) size *= 2;
      gl.bufferData(gl.ARRAY_BUFFER, size, gl.DYNAMIC_DRAW);
      capacity = size;
    }
    if (need) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, frame.quads, 0, need);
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
      // The refraction and terrain pass has its own number of pixels.
      const small = w < cw || h < ch;
      if (small) {
        gl.activeTexture(gl.TEXTURE2);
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
      gl.uniform1f(basin.Scale, density);
      gl.uniform1f(basin.Grain, small ? 0 : 1);
      gl.uniform1f(basin.Mode, frame.mode);
      gl.uniform1f(basin.Travel, travel);
      gl.uniform3f(basin.Beam, (beam >> 16 & 255) / 255, (beam >> 8 & 255) / 255, (beam & 255) / 255);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (small) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, cw, ch);
        gl.useProgram(lens.program);
        gl.uniform2f(lens.Buffer, w, h);
        gl.uniform2f(lens.Size, cw, ch);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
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
      // Solid coral needs no blending, and without it a phone's GPU can skip
      // the branches that end up hidden.
      if (departure >= .82 && scroll <= .35) gl.disable(gl.BLEND);
      gl.drawElementsInstanced(gl.TRIANGLES, 144, gl.UNSIGNED_BYTE, 0, mesh.byteLength / 64);
      gl.enable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
    }

    gl.bindVertexArray(quadVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    scene(ink);
    gl.uniform1f(ink.Scale, density);
    gl.uniform1f(ink.Depth, travel * .24);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);

    const page = targets.baseInk.canvas;
    if (type && !type.lost) {
      if (page.width > 1) page.width = page.height = 1;
      type.draw(targets.ui, frame, width, height, scale, plan.moving);
    } else {
      const w = Math.round(width * scale), h = Math.round(height * scale);
      if (page.width !== w || page.height !== h) { page.width = w; page.height = h; written = ''; }
      write(targets.baseInk, frame.runs, width, height, scale);
    }
    costs.draw += performance.now() - began;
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
    const pose = `${still},${scroll},${q.getFloat32(64,true)},${q.getFloat32(68,true)}`;
    if (el.pose === pose) continue;
    el.pose = pose;
    el.style.setProperty('--still', still ? '1' : '0');
    el.style.setProperty('--travel', String(Number(c.id) - 267 - scroll));
    el.style.setProperty('--yaw', String(q.getFloat32(64,true)));
    el.style.setProperty('--pitch', String(q.getFloat32(68,true)));
  }
}
