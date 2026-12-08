// Orbit camera with touch: one finger turns round the dancer, two fingers
// pinch to zoom. A quick tap calls onTap(x, y) with canvas pixel coordinates.
(function () {
  const DM = (window.DM = window.DM || {});
  const { v3, m4, clamp } = DM.Math;

  function OrbitCamera(opts = {}) {
    this.target = opts.target || [0, 0.68, 0];
    this.yaw = opts.yaw ?? 0.35;
    this.pitch = opts.pitch ?? 0.12;
    this.dist = opts.dist ?? 3.6;
    this.fov = opts.fov ?? 0.75;
    this.minDist = 1.2;
    this.maxDist = 5.2; // stay inside the cyclorama
    this.onTap = null;
  }

  // Glide to a framing: { target, yaw, pitch, dist, fov } (any of them).
  // Touching the screen stops the glide.
  OrbitCamera.prototype.glideTo = function (goal) {
    this.goal = Object.assign({}, goal);
  };

  // Call every frame with the seconds since the last one.
  OrbitCamera.prototype.update = function (dt) {
    const g = this.goal;
    if (!g) return;
    const k = 1 - Math.exp(-dt * 6);
    let moving = false;
    const ease = (cur, want) => {
      const next = cur + (want - cur) * k;
      if (Math.abs(want - next) > 1e-3) moving = true;
      return Math.abs(want - next) > 1e-4 ? next : want;
    };
    if (g.target) this.target = this.target.map((c, i) => ease(c, g.target[i]));
    if (g.yaw !== undefined) {
      // Turn the short way round.
      let d = g.yaw - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw = ease(this.yaw, this.yaw + d);
    }
    if (g.pitch !== undefined) this.pitch = ease(this.pitch, g.pitch);
    if (g.dist !== undefined) this.dist = ease(this.dist, g.dist);
    if (g.fov !== undefined) this.fov = ease(this.fov, g.fov);
    if (!moving) this.goal = null;
  };

  OrbitCamera.prototype.eye = function () {
    const cp = Math.cos(this.pitch);
    return [
      this.target[0] + this.dist * cp * Math.sin(this.yaw),
      this.target[1] + this.dist * Math.sin(this.pitch),
      this.target[2] + this.dist * cp * Math.cos(this.yaw),
    ];
  };

  OrbitCamera.prototype.matrices = function (aspect) {
    const eye = this.eye();
    const view = m4.lookAt(eye, this.target, [0, 1, 0]);
    const proj = m4.perspective(this.fov, aspect, 0.05, 50);
    this.aspect = aspect;
    return { eye, viewProj: m4.mul(proj, view) };
  };

  // Ray through a canvas point (CSS pixels), for tap picking.
  OrbitCamera.prototype.ray = function (x, y, w, h) {
    const eye = this.eye();
    const fwd = v3.norm(v3.sub(this.target, eye));
    const right = v3.norm(v3.cross(fwd, [0, 1, 0]));
    const up = v3.cross(right, fwd);
    const t = Math.tan(this.fov / 2);
    const nx = (x / w) * 2 - 1;
    const ny = 1 - (y / h) * 2;
    const dir = v3.norm(v3.add(fwd, v3.add(v3.scale(right, nx * t * (w / h)), v3.scale(up, ny * t))));
    return { origin: eye, dir };
  };

  OrbitCamera.prototype.attach = function (el) {
    const pts = new Map();
    let pinch = 0;
    let tap = null;
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      this.goal = null;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      tap = pts.size === 1 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = Math.hypot(a[0] - b[0], a[1] - b[1]);
      }
    });
    el.addEventListener('pointermove', (e) => {
      const prev = pts.get(e.pointerId);
      if (!prev) return;
      const cur = [e.clientX, e.clientY];
      pts.set(e.pointerId, cur);
      if (tap && Math.hypot(cur[0] - tap.x, cur[1] - tap.y) > 8) tap = null;
      if (pts.size === 1) {
        this.yaw -= (cur[0] - prev[0]) * 0.008;
        this.pitch = clamp(this.pitch + (cur[1] - prev[1]) * 0.006, -0.08, 1.3);
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch > 0) this.dist = clamp(this.dist * (pinch / d), this.minDist, this.maxDist);
        pinch = d;
      }
    });
    const end = (e) => {
      if (tap && pts.size === 1 && performance.now() - tap.t < 350 && this.onTap) {
        const r = el.getBoundingClientRect();
        this.onTap(e.clientX - r.left, e.clientY - r.top, r.width, r.height);
      }
      pts.delete(e.pointerId);
      tap = null;
      pinch = 0;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', (e) => {
      pts.delete(e.pointerId);
      tap = null;
    });
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.dist = clamp(this.dist * Math.exp(e.deltaY * 0.001), this.minDist, this.maxDist);
      },
      { passive: false }
    );
  };

  DM.OrbitCamera = OrbitCamera;
})();
