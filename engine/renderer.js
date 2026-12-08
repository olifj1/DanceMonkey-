// Plain WebGL renderer: soft toon shading, a fill (ambient) light and up to
// two spotlights with shadows.
//
// Each frame:
//   renderer.setLighting(lighting)          (only when it changes)
//   renderer.renderShadows(casters)         casters: [{ gpu, model, doubleSided }]
//   renderer.begin(camera)                  camera: { viewProj, eye }
//   renderer.draw(gpu, model, colour, opts)
//
// Shadows are shadow maps: each spotlight renders the scene's depth from its
// own position into a texture (packed into RGBA, which every phone supports),
// and the main pass compares against it, softened with a few samples.
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, m4 } = DM.Math;

  const MAX_LIGHTS = 2;
  const SHADOW_SIZE = 1024;

  const VS = `
attribute vec3 aPos;
attribute vec3 aNor;
uniform mat4 uModel;
uniform mat4 uViewProj;
uniform mat3 uNormal;
varying vec3 vNor;
varying vec3 vWorld;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vWorld = w.xyz;
  vNor = uNormal * aNor;
  gl_Position = uViewProj * w;
}`;

  const FS = `
precision highp float;
uniform vec3 uColour;
uniform vec3 uEye;
uniform float uAlpha;
uniform float uUnlit;
uniform float uHighlight;
uniform float uReceive;
uniform vec3 uAmbient;
uniform vec3 uLPos[2];
uniform vec3 uLDir[2];
uniform vec3 uLCol[2];
uniform vec2 uLCone[2];
uniform float uLShadow[2];
uniform mat4 uLVP0;
uniform mat4 uLVP1;
uniform sampler2D uShadow0;
uniform sampler2D uShadow1;
uniform float uTexel;
varying vec3 vNor;
varying vec3 vWorld;

float unpackDepth(vec4 c) {
  return dot(c, vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 1.0 / 16581375.0));
}

float lit(sampler2D map, vec2 uv, float d) {
  return step(d, unpackDepth(texture2D(map, uv)));
}

float shadowAt(sampler2D map, mat4 vp, vec3 wpos, float bias) {
  vec4 p = vp * vec4(wpos, 1.0);
  if (p.w <= 0.0) return 1.0;
  vec3 c = p.xyz / p.w;
  vec2 uv = c.xy * 0.5 + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || c.z > 1.0) return 1.0;
  float d = c.z * 0.5 + 0.5 - bias;
  float o = uTexel * 1.5;
  float s = lit(map, uv, d);
  s += lit(map, uv + vec2(o, 0.0), d);
  s += lit(map, uv - vec2(o, 0.0), d);
  s += lit(map, uv + vec2(0.0, o), d);
  s += lit(map, uv - vec2(0.0, o), d);
  return s / 5.0;
}

// Soft two-step toon response, faded by the spotlight's beam.
vec3 spot(vec3 n, vec3 lpos, vec3 ldir, vec3 lcol, vec2 cone, out float ndl) {
  vec3 L = normalize(lpos - vWorld);
  ndl = dot(n, L);
  float diff = smoothstep(-0.05, 0.3, ndl) * 0.8 + smoothstep(0.2, 0.7, ndl) * 0.2;
  float beam = smoothstep(cone.x, cone.y, dot(-L, ldir));
  return lcol * diff * beam;
}

// Bright light rolls off smoothly instead of clipping to white.
vec3 compress(vec3 l) {
  vec3 over = max(l - 0.8, 0.0);
  return min(l, vec3(0.8)) + 0.25 * (1.0 - exp(-over / 0.25));
}

void main() {
  vec3 n = normalize(vNor);
  if (!gl_FrontFacing) n = -n;
  vec3 light = uAmbient;
  vec3 sp = vWorld + n * 0.012;
  float ndl;

  vec3 c0 = spot(n, uLPos[0], uLDir[0], uLCol[0], uLCone[0], ndl);
  if (uLShadow[0] > 0.5 && uReceive > 0.5 && dot(c0, c0) > 0.0) {
    c0 *= shadowAt(uShadow0, uLVP0, sp, 0.0006 + 0.0025 * (1.0 - clamp(ndl, 0.0, 1.0)));
  }
  vec3 c1 = spot(n, uLPos[1], uLDir[1], uLCol[1], uLCone[1], ndl);
  if (uLShadow[1] > 0.5 && uReceive > 0.5 && dot(c1, c1) > 0.0) {
    c1 *= shadowAt(uShadow1, uLVP1, sp, 0.0006 + 0.0025 * (1.0 - clamp(ndl, 0.0, 1.0)));
  }
  light = compress(light + c0 + c1);

  float rim = pow(1.0 - max(dot(n, normalize(uEye - vWorld)), 0.0), 3.0) * 0.12;
  vec3 col = uColour * light + rim * light;
  col = mix(col, uColour, uUnlit);
  col = mix(col, vec3(1.0, 0.86, 0.3), uHighlight);
  gl_FragColor = vec4(col * uAlpha, uAlpha);
}`;

  const DEPTH_VS = `
attribute vec3 aPos;
uniform mat4 uModel;
uniform mat4 uLightVP;
void main() {
  gl_Position = uLightVP * uModel * vec4(aPos, 1.0);
}`;

  const DEPTH_FS = `
precision highp float;
void main() {
  vec4 enc = fract(vec4(1.0, 255.0, 65025.0, 16581375.0) * gl_FragCoord.z);
  enc -= enc.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
  gl_FragColor = enc;
}`;

  function Renderer(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true });
    if (!gl) throw new Error('WebGL is not available on this device.');
    this.gl = gl;
    this.canvas = canvas;

    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const program = (vs, fs, attribs) => {
      const p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
      attribs.forEach((name, i) => gl.bindAttribLocation(p, i, name));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      return p;
    };
    const uniforms = (p, names) => {
      const u = {};
      for (const n of names) u[n] = gl.getUniformLocation(p, n);
      return u;
    };

    this.main = program(VS, FS, ['aPos', 'aNor']);
    this.u = uniforms(this.main, [
      'uModel', 'uViewProj', 'uNormal', 'uColour', 'uEye', 'uAlpha', 'uUnlit', 'uHighlight', 'uReceive',
      'uAmbient', 'uLPos', 'uLDir', 'uLCol', 'uLCone', 'uLShadow', 'uLVP0', 'uLVP1', 'uShadow0', 'uShadow1', 'uTexel',
    ]);
    this.depth = program(DEPTH_VS, DEPTH_FS, ['aPos']);
    this.ud = uniforms(this.depth, ['uModel', 'uLightVP']);

    // One shadow map per light.
    this.shadowMaps = [];
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SHADOW_SIZE, SHADOW_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const depthBuf = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthBuf);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, SHADOW_SIZE, SHADOW_SIZE);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthBuf);
      // Start fully lit (far depth everywhere).
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      this.shadowMaps.push({ tex, fbo });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.BLEND);
    this.width = 0;
    this.height = 0;
    this.setLighting(null);
  }

  Renderer.MAX_LIGHTS = MAX_LIGHTS;

  Renderer.prototype.resize = function () {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    if (w !== this.width || h !== this.height) {
      this.canvas.width = this.width = w;
      this.canvas.height = this.height = h;
    }
    return this.width / this.height;
  };

  Renderer.prototype.upload = function (mesh) {
    const gl = this.gl;
    const pos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pos);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.positions), gl.STATIC_DRAW);
    const nor = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nor);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.normals), gl.STATIC_DRAW);
    const idx = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.indices), gl.STATIC_DRAW);
    return { pos, nor, idx, count: mesh.indices.length };
  };

  Renderer.prototype.release = function (gpu) {
    if (!gpu) return;
    const gl = this.gl;
    gl.deleteBuffer(gpu.pos);
    gl.deleteBuffer(gpu.nor);
    gl.deleteBuffer(gpu.idx);
  };

  // lighting: see game/lighting-data.js. null = a plain soft light.
  Renderer.prototype.setLighting = function (lighting) {
    const hex = Renderer.hex;
    const amb = lighting ? hex(lighting.ambientColour).map((c) => c * lighting.ambient) : [0.6, 0.6, 0.6];
    const lights = [];
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const l = lighting && lighting.lights[i];
      if (!l || !l.on) {
        lights.push({ on: false, pos: [0, 10, 0], dir: [0, -1, 0], col: [0, 0, 0], cone: [0.99, 1], shadows: false, vp: m4.ident() });
        continue;
      }
      const dir = v3.norm(v3.sub(l.aim, l.pos));
      const outer = (Math.max(2, Math.min(80, l.beam)) * Math.PI) / 180;
      const inner = Math.min(outer * (1 - Math.max(0, Math.min(1, l.softness))), outer - 0.002);
      const up = Math.abs(dir[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0];
      const fov = Math.min(2.8, outer * 2 * 1.1 + 0.05);
      const vp = m4.mul(m4.perspective(fov, 1, 0.3, 16), m4.lookAt(l.pos, l.aim, up));
      lights.push({
        on: true,
        pos: l.pos.slice(),
        dir,
        col: hex(l.colour).map((c) => c * l.brightness * 0.85),
        cone: [Math.cos(outer), Math.cos(inner)],
        shadows: !!l.shadows,
        vp,
      });
    }
    this.lighting = { amb, lights };
  };

  // Draw the depth of every shadow caster from each shadowing light.
  Renderer.prototype.renderShadows = function (casters) {
    const gl = this.gl;
    // Never have a shadow map bound for reading while drawing into it.
    for (const unit of [gl.TEXTURE0, gl.TEXTURE1]) {
      gl.activeTexture(unit);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    gl.useProgram(this.depth);
    gl.disableVertexAttribArray(1);
    gl.enableVertexAttribArray(0);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.clearColor(1, 1, 1, 1);
    this.lighting.lights.forEach((l, i) => {
      if (!l.on || !l.shadows) return;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowMaps[i].fbo);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(this.ud.uLightVP, false, l.vp);
      for (const c of casters) {
        // Drawing back faces into the map keeps surfaces from shadowing themselves.
        if (c.doubleSided) gl.disable(gl.CULL_FACE);
        else {
          gl.enable(gl.CULL_FACE);
          gl.cullFace(gl.FRONT);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, c.gpu.pos);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, c.gpu.idx);
        gl.uniformMatrix4fv(this.ud.uModel, false, c.model);
        gl.drawElements(gl.TRIANGLES, c.gpu.count, gl.UNSIGNED_SHORT, 0);
      }
    });
    gl.cullFace(gl.BACK);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.BLEND);
  };

  Renderer.prototype.begin = function (camera) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.main);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const u = this.u;
    gl.uniformMatrix4fv(u.uViewProj, false, camera.viewProj);
    gl.uniform3fv(u.uEye, camera.eye);
    const L = this.lighting;
    gl.uniform3fv(u.uAmbient, L.amb);
    gl.uniform3fv(u.uLPos, L.lights.flatMap((l) => l.pos));
    gl.uniform3fv(u.uLDir, L.lights.flatMap((l) => l.dir));
    gl.uniform3fv(u.uLCol, L.lights.flatMap((l) => l.col));
    gl.uniform2fv(u.uLCone, L.lights.flatMap((l) => l.cone));
    gl.uniform1fv(u.uLShadow, L.lights.map((l) => (l.on && l.shadows ? 1 : 0)));
    gl.uniformMatrix4fv(u.uLVP0, false, L.lights[0].vp);
    gl.uniformMatrix4fv(u.uLVP1, false, L.lights[1].vp);
    gl.uniform1f(u.uTexel, 1 / SHADOW_SIZE);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMaps[0].tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMaps[1].tex);
    gl.uniform1i(u.uShadow0, 0);
    gl.uniform1i(u.uShadow1, 1);
  };

  // opts: { alpha, unlit, highlight, doubleSided, noDepthWrite, receive (default true) }
  Renderer.prototype.draw = function (gpu, model, colour, opts = {}) {
    const gl = this.gl;
    const u = this.u;
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.pos);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.nor);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gpu.idx);
    gl.uniformMatrix4fv(u.uModel, false, model);
    gl.uniformMatrix3fv(u.uNormal, false, m4.normal3(model));
    gl.uniform3fv(u.uColour, colour);
    gl.uniform1f(u.uAlpha, opts.alpha ?? 1);
    gl.uniform1f(u.uUnlit, opts.unlit ? 1 : 0);
    gl.uniform1f(u.uHighlight, opts.highlight || 0);
    gl.uniform1f(u.uReceive, opts.receive === false ? 0 : 1);
    if (opts.doubleSided) gl.disable(gl.CULL_FACE);
    else gl.enable(gl.CULL_FACE);
    gl.depthMask(!opts.noDepthWrite);
    gl.drawElements(gl.TRIANGLES, gpu.count, gl.UNSIGNED_SHORT, 0);
    gl.depthMask(true);
  };

  // '#rrggbb' -> [r, g, b] in 0..1
  Renderer.hex = function (hex) {
    const v = parseInt(String(hex || '#ffffff').replace('#', ''), 16) || 0;
    return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
  };

  DM.Renderer = Renderer;
})();
