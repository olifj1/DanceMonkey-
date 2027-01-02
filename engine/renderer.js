// Plain WebGL renderer: soft toon shading, a fill (ambient) light and up to
// two spotlights with shadows.
//
// Each frame:
//   renderer.setLighting(lighting)          (only when it changes)
//   renderer.renderShadows(casters, focus)  casters: [{ gpu, model, doubleSided, bones }]
//                                           focus: { centre, radius } of a ball holding them all
//   renderer.begin(camera)                  camera: { viewProj, eye }
//   renderer.draw(gpu, model, colour, opts)   opts.bones for a skinned mesh, opts.texture
//
// Shadows are shadow maps: each spotlight renders how far away the casters are from
// its own position into a texture (packed into RGBA, which every phone supports),
// and the main pass compares against it, softened with a few samples. With a focus
// the map is aimed at just the dancer, so it is about 2 mm fine and an arm shadows
// the body behind it. Distances are kept in metres (over RANGE), so the slack that
// stops a surface shadowing itself is the same small distance everywhere.
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, m4 } = DM.Math;

  const MAX_LIGHTS = 2;
  const SHADOW_SIZE = 1024;
  const RANGE = 16; // metres a shadow map can measure
  const SOFT = 3; // how much wider shadow samples are spread on the dancer
  const MAX_BONES = 44; // 3 vectors each: well inside what phones allow

  // Bending with the skeleton: each point follows up to four bones.
  const SKIN = `
#ifdef SKIN
attribute vec4 aJoint;
attribute vec4 aWeight;
uniform vec4 uBones[${MAX_BONES * 3}];
vec4 bone(int row) {
  ivec4 j = ivec4(aJoint) * 3 + row;
  return uBones[j.x] * aWeight.x + uBones[j.y] * aWeight.y + uBones[j.z] * aWeight.z + uBones[j.w] * aWeight.w;
}
#endif`;

  const VS = `${SKIN}
attribute vec3 aPos;
attribute vec3 aNor;
#ifdef SKIN
attribute vec2 aUv;
varying vec2 vUv;
#endif
uniform mat4 uModel;
uniform mat4 uViewProj;
uniform mat3 uNormal;
varying vec3 vNor;
varying vec3 vWorld;
void main() {
#ifdef SKIN
  vec4 b0 = bone(0);
  vec4 b1 = bone(1);
  vec4 b2 = bone(2);
  vec4 p = vec4(aPos, 1.0);
  vec4 w = uModel * vec4(dot(b0, p), dot(b1, p), dot(b2, p), 1.0);
  vNor = uNormal * vec3(dot(b0.xyz, aNor), dot(b1.xyz, aNor), dot(b2.xyz, aNor));
  vUv = aUv;
#else
  vec4 w = uModel * vec4(aPos, 1.0);
  vNor = uNormal * aNor;
#endif
  vWorld = w.xyz;
  gl_Position = uViewProj * w;
}`;

  const FS = `
precision highp float;
uniform vec3 uColour;
#ifdef SKIN
uniform sampler2D uTexture;
varying vec2 vUv;
#endif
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
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 1.0;
  float d = (p.w - bias) / RANGE;
#ifdef SKIN
  // On the dancer, where shadows are seen close: 4 x 4 samples, weighted by where the
  // point falls between them, so edges are smooth instead of stepped.
  float cell = uTexel * SOFT; // a wider net of samples: a softer edge, about 2 cm
  vec2 at = uv / cell - 0.5;
  vec2 f = fract(at);
  vec2 base = (floor(at) - 0.5) * cell;
  vec4 wx = vec4(1.0 - f.x, 1.0, 1.0, f.x);
  vec4 wy = vec4(1.0 - f.y, 1.0, 1.0, f.y);
  float t = 0.0;
  for (int y = 0; y < 4; y++) {
    vec4 row;
    for (int x = 0; x < 4; x++) row[x] = lit(map, base + vec2(float(x), float(y)) * cell, d);
    t += dot(row, wx) * wy[y];
  }
  return t / 9.0;
#else
  float o = uTexel * 1.4;
  float s = lit(map, uv, d) * 4.0;
  s += (lit(map, uv + vec2(o, 0.0), d) + lit(map, uv - vec2(o, 0.0), d) + lit(map, uv + vec2(0.0, o), d) + lit(map, uv - vec2(0.0, o), d)) * 2.0;
  s += lit(map, uv + vec2(o, o), d) + lit(map, uv + vec2(-o, o), d) + lit(map, uv + vec2(o, -o), d) + lit(map, uv - vec2(o, o), d);
  return s / 16.0;
#endif
}

// Soft two-step toon response, faded by the spotlight's beam.
vec3 spot(vec3 n, vec3 lpos, vec3 ldir, vec3 lcol, vec2 cone, out float ndl) {
  vec3 L = normalize(lpos - vWorld);
  ndl = dot(n, L);
#ifdef SKIN
  // On the dancer, light goes gently round her, as it does on skin and cloth.
  float diff = smoothstep(-0.4, 0.85, ndl);
#else
  float diff = smoothstep(-0.05, 0.3, ndl) * 0.8 + smoothstep(0.2, 0.7, ndl) * 0.2;
#endif
  float beam = smoothstep(cone.x, cone.y, dot(-L, ldir));
  return lcol * diff * beam;
}

// Where she turns away from a light, the light has already faded: her own shadow doesn't draw a second,
// hard edge there. Shadows that fall across her stay.
float turned(float s, float ndl) {
#ifdef SKIN
  return mix(1.0, s, smoothstep(-0.1, 0.35, ndl));
#else
  return s;
#endif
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
  vec3 sp = vWorld + n * 0.006;
  vec3 paint = uColour;
#ifdef SKIN
  paint *= texture2D(uTexture, vUv).rgb;
#endif
  float ndl;

  vec3 c0 = spot(n, uLPos[0], uLDir[0], uLCol[0], uLCone[0], ndl);
  if (uLShadow[0] > 0.5 && uReceive > 0.5 && dot(c0, c0) > 0.0) {
    c0 *= turned(shadowAt(uShadow0, uLVP0, sp, 0.006 + 0.016 * (1.0 - clamp(ndl, 0.0, 1.0))), ndl);
  }
  vec3 c1 = spot(n, uLPos[1], uLDir[1], uLCol[1], uLCone[1], ndl);
  if (uLShadow[1] > 0.5 && uReceive > 0.5 && dot(c1, c1) > 0.0) {
    c1 *= turned(shadowAt(uShadow1, uLVP1, sp, 0.006 + 0.016 * (1.0 - clamp(ndl, 0.0, 1.0))), ndl);
  }
  light = compress(light + c0 + c1);
#ifdef SKIN
  // Strongly coloured light turns skin grey or green: keep some of her own colour.
  light = mix(light, vec3(dot(light, vec3(0.35, 0.4, 0.25))), 0.3);
#endif

  float rim = pow(1.0 - max(dot(n, normalize(uEye - vWorld)), 0.0), 3.0) * 0.12;
  vec3 col = paint * light + rim * light;
  col = mix(col, paint, uUnlit);
  col = mix(col, vec3(1.0, 0.86, 0.3), uHighlight);
  gl_FragColor = vec4(col * uAlpha, uAlpha);
}`;

  const DEPTH_VS = `${SKIN}
attribute vec3 aPos;
uniform mat4 uModel;
uniform mat4 uLightVP;
varying float vFar;
void main() {
  vec4 p = vec4(aPos, 1.0);
#ifdef SKIN
  p = vec4(dot(bone(0), p), dot(bone(1), p), dot(bone(2), p), 1.0);
#endif
  gl_Position = uLightVP * uModel * p;
  vFar = gl_Position.w;
}`;

  const DEPTH_FS = `
precision highp float;
varying float vFar;
void main() {
  vec4 enc = fract(vec4(1.0, 255.0, 65025.0, 16581375.0) * min(vFar / RANGE, 0.9999));
  enc -= enc.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
  gl_FragColor = enc;
}`;

  function Renderer(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true, stencil: true });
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
      attribs.forEach((name, i) => name && gl.bindAttribLocation(p, i, name));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      return p;
    };
    const uniforms = (p, names) => {
      const u = {};
      for (const n of names) u[n] = gl.getUniformLocation(p, n);
      return u;
    };

    // Two of each program: for plain shapes, and for a skinned, textured character.
    const RANGES = `#define RANGE ${RANGE.toFixed(1)}\n#define SOFT ${SOFT.toFixed(1)}\n`;
    const make = (skin) => {
      const top = (skin ? '#define SKIN\n' : '') + RANGES;
      const main = program(top + VS, top + FS, ['aPos', 'aNor', skin && 'aUv', skin && 'aJoint', skin && 'aWeight']);
      const depth = program(top + DEPTH_VS, top + DEPTH_FS, ['aPos', null, null, skin && 'aJoint', skin && 'aWeight']);
      return { main, u: uniforms(main, MAIN_UNIFORMS), depth, ud: uniforms(depth, ['uModel', 'uLightVP', 'uBones']), frame: 0 };
    };
    const MAIN_UNIFORMS = [
      'uModel', 'uViewProj', 'uNormal', 'uColour', 'uEye', 'uAlpha', 'uUnlit', 'uHighlight', 'uReceive',
      'uAmbient', 'uLPos', 'uLDir', 'uLCol', 'uLCone', 'uLShadow', 'uLVP0', 'uLVP1', 'uShadow0', 'uShadow1', 'uTexel', 'uBones', 'uTexture',
    ];
    this.plain = make(false);
    this.skin = make(true);
    this.using = null; // the program set up for drawing in this frame
    this.frame = 0;
    // White, for a character without a texture.
    this.white = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.white);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));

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
  Renderer.MAX_BONES = MAX_BONES;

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
    const gpu = { pos, nor, idx, count: mesh.indices.length };
    if (mesh.joints) {
      const extra = (data) => {
        const b = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        return b;
      };
      gpu.uv = extra(mesh.uvs || new Float32Array((mesh.positions.length / 3) * 2));
      gpu.joint = extra(new Uint8Array(mesh.joints));
      gpu.weight = extra(new Float32Array(mesh.weights));
    }
    return gpu;
  };

  // A picture for a character's skin (sides a power of two, for smooth shrinking).
  // Give a texture from before to change its picture.
  Renderer.prototype.texture = function (image, tex = null) {
    const gl = this.gl;
    if (!tex) tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
    const pow2 = (n) => (n & (n - 1)) === 0;
    if (pow2(image.width) && pow2(image.height)) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    return tex;
  };

  // Point the skin's data at the program (and switch it off again for plain shapes).
  Renderer.prototype.bindSkin = function (gpu, u, bones) {
    const gl = this.gl;
    gl.enableVertexAttribArray(3);
    gl.enableVertexAttribArray(4);
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.joint);
    gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.weight);
    gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 0, 0);
    gl.uniform4fv(u.uBones, bones);
  };
  Renderer.prototype.unbindSkin = function () {
    const gl = this.gl;
    for (const i of [2, 3, 4]) gl.disableVertexAttribArray(i);
  };

  // Give a mesh new positions and normals (the same points).
  Renderer.prototype.reshape = function (gpu, positions, normals) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.pos);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.nor);
    gl.bufferData(gl.ARRAY_BUFFER, normals, gl.STATIC_DRAW);
  };

  Renderer.prototype.release = function (gpu) {
    if (!gpu) return;
    const gl = this.gl;
    for (const extra of [gpu.uv, gpu.joint, gpu.weight]) if (extra) gl.deleteBuffer(extra);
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
        up,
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
  Renderer.prototype.renderShadows = function (casters, focus = null) {
    // Aim each map at just the casters. Anything they can shadow is behind them, so
    // it is still inside; everything outside is lit.
    for (const l of this.lighting.lights) {
      if (!l.on || !l.shadows) continue;
      l.map = l.vp;
      if (!focus) continue;
      const to = v3.sub(focus.centre, l.pos);
      const d = v3.len(to);
      if (d < focus.radius * 1.15) continue; // the light is among them
      const up = Math.abs(to[1] / d) > 0.98 ? [0, 0, 1] : [0, 1, 0];
      l.map = m4.mul(m4.perspective(2 * Math.asin(focus.radius / d), 1, Math.max(0.05, d - focus.radius), d + focus.radius), m4.lookAt(l.pos, focus.centre, up));
    }
    const gl = this.gl;
    // Never have a shadow map bound for reading while drawing into it.
    for (const unit of [gl.TEXTURE0, gl.TEXTURE1]) {
      gl.activeTexture(unit);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    this.using = null;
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
      let was = null;
      for (const c of casters) {
        const p = c.bones ? this.skin : this.plain;
        if (p !== was) {
          gl.useProgram(p.depth);
          gl.uniformMatrix4fv(p.ud.uLightVP, false, l.map);
          this.unbindSkin();
          was = p;
        }
        // The side facing the light goes in, so close things (an arm on the body) shadow too.
        if (c.doubleSided) gl.disable(gl.CULL_FACE);
        else gl.enable(gl.CULL_FACE);
        if (c.bones) this.bindSkin(c.gpu, p.ud, c.bones);
        gl.bindBuffer(gl.ARRAY_BUFFER, c.gpu.pos);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, c.gpu.idx);
        gl.uniformMatrix4fv(p.ud.uModel, false, c.model);
        gl.drawElements(gl.TRIANGLES, c.gpu.count, gl.UNSIGNED_SHORT, 0);
      }
    });
    this.unbindSkin();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.BLEND);
  };

  Renderer.prototype.begin = function (camera) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.camera = camera;
    this.frame += 1;
    this.using = null;
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMaps[0].tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMaps[1].tex);
  };

  // Switch to a program; the frame's camera and lights are set the first time.
  Renderer.prototype.use = function (p) {
    if (this.using === p) return;
    const gl = this.gl;
    gl.useProgram(p.main);
    if (this.using === this.skin) this.unbindSkin();
    this.using = p;
    if (p.frame === this.frame) return;
    p.frame = this.frame;
    const u = p.u;
    gl.uniformMatrix4fv(u.uViewProj, false, this.camera.viewProj);
    gl.uniform3fv(u.uEye, this.camera.eye);
    const L = this.lighting;
    gl.uniform3fv(u.uAmbient, L.amb);
    gl.uniform3fv(u.uLPos, L.lights.flatMap((l) => l.pos));
    gl.uniform3fv(u.uLDir, L.lights.flatMap((l) => l.dir));
    gl.uniform3fv(u.uLCol, L.lights.flatMap((l) => l.col));
    gl.uniform2fv(u.uLCone, L.lights.flatMap((l) => l.cone));
    gl.uniform1fv(u.uLShadow, L.lights.map((l) => (l.on && l.shadows ? 1 : 0)));
    gl.uniformMatrix4fv(u.uLVP0, false, L.lights[0].map || L.lights[0].vp);
    gl.uniformMatrix4fv(u.uLVP1, false, L.lights[1].map || L.lights[1].vp);
    gl.uniform1f(u.uTexel, 1 / SHADOW_SIZE);
    gl.uniform1i(u.uShadow0, 0);
    gl.uniform1i(u.uShadow1, 1);
    gl.uniform1i(u.uTexture, 2);
  };

  // opts: { alpha, unlit, highlight, doubleSided, noDepthWrite, receive (default true),
  //         bones, texture (a skinned mesh),
  //         flat: things lying in one plane, which would flicker through each other: 'over' is drawn and keeps its place, 'under' only
  //         where nothing flat is yet (so the top ones first, and no see-through thing is drawn twice on one spot) }
  Renderer.prototype.draw = function (gpu, model, colour, opts = {}) {
    const gl = this.gl;
    const p = opts.bones ? this.skin : this.plain;
    this.use(p);
    const u = p.u;
    if (opts.bones) {
      this.bindSkin(gpu, u, opts.bones);
      gl.enableVertexAttribArray(2);
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.uv);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, opts.texture || this.white);
    }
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
    gl.depthMask(!opts.noDepthWrite && !opts.flat);
    if (opts.flat) {
      gl.enable(gl.STENCIL_TEST);
      gl.stencilFunc(opts.flat === 'over' ? gl.ALWAYS : gl.NOTEQUAL, 1, 0xff);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    }
    gl.drawElements(gl.TRIANGLES, gpu.count, gl.UNSIGNED_SHORT, 0);
    if (opts.flat) gl.disable(gl.STENCIL_TEST);
    gl.depthMask(true);
  };

  // '#rrggbb' -> [r, g, b] in 0..1
  Renderer.hex = function (hex) {
    const v = parseInt(String(hex || '#ffffff').replace('#', ''), 16) || 0;
    return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
  };

  DM.Renderer = Renderer;
})();
