// The play page: one scene, two modes.
//   Play (?mode=play)  the avatar dances (the test dance or a recorded take);
//                      speed and mirror controls.
//   Make (?mode=make)  the editor dock opens beside the scene.
// Editors talk to the scene through DM.App.
(function () {
  const DM = window.DM;
  const $ = (id) => document.getElementById(id);
  const canvas = $('stage');

  let renderer;
  try {
    renderer = new DM.Renderer(canvas);
  } catch (err) {
    $('error').hidden = false;
    $('error').textContent = `Sorry, this device can't draw the dance floor: ${err.message}`;
    return;
  }

  const skel = DM.Rig.createSkeleton();
  const parts = DM.AvatarData.load();
  const avatar = new DM.Avatar(renderer, skel, parts);
  const camera = new DM.OrbitCamera();
  camera.attach(canvas);

  const lighting = DM.LightingData.load();
  const stage = new DM.Stage(renderer);
  let lightingOverride = null; // a game's own lighting, while it runs
  function applyLighting() {
    const L = lightingOverride ? lightingOverride(lighting) : lighting;
    renderer.setLighting(L);
    stage.setLighting(L);
  }
  applyLighting();

  const state = {
    mode: 'play',
    playing: true,
    speed: 1,
    mirror: false,
    bpm: 110,
    beat: 0,
    pose: 'dance', // 'dance' | 'stand' | 'tpose' | 'live' (the camera drives the avatar)
    selected: null, // part id
    bothSides: true,
    dance: 'test', // what Play dances: 'test' or a take id
    clip: null, // the loaded take while dance is a take id
    time: 0, // seconds into the take
    livePose: null, // latest pose from the camera
    face: null, // latest face from the camera: { expression, head } (pose 'face')
    game: 'catch', // which game is open in game mode
    liveMirror: true, // show the camera pose like a mirror
    selectedLight: null, // light id, in the Lighting tab
    bothLights: true, // edit the left and right spotlights together
  };

  const listeners = new Set();
  const layers = new Set();
  const emit = (what) => listeners.forEach((fn) => fn(what));

  function partById(id) {
    return parts.find((p) => p.id === id) || null;
  }

  const App = {
    state,
    parts,
    skel,
    lighting,
    renderer,
    emit,
    lightById: (id) => lighting.lights.find((l) => l.id === id) || null,
    // The light and, when editing both together, its pair.
    lightTargets(light) {
      const out = [light];
      if (state.bothLights && light.pair) {
        const other = App.lightById(light.pair);
        if (other) out.push(other);
      }
      return out;
    },
    camera,
    // Extra things in the scene (a game's objects): { update(dt, mats), casters(), draw(renderer, pulse) }.
    addLayer(layer) {
      layers.add(layer);
      return () => layers.delete(layer);
    },
    // Camera framings: 'dancer' (the usual view), 'rig' (wide, showing the lamps),
    // 'behind' (over the dancer's shoulder, for games).
    frame(view) {
      if (view === 'face') camera.glideTo({ yaw: 0, pitch: 0.04, dist: 1.25, fov: 0.5, target: [camera.target[0], 1.24, camera.target[2]] });
      else if (view === 'behind') camera.glideTo({ yaw: Math.PI, pitch: 0.17, dist: 2.5, fov: 0.95, target: [camera.target[0], 1.0, camera.target[2]] });
      else if (view === 'rig') camera.glideTo({ target: [0, 1.85, 0], yaw: 0, pitch: 0.06, dist: 5.1, fov: 1.05 });
      else camera.glideTo({ target: [camera.target[0], 0.68, camera.target[2]], yaw: 0.35, pitch: 0.12, dist: 3.6, fov: 0.75 });
    },
    selectLight(id) {
      if (state.selectedLight === id) return;
      state.selectedLight = id;
      emit('light-select');
    },
    // Light the scene differently without changing the saved lighting:
    // fn(savedLighting) -> lighting to use, or null to go back.
    useLighting(fn) {
      lightingOverride = fn;
      applyLighting();
    },
    lightingChanged() {
      applyLighting();
      DM.LightingData.save(lighting);
    },
    resetLighting() {
      const fresh = DM.LightingData.reset();
      Object.keys(lighting).forEach((k) => delete lighting[k]);
      Object.assign(lighting, fresh);
      applyLighting();
      state.selectedLight = null;
      emit('light-select');
    },
    hasPreviousAvatar: () => DM.AvatarData.hasPrevious(),
    swapPreviousAvatar() {
      const other = DM.AvatarData.swapPrevious(parts.map((p) => Object.assign({}, p)));
      if (!other) return;
      parts.splice(0, parts.length, ...other);
      parts.forEach((p) => avatar.rebuild(p));
      state.selected = null;
      emit('select');
    },
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    partById,
    // The part and, when editing both sides, its pair.
    editTargets(part) {
      const out = [part];
      if (state.bothSides && part.pair) {
        const other = partById(part.pair);
        if (other) out.push(other);
      }
      return out;
    },
    select(id) {
      if (state.selected === id) return;
      state.selected = id;
      emit('select');
    },
    setLivePose(pose) {
      if (pose) state.livePose = pose;
    },
    // The face tracker's latest: { expression, head } (see game/face.js), or null.
    setFace(face) {
      state.face = face;
    },
    setGame(id) {
      if (state.game === id) return;
      state.game = id;
      const url = new URL(location.href);
      url.searchParams.set('game', id);
      history.replaceState(null, '', url);
      emit('game');
    },
    // Dance a recorded take (id) or the test dance ('test').
    async chooseDance(id) {
      if (!id || id === 'test' || !DM.Takes) {
        state.dance = 'test';
        state.clip = null;
      } else {
        const take = await DM.Takes.get(id).catch(() => null);
        state.dance = take ? id : 'test';
        state.clip = take || null;
      }
      state.time = 0;
      state.beat = 0;
      state.playing = true;
      emit('dance');
    },
    setPose(pose) {
      state.pose = pose;
      if (pose === 'dance') state.playing = true;
      emit('pose');
    },
    setMode(mode) {
      state.mode = ['make', 'game'].includes(mode) ? mode : 'play';
      for (const m of ['make', 'play', 'game']) document.body.classList.toggle(m, state.mode === m);
      const url = new URL(location.href);
      url.searchParams.set('mode', state.mode);
      history.replaceState(null, '', url);
      if (state.mode === 'play') {
        state.selected = null;
        App.setPose('dance');
      } else {
        App.setPose('stand');
      }
      if (state.mode !== 'game') App.frame('dancer');
      emit('mode');
    },
    // Call after changing a part's shape fields (rebuild) or only its colour.
    partChanged(part, { shape = true } = {}) {
      if (shape) avatar.rebuild(part);
      else avatar.recolour(part);
      DM.AvatarData.save(parts);
    },
    resetAvatar() {
      const fresh = DM.AvatarData.reset();
      parts.splice(0, parts.length, ...fresh);
      parts.forEach((p) => avatar.rebuild(p));
      state.selected = null;
      emit('select');
    },
    resetPart(part) {
      const def = DM.AvatarData.defaults().find((d) => d.id === part.id);
      if (!def) return;
      for (const target of App.editTargets(part)) {
        const d = DM.AvatarData.defaults().find((x) => x.id === target.id);
        if (!d) continue;
        Object.keys(target).forEach((k) => delete target[k]);
        Object.assign(target, d);
        avatar.rebuild(target);
      }
      DM.AvatarData.save(parts);
      emit('select');
    },
  };
  DM.App = App;

  // ---- Play bar -------------------------------------------------------
  const playBtn = $('play-toggle');
  playBtn.addEventListener('click', () => {
    state.playing = !state.playing;
    syncPlayBar();
  });
  document.querySelectorAll('[data-speed]').forEach((b) =>
    b.addEventListener('click', () => {
      state.speed = Number(b.dataset.speed);
      syncPlayBar();
    })
  );
  $('mirror-toggle').addEventListener('click', () => {
    state.mirror = !state.mirror;
    syncPlayBar();
  });
  function syncPlayBar() {
    playBtn.textContent = state.playing ? '❚❚' : '▶';
    playBtn.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
    document.querySelectorAll('[data-speed]').forEach((b) =>
      b.classList.toggle('on', Number(b.dataset.speed) === state.speed)
    );
    $('mirror-toggle').classList.toggle('on', state.mirror);
  }
  App.on((what) => what === 'pose' && syncPlayBar());

  // ---- Dance picker -----------------------------------------------------
  const picker = $('dance-pick');
  async function refreshPicker() {
    const takes = DM.Takes ? await DM.Takes.list().catch(() => []) : [];
    const options = [['test', 'Test dance'], ...takes.map((t) => [t.id, t.name])];
    const sig = JSON.stringify(options) + state.dance;
    if (picker.dataset.sig === sig) return;
    picker.dataset.sig = sig;
    picker.replaceChildren(
      ...options.map(([value, label]) => {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = label;
        return o;
      })
    );
    picker.value = state.dance;
  }
  picker.addEventListener('change', () => App.chooseDance(picker.value));
  App.on((what) => {
    if (what === 'takes' || what === 'dance' || what === 'mode') refreshPicker();
  });

  $('mode-toggle').addEventListener('click', () => App.setMode(state.mode === 'make' ? 'play' : 'make'));
  App.on((what) => {
    if (what === 'mode') $('mode-toggle').textContent = state.mode === 'make' ? '▶ Play' : '✎ Make';
  });

  // ---- Tap to select a part (Make mode) --------------------------------
  let lastMats = null;
  camera.onTap = (x, y, w, h) => {
    if (state.mode !== 'make' || !lastMats) return;
    const ray = camera.ray(x, y, w, h);
    if (DM.Editors && DM.Editors.isOpen('lighting')) {
      App.selectLight(stage.pick(ray));
      return;
    }
    const hit = avatar.pick(ray, lastMats);
    App.select(hit ? hit.id : null);
  };

  // ---- Frame loop -------------------------------------------------------
  let last = performance.now();
  function poseNow() {
    let pose;
    if (state.pose === 'face') {
      // Standing still, with the head turned the way the face tracker says.
      pose = DM.TestPoses.stand();
      const head = state.face && state.face.head;
      if (head) {
        const h = state.liveMirror ? [head[0], -head[1], -head[2], head[3]] : head;
        const neck = DM.Math.q.slerp([0, 0, 0, 1], h, 0.35);
        pose.rot.neck = neck;
        pose.rot.head = DM.Math.q.mul([-neck[0], -neck[1], -neck[2], neck[3]], h);
      }
      return pose;
    }
    if (state.pose === 'live') {
      pose = state.livePose || DM.TestPoses.stand();
      return state.liveMirror ? DM.Rig.mirrorPose(pose) : pose;
    }
    if (state.pose === 'tpose') pose = DM.TestPoses.tpose();
    else if (state.pose === 'stand') pose = DM.TestPoses.stand();
    else if (state.clip) pose = DM.Takes.sample(state.clip, state.time) || DM.TestPoses.stand();
    else pose = DM.TestPoses.testDance(state.beat);
    return state.mirror ? DM.Rig.mirrorPose(pose) : pose;
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    camera.update(dt);
    if (state.playing && state.pose === 'dance') {
      state.beat += (dt * state.bpm * state.speed) / 60;
      if (state.clip) {
        state.time += dt * state.speed;
        // Loop with a short pause at the end so the start is easy to see.
        if (state.time > state.clip.duration + 0.6) state.time = 0;
      }
    }

    const pose = poseNow();
    const mats = DM.Rig.worldMatrices(skel, pose);
    lastMats = mats;
    for (const l of layers) l.update && l.update(dt, mats);

    // The camera keeps the dancer in view as they move about the stage.
    const lightingOpen = state.mode === 'make' && DM.Editors && DM.Editors.isOpen('lighting');
    if (!lightingOpen && !camera.goal) {
      const hips = mats[skel.index.hips];
      const k = 1 - Math.exp(-dt * 3);
      camera.target[0] += (hips[12] - camera.target[0]) * k;
      camera.target[2] += (hips[14] - camera.target[2]) * k;
    }

    const aspect = renderer.resize();
    const casters = avatar.casters(mats);
    for (const l of layers) if (l.casters) casters.push(...l.casters());
    renderer.renderShadows(casters);
    renderer.begin(camera.matrices(aspect));
    const pulse = 0.5 + 0.5 * Math.sin(now / 180);
    stage.draw(lightingOpen ? state.selectedLight : null, pulse);
    for (const l of layers) l.draw && l.draw(renderer, pulse);

    let highlight = null;
    if (state.mode === 'make' && state.selected && DM.Editors && DM.Editors.isOpen('avatar')) {
      const sel = partById(state.selected);
      if (sel) highlight = new Set(App.editTargets(sel).map((p) => p.id));
    }
    let expression = null;
    if (state.face && state.face.expression && (state.pose === 'face' || state.pose === 'live')) {
      expression = state.liveMirror ? DM.Face.mirrorExpression(state.face.expression) : state.face.expression;
    }
    avatar.draw(mats, highlight, pulse, expression);
    requestAnimationFrame(frame);
  }

  const startMode = new URLSearchParams(location.search).get('mode');
  const startGame = new URLSearchParams(location.search).get('game');
  if (startGame) state.game = startGame;
  // Editors register in their own scripts, which load after this one.
  window.addEventListener('DOMContentLoaded', () => {
    App.setMode(startMode);
    syncPlayBar();
    requestAnimationFrame(frame);
  });
})();
