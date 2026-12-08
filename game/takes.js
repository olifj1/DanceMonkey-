// Recorded takes: what the camera captured, saved on the device in IndexedDB
// (database 'dancemonkey', stores 'takes' and 'takeInfo').
//
// A take keeps both the rig pose for every frame and the raw tracker
// landmarks, so a take can be re-worked later with better clean-up tools.
//   { id 'take-…', name, created (ISO), version 1, source 'live',
//     model ('lite' | 'full' | 'heavy'), bones [names],
//     times     Float32Array, seconds from the start, one per frame
//     poses     Float32Array, per frame: root x, y, z then x, y, z, w per bone
//     landmarks Float32Array, per frame: 33 × (x, y, z, visibility), MediaPipe axes, unsmoothed
//     duration  seconds }
// 'takeInfo' holds the small fields only, for quick listing.
(function () {
  const DM = (window.DM = window.DM || {});
  const DB_NAME = 'dancemonkey';
  const DB_VERSION = 1;
  const POSE_ROOT = 3;

  let dbPromise = null;
  function db() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains('takes')) d.createObjectStore('takes', { keyPath: 'id' });
          if (!d.objectStoreNames.contains('takeInfo')) d.createObjectStore('takeInfo', { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      dbPromise.catch(() => (dbPromise = null));
    }
    return dbPromise;
  }

  function tx(stores, mode, work) {
    return db().then(
      (d) =>
        new Promise((resolve, reject) => {
          const t = d.transaction(stores, mode);
          let result;
          Promise.resolve(work(t)).then((r) => (result = r));
          t.oncomplete = () => resolve(result);
          t.onerror = () => reject(t.error);
          t.onabort = () => reject(t.error);
        })
    );
  }
  const req = (r) => new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

  const info = (take) => ({
    id: take.id,
    name: take.name,
    created: take.created,
    duration: take.duration,
    frames: take.times.length,
    source: take.source,
  });

  const Takes = {
    list() {
      return tx(['takeInfo'], 'readonly', (t) => req(t.objectStore('takeInfo').getAll())).then((rows) =>
        (rows || []).sort((a, b) => String(a.created).localeCompare(String(b.created)))
      );
    },
    get(id) {
      return tx(['takes'], 'readonly', (t) => req(t.objectStore('takes').get(id)));
    },
    save(take) {
      return tx(['takes', 'takeInfo'], 'readwrite', (t) => {
        t.objectStore('takes').put(take);
        t.objectStore('takeInfo').put(info(take));
        return take.id;
      });
    },
    async rename(id, name) {
      const take = await Takes.get(id);
      if (!take) return;
      take.name = name;
      await Takes.save(take);
    },
    remove(id) {
      return tx(['takes', 'takeInfo'], 'readwrite', (t) => {
        t.objectStore('takes').delete(id);
        t.objectStore('takeInfo').delete(id);
      });
    },
    newId: () => `take-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
  };

  // ---- Recording -------------------------------------------------------
  function Recorder(skel, { model = 'lite', source = 'live' } = {}) {
    this.bones = skel.bones.map((b) => b.name);
    this.model = model;
    this.source = source;
    this.times = [];
    this.poses = [];
    this.landmarks = [];
    this.t0 = null;
  }
  // t: seconds (any clock); pose: rig pose; world: raw MediaPipe world landmarks
  Recorder.prototype.add = function (t, pose, world) {
    if (this.t0 === null) this.t0 = t;
    this.times.push(t - this.t0);
    const r = pose.root || [0, 0, 0];
    this.poses.push(r[0], r[1], r[2]);
    for (const name of this.bones) {
      const q = pose.rot[name] || [0, 0, 0, 1];
      this.poses.push(q[0], q[1], q[2], q[3]);
    }
    for (let i = 0; i < 33; i++) {
      const l = (world && world[i]) || { x: 0, y: 0, z: 0, visibility: 0 };
      this.landmarks.push(l.x, l.y, l.z, l.visibility ?? 1);
    }
  };
  Recorder.prototype.frames = function () {
    return this.times.length;
  };
  Recorder.prototype.duration = function () {
    return this.times.length ? this.times[this.times.length - 1] : 0;
  };
  Recorder.prototype.toTake = function (name) {
    return {
      id: Takes.newId(),
      name,
      created: new Date().toISOString(),
      version: 1,
      source: this.source,
      model: this.model,
      bones: this.bones.slice(),
      times: new Float32Array(this.times),
      poses: new Float32Array(this.poses),
      landmarks: new Float32Array(this.landmarks),
      duration: this.duration(),
    };
  };

  // ---- Playback --------------------------------------------------------
  function poseAt(take, frame) {
    const stride = POSE_ROOT + take.bones.length * 4;
    const o = frame * stride;
    const P = take.poses;
    const rot = {};
    take.bones.forEach((name, i) => {
      const k = o + POSE_ROOT + i * 4;
      rot[name] = [P[k], P[k + 1], P[k + 2], P[k + 3]];
    });
    return { root: [P[o], P[o + 1], P[o + 2]], rot };
  }

  // The pose at time t (seconds), blending between the two nearest frames.
  function sample(take, t) {
    const T = take.times;
    const n = T.length;
    if (!n) return null;
    if (t <= T[0]) return poseAt(take, 0);
    if (t >= T[n - 1]) return poseAt(take, n - 1);
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (T[mid] <= t) lo = mid;
      else hi = mid;
    }
    const f = (t - T[lo]) / Math.max(1e-6, T[hi] - T[lo]);
    return DM.Rig.blendPoses(poseAt(take, lo), poseAt(take, hi), f);
  }

  Takes.Recorder = Recorder;
  Takes.sample = sample;
  DM.Takes = Takes;
})();
