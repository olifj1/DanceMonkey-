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

  const floor = renderer.upload(DM.Shapes.disc(2.4));
  const floorColour = DM.Renderer.hex('#d9c9f2');
  const ring = renderer.upload(DM.Shapes.flare(2.4, 2.45, 0.04));
  const ringColour = DM.Renderer.hex('#c9a8f0');
  const shadow = renderer.upload(DM.Shapes.disc(0.3));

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
    liveMirror: true, // show the camera pose like a mirror
  };

  const listeners = new Set();
  const emit = (what) => listeners.forEach((fn) => fn(what));

  function partById(id) {
    return parts.find((p) => p.id === id) || null;
  }

  const App = {
    state,
    parts,
    skel,
    emit,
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
      state.mode = mode === 'make' ? 'make' : 'play';
      document.body.classList.toggle('make', state.mode === 'make');
      document.body.classList.toggle('play', state.mode === 'play');
      const url = new URL(location.href);
      url.searchParams.set('mode', state.mode);
      history.replaceState(null, '', url);
      if (state.mode === 'play') {
        state.selected = null;
        App.setPose('dance');
      } else {
        App.setPose('stand');
      }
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
    const hit = avatar.pick(camera.ray(x, y, w, h), lastMats);
    App.select(hit ? hit.id : null);
  };

  // ---- Frame loop -------------------------------------------------------
  let last = performance.now();
  function poseNow() {
    let pose;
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

    const aspect = renderer.resize();
    renderer.begin(camera.matrices(aspect));
    const ident = DM.Math.m4.ident();
    renderer.draw(floor, ident, floorColour);
    renderer.draw(ring, DM.Math.m4.fromRT([0, 0, 0, 1], [0, 0.04, 0]), ringColour, { doubleSided: true });
    const hips = mats[skel.index.hips];
    renderer.draw(shadow, DM.Math.m4.fromRT([0, 0, 0, 1], [hips[12], 0.003, hips[14]]), [0, 0, 0], {
      alpha: 0.16,
      unlit: true,
      noDepthWrite: true,
    });

    let highlight = null;
    if (state.mode === 'make' && state.selected) {
      const sel = partById(state.selected);
      if (sel) highlight = new Set(App.editTargets(sel).map((p) => p.id));
    }
    avatar.draw(mats, highlight, 0.5 + 0.5 * Math.sin(now / 180));
    requestAnimationFrame(frame);
  }

  const startMode = new URLSearchParams(location.search).get('mode');
  // Editors register in their own scripts, which load after this one.
  window.addEventListener('DOMContentLoaded', () => {
    App.setMode(startMode === 'make' ? 'make' : 'play');
    syncPlayBar();
    requestAnimationFrame(frame);
  });
})();
