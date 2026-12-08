// Plain WebGL renderer with soft toon shading.
// upload(mesh) -> gpu mesh; begin(camera) each frame; draw(gpu, model, colour, opts).
(function () {
  const DM = (window.DM = window.DM || {});
  const { m4 } = DM.Math;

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
precision mediump float;
uniform vec3 uColour;
uniform vec3 uLight;
uniform vec3 uEye;
uniform float uAlpha;
uniform float uUnlit;
uniform float uHighlight;
varying vec3 vNor;
varying vec3 vWorld;
void main() {
  vec3 n = normalize(vNor);
  if (!gl_FrontFacing) n = -n;
  float d = dot(n, uLight);
  float band = d > 0.5 ? 1.0 : (d > 0.0 ? 0.82 : 0.64);
  float rim = pow(1.0 - max(dot(n, normalize(uEye - vWorld)), 0.0), 3.0) * 0.22;
  vec3 col = mix(uColour * band + rim, uColour, uUnlit);
  col = mix(col, vec3(1.0, 0.86, 0.3), uHighlight);
  gl_FragColor = vec4(col * uAlpha, uAlpha);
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
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    this.prog = prog;
    this.aPos = gl.getAttribLocation(prog, 'aPos');
    this.aNor = gl.getAttribLocation(prog, 'aNor');
    this.u = {};
    for (const name of ['uModel', 'uViewProj', 'uNormal', 'uColour', 'uLight', 'uEye', 'uAlpha', 'uUnlit', 'uHighlight']) {
      this.u[name] = gl.getUniformLocation(prog, name);
    }
    gl.enableVertexAttribArray(this.aPos);
    gl.enableVertexAttribArray(this.aNor);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.width = 0;
    this.height = 0;
  }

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

  // camera: { viewProj, eye }
  Renderer.prototype.begin = function (camera) {
    const gl = this.gl;
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(this.u.uViewProj, false, camera.viewProj);
    gl.uniform3fv(this.u.uEye, camera.eye);
    const l = DM.Math.v3.norm([0.4, 0.9, 0.6]);
    gl.uniform3fv(this.u.uLight, l);
  };

  // opts: { alpha, unlit, highlight, doubleSided, noDepthWrite }
  Renderer.prototype.draw = function (gpu, model, colour, opts = {}) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.pos);
    gl.vertexAttribPointer(this.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gpu.nor);
    gl.vertexAttribPointer(this.aNor, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gpu.idx);
    gl.uniformMatrix4fv(this.u.uModel, false, model);
    gl.uniformMatrix3fv(this.u.uNormal, false, m4.normal3(model));
    gl.uniform3fv(this.u.uColour, colour);
    gl.uniform1f(this.u.uAlpha, opts.alpha ?? 1);
    gl.uniform1f(this.u.uUnlit, opts.unlit ? 1 : 0);
    gl.uniform1f(this.u.uHighlight, opts.highlight || 0);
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
