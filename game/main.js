// The play page: one scene, five modes.
//   Dance (?mode=dance) the song list and the player (game/dance-ui.js); START opens it.
//   The studio (?mode=make; ?mode=play opens it on the Routine): the routine,
//                      the avatar, capture, songs, lighting … as screens of the deck.
//   My dancer (?mode=dancer) the Avatar screen on its own: no dance open, no tabs.
//   The Library (?mode=library) on its own, the same way.
//   Games (?mode=game) the games.
// (Inside, the studio is still called mode 'make'.)
// The deck (editors/deck.js) holds each mode's screens; they talk to the scene
// through DM.App.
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
  DM.Dancers.start(renderer, avatar);
  // Who is dancing now (game/dancers.js). Copying a face needs a face that moves: the shape avatar.
  const dancer = () => DM.Dancers.body(state.pose === 'face');
  // A ball round the dancer, for sharp shadows: the arms reach about this far from the hips.
  const around = (body, mats) => {
    const h = mats[body.skel.index.hips];
    return { centre: [h[12], h[13] + 0.05, h[14]], radius: 1.1 };
  };
  const camera = new DM.OrbitCamera();
  camera.attach(canvas);

  const lighting = DM.StageSetup.of(null).lighting; // the open dance's (see useSetup); editors change this object
  const stage = new DM.Stage(renderer);
  let lightingOverride = null; // a game's own lighting, while it runs
  let cue = null; // which lights of the timeline are on: '' none, null: put them on again
  function applyLighting() {
    const L = lightingOverride ? lightingOverride(lighting) : lighting;
    renderer.setLighting(L);
    stage.setLighting(L);
    cue = null; // the lights on the timeline, if any, go on again on the next frame
  }
  // Lights along the song (game/cues.js), while a dance with some is on.
  let ring = '#ff5c8a'; // the floor ring without them
  const accent = (hex) => stage.setAccent((ring = hex));
  function cueLights() {
    const on = state.pose === 'dance' && state.routine && !App.lampsOpen() ? DM.Cues.lightsAt(state.routine, state.beat) : null;
    const key = on ? on.key : '';
    if (cue === key) return;
    if (on) {
      const L = on.lighting();
      renderer.setLighting(L);
      stage.setLighting(L);
      stage.setAccent(L.ring);
    } else if (cue) {
      applyLighting();
      stage.setAccent(ring);
    }
    cue = key;
  }
  applyLighting();
  let showing = null; // a saved light on the stage by itself (the Library), instead of the dance's
  // Set the stage as the open dance has it: the same as when it's played (game/dance-ui.js).
  function useSetup() {
    const setup = showing ? { lighting: DM.Lights.lighting(showing) } : DM.StageSetup.of(alone() ? null : DM.Project && DM.Project.active());
    Object.keys(lighting).forEach((k) => delete lighting[k]);
    Object.assign(lighting, setup.lighting);
    if (inScene()) accent(lighting.ring);
    applyLighting();
  }

  const FRONT = 0; // the dance is made to be seen from here

  // Looking at one part of her: height, turn, tilt, distance.
  const PARTS = {
    hair: [0.8, 0.7, 0.08],
    skin: [1.12, 0.25, 0.04, 1.75],
    top: [0.98, 0.3, 0.06, 1.55],
    legs: [0.46, 0.35, 0.08, 1.95],
    shoes: [0.2, 0.6, 0.22, 1.5],
    whole: [0, 0.25, 0.06],
  };
  // Those with three numbers reach from a height up to the top of the hair, whatever is worn: fitted to the
  // space between the clock and the deck.
  function fitted(from, yaw, pitch, at) {
    const r = canvas.getBoundingClientRect();
    const home = $('scene-back').getBoundingClientRect(); // it sits below the clock
    const h = r.height || 1;
    const clear = Math.max(14, home.height ? home.top - r.top : 0);
    const body = dancer();
    const top = (body.tall ? body.tall() : 1.5) + 0.02;
    const want = [1 - (2 * clear) / h, -1 + 2 * (from > 0 ? 0 : 16 / h)]; // top and bottom, on the camera's scale of 1 to -1
    const view = new DM.OrbitCamera({ target: [at[0], (from + top) / 2, at[2]], yaw, pitch, dist: 2.5, fov: 0.6 });
    const up = (m, y, out) => {
      const p = [at[0] + Math.sin(yaw) * out, y, at[2] + Math.cos(yaw) * out];
      return (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / (m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]);
    };
    for (let i = 0; i < 14; i++) {
      const m = view.matrices(1).viewProj;
      const hi = up(m, top, 0);
      const lo = up(m, from, from > 0 ? 0 : 0.17); // toes, towards the camera
      view.target[1] += ((hi + lo - want[0] - want[1]) / 2) * view.dist * Math.tan(view.fov / 2);
      view.dist = Math.max(0.8, Math.min(camera.maxDist, (view.dist * (hi - lo)) / (want[0] - want[1])));
    }
    return { target: view.target, yaw, pitch, dist: view.dist, fov: view.fov };
  }

  const state = {
    mode: 'make', // 'dance' (the song list and player), 'make' (the studio), 'dancer' (dressing her), 'library' or 'game'
    from: null, // the mode this one was opened from (null: the start screen)
    covered: false, // the song list covers the scene: don't draw it
    playing: true,
    speed: 1,
    mirror: false,
    bpm: 110,
    beat: 0,
    pose: 'dance', // 'dance' | 'stand' | 'tpose' | 'live' (the camera drives the avatar)
    selected: null, // part id
    bothSides: true,
    dance: 'test', // what Play dances: 'test', 'routine:<id>' or a take id
    clip: null, // the loaded take while dance is a take id
    routine: null, // the routine while dance is 'routine:<id>' (the saved object itself, so edits show at once)
    time: 0, // seconds into the take
    livePose: null, // latest pose from the camera
    face: null, // latest face from the camera: { expression, head } (pose 'face')
    game: 'catch', // which game is open in game mode
    songId: null, // the music playing with the dance (null: none)
    song: null, // that song's details (bpm, offset …)
    liveMirror: true, // show the camera pose like a mirror
    selectedLight: null, // light id, in the Lighting tab
    bothLights: true, // edit the left and right spotlights together
  };

  let started = false; // a mode has been opened
  // The scene with the deck under it, not a game.
  const inScene = () => state.mode === 'make' || alone();
  // A place of its own opened from the dance list: one screen, no dance open.
  const alone = () => state.mode === 'dancer' || state.mode === 'library';

  const listeners = new Set();
  const layers = new Set();
  const emit = (what) => listeners.forEach((fn) => fn(what));

  function partById(id) {
    return parts.find((p) => p.id === id) || null;
  }

  const PLAY_KEY = 'dancemonkey.play.v1'; // { songId } chosen in Play

  // Does the music set the clock right now?
  const musicDrives = () => !!(state.song && DM.Music && DM.Music.playing() && DM.Music.song() && DM.Music.song().id === state.song.id);
  // Is the dance a take recorded to this song?
  const clipOnSong = () => !!(state.clip && state.clip.song && state.song && state.clip.song.id === state.song.id);

  // The screens run the music themselves (the Routine, a take's pop-up, a song's
  // pop-up); this old Play-mode path is kept for a whole-screen Play view later.
  async function syncMusic() {
    if (!DM.Music) return;
    if (state.mode !== 'play') return;
    const want = state.playing && state.pose === 'dance' && state.song;
    if (!want) {
      DM.Music.pause();
      return;
    }
    // An editor may have loaded other music meanwhile.
    await DM.Music.load(state.song).catch(() => {});
    DM.Music.setRate(state.speed);
    DM.Music.setLoop(!clipOnSong());
    if (DM.Music.playing()) return;
    try {
      await DM.Music.play(clipOnSong() ? state.clip.song.start + state.time : undefined);
    } catch (err) {
      // The phone wants a tap before playing sound: wait for ▶.
      state.playing = false;
      emit('playing');
      setHint('Tap ▶ to start the music');
    }
  }

  // Looking at the whole dancer from the front: in the player (the whole screen, with the controls over the
  // bottom of it), or in the space above the deck.
  function frontView(show = state.mode === 'dance') {
    if (show) {
      const wide = innerWidth > innerHeight;
      return { target: [0, wide ? 0.33 : 0.45, 0], yaw: FRONT, pitch: 0.1, dist: wide ? 3.7 : 4.2, fov: 0.75 };
    }
    const aspect = (canvas.clientWidth || 1) / (canvas.clientHeight || 1);
    return { target: [0, 0.74, 0], yaw: FRONT, pitch: 0.1, dist: Math.max(3.1, Math.min(4.2, 2.2 / aspect)), fov: 0.75 };
  }

  const App = {
    state,
    frontView,
    syncMusic,
    parts,
    skel, // the standard skeleton: what dances are stored for
    body: dancer, // who is on the stage: { skel, fit … }
    lighting,
    renderer,
    emit,
    ringColour: () => stage.ringColour.slice(),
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
    // 'behind' (over the dancer's shoulder, for games), and a part of her (PARTS: dressing her).
    // keep: only closer or further, from where you're looking now.
    frame(view, keep = false) {
      const at = camera.centre();
      if (view !== 'fit') emit('frame');
      if (view === 'face') camera.glideTo({ yaw: 0, pitch: 0.04, dist: 1.25, fov: 0.5, target: [at[0], 1.24, at[2]] });
      else if (PARTS[view]) {
        const [height, yaw, pitch, dist] = PARTS[view];
        if (dist === undefined) camera.glideTo(fitted(height, keep ? camera.yaw : yaw, keep ? camera.pitch : pitch, at));
        else camera.glideTo({ target: [at[0], height, at[2]], yaw, pitch, dist, fov: 0.6 });
      } else if (view === 'behind') camera.glideTo({ yaw: Math.PI, pitch: 0.17, dist: 2.5, fov: 0.95, target: [at[0], 1.0, at[2]] });
      else if (view === 'show') {
        const f = frontView(true);
        camera.glideTo(Object.assign(f, { target: [at[0], f.target[1], at[2]] }));
      } else if (view === 'rig') camera.glideTo({ target: [0, 1.85, 0], yaw: 0, pitch: 0.06, dist: 5.1, fov: 1.05 });
      else {
        // The studio: the player's angle ('show'), close enough to fill the space above the
        // deck. 'fit' only changes the distance (a new shape of space), not where you look from.
        const f = frontView(false);
        const goal = { target: [at[0], f.target[1], at[2]], dist: f.dist, fov: f.fov };
        camera.glideTo(view === 'fit' ? goal : Object.assign(goal, { yaw: f.yaw, pitch: f.pitch }));
      }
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
      accent(lighting.ring);
      const dance = !alone() && DM.Project && DM.Project.active();
      if (showing) DM.Lights.change(showing, lighting);
      else if (dance) DM.StageSetup.keep(dance, lighting);
      emit('lighting');
    },
    // Put a saved light on the stage by itself; changing the lamps then changes that light. null: back to the dance's.
    showLight(id) {
      const next = id && DM.Lights.get(id) ? id : null;
      if (next === showing) return;
      showing = next;
      state.selectedLight = null;
      useSetup();
    },
    // Can the lamps be tapped and changed now? (The Lights screen, or one of the player's own lights in the Library.)
    lampsOpen: () => !!DM.Editors && (DM.Editors.isOpen('lighting') || !!(showing && !DM.Lights.get(showing).builtIn)),
    resetLighting() {
      const dance = DM.Project && DM.Project.active();
      if (dance) App.chooseLook(DM.StageSetup.of(dance).look);
    },
    // Light the open dance with a ready-made look.
    chooseLook(id) {
      const dance = DM.Project && DM.Project.active();
      if (!dance) return;
      DM.StageSetup.choose(dance, id);
      useSetup();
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
    // Dance a recorded take (id), a routine ('routine:<id>') or the test dance ('test').
    async chooseDance(id) {
      state.routine = null;
      if (id && id.startsWith('routine:') && DM.Routines) {
        state.routine = DM.Routines.get(id.slice(8));
        state.dance = state.routine ? id : 'test';
        state.clip = null;
      } else if (!id || id === 'test' || !DM.Takes) {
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
      // A take recorded to music brings its song.
      if (state.clip && state.clip.song && state.clip.song.id) {
        await App.chooseSong(state.clip.song.id);
        if (DM.Music) DM.Music.pause();
      }
      // A routine brings its song, from the start.
      if (state.routine) {
        if (state.routine.songId) await App.chooseSong(state.routine.songId);
        if (DM.Music) {
          DM.Music.pause();
          DM.Music.seek(0);
        }
      }
      emit('dance');
      syncMusic();
    },
    // Choose the music (null for none). Loads it; Play starts it.
    async chooseSong(id) {
      const song = id && DM.Songs ? await DM.Songs.get(id) : null;
      state.songId = song ? song.id : null;
      state.song = song;
      if (DM.Music) await DM.Music.load(song).catch((err) => console.warn('Music', err));
      emit('song');
    },
    // Re-read the chosen song's details after its beat was changed.
    async refreshSong() {
      if (state.songId && DM.Songs) state.song = await DM.Songs.get(state.songId);
      emit('song');
    },
    setPose(pose) {
      state.pose = pose;
      if (pose === 'dance') state.playing = true;
      emit('pose');
    },
    setMode(mode) {
      const before = state.mode;
      state.mode = ['game', 'dance', 'dancer', 'library'].includes(mode) ? mode : 'make';
      state.from = started && before !== state.mode ? before : null;
      started = true;
      if (alone()) {
        // Nothing of the last dance: "Dance" is the test dance.
        state.routine = null;
        state.clip = null;
        state.dance = 'test';
      }
      state.covered = false;
      document.body.classList.toggle('dance', state.mode === 'dance');
      document.body.classList.toggle('studio', inScene());
      document.body.classList.toggle('alone', alone());
      document.body.classList.toggle('game', state.mode === 'game');
      const url = new URL(location.href);
      url.searchParams.set('mode', state.mode);
      history.replaceState(null, '', url);
      App.setPose('stand');
      if (state.mode !== 'game') App.frame('dancer');
      if (DM.Music) DM.Music.pause();
      emit('mode');
      syncMusic();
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
  // A picture of the dancer: draws one frame with its own pose, lighting and camera
  // into a 2D canvas (the song list's cards). The scene must be covered meanwhile.
  App.snapshot = (out, { pose, lighting: L, ring, view }) => {
    canvas.width = renderer.width = out.width;
    canvas.height = renderer.height = out.height;
    renderer.setLighting(L);
    stage.setLighting(L);
    const ringBefore = stage.ringColour;
    if (ring) stage.setAccent(ring);
    const body = dancer();
    const mats = DM.Rig.worldMatrices(body.skel, body.fit(pose));
    if (body.swing) body.swing(mats, null);
    renderer.renderShadows(body.casters(mats), around(body, mats));
    renderer.begin(new DM.OrbitCamera(view).matrices(out.width / out.height));
    stage.draw(null, 0);
    body.draw(mats, null, 0, null);
    out.getContext('2d').drawImage(canvas, 0, 0);
    stage.ringColour = ringBefore;
    renderer.width = 0; // back to the screen's size on the next frame
    applyLighting();
  };
  DM.App = App;
  // The dance or a saved light changed: the lights on the timeline may be different now.
  App.on((what) => ['routines', 'lights', 'lighting', 'project'].includes(what) && (cue = cue && 'again'));
  App.on((what) => (what === 'project' || what === 'lights' || (what === 'mode' && inScene())) && useSetup());
  // The space above the deck changed shape (another view, or the phone turned): stay close, same angle.
  // While she's being dressed, the part being changed stays in view.
  const refit = () => {
    if (!inScene() || (DM.Editors && DM.Editors.isOpen('lighting'))) return;
    if (DM.Cam && DM.Cam.isFree()) return; // it stays where it was put
    if (DM.Dressing && DM.Dressing.looking()) DM.Dressing.look();
    else App.frame('fit');
  };
  App.on((what) => what === 'view' && requestAnimationFrame(refit));
  window.addEventListener('resize', () => requestAnimationFrame(refit));

  // ---- Playing (the Play screens in game/play-screens.js show these) ---------
  const hintEl = $('play-hint');
  function setHint(text) {
    if (hintEl && hintEl.textContent !== text) {
      hintEl.textContent = text;
      hintEl.hidden = !text;
    }
  }
  Object.assign(App, {
    setHint,
    alone,
    togglePlay() {
      state.playing = !state.playing;
      setHint('');
      emit('playing');
      syncMusic();
    },
    setSpeed(speed) {
      state.speed = speed;
      if (DM.Music) DM.Music.setRate(speed);
      emit('playing');
    },
    setMirror(on) {
      state.mirror = on;
      emit('playing');
    },
    // Play's music: choose it, remember it, start it.
    async playSong(id) {
      if (DM.Music) DM.Music.pause();
      await App.chooseSong(id || null);
      DM.Storage.write(PLAY_KEY, { songId: state.songId });
      state.playing = true;
      setHint('');
      emit('playing');
      syncMusic();
    },
    // The scene's accent detail (the ring on the floor) takes the screen's colour.
    setAccent(hex) {
      accent(hex);
    },
  });
  App.on((what) => what === 'pose' && emit('playing'));

  // ---- Tap to select a part (Make mode) --------------------------------
  let lastMats = null;
  camera.onTap = (x, y, w, h) => {
    if (!inScene() || !lastMats) return;
    const ray = camera.ray(x, y, w, h);
    if (App.lampsOpen()) {
      App.selectLight(stage.pick(ray));
      return;
    }
    const hit = dancer().pick(ray, lastMats);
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
    else if (state.routine) pose = DM.Routines.sample(state.routine, state.beat);
    else if (state.clip) pose = DM.Takes.sample(state.clip, state.time) || DM.TestPoses.stand();
    else pose = DM.TestPoses.testDance(state.beat);
    return state.mirror ? DM.Rig.mirrorPose(pose) : pose;
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (state.covered) {
      requestAnimationFrame(frame);
      return;
    }
    camera.update(dt);
    if (state.playing && state.pose === 'dance') {
      if (musicDrives()) {
        // The music is the clock: the test dance follows its beat, a take recorded
        // to it stays in step with it.
        const mt = DM.Music.time();
        state.beat = DM.Beat.position(state.song.bpm, state.song.offset, mt).beat;
        if (clipOnSong()) {
          state.time = mt - state.clip.song.start;
          if (state.time > state.clip.duration + 0.6 || mt >= DM.Music.duration() - 0.05) {
            DM.Music.seek(state.clip.song.start);
            state.time = 0;
          }
        } else if (state.clip) {
          state.time += dt * state.speed;
          if (state.time > state.clip.duration + 0.6) state.time = 0;
        }
      } else {
        state.beat += (dt * (state.song ? state.song.bpm : state.bpm) * state.speed) / 60;
        if (state.clip) {
          state.time += dt * state.speed;
          // Loop with a short pause at the end so the start is easy to see.
          if (state.time > state.clip.duration + 0.6) state.time = 0;
        }
      }
    }

    cueLights();
    const pose = poseNow();
    const body = dancer();
    const mats = DM.Rig.worldMatrices(body.skel, body.fit(pose, dt));
    lastMats = mats;
    if (body.swing) body.swing(mats, dt);
    for (const l of layers) l.update && l.update(dt, mats);

    // The camera keeps the dancer in view as they move about the stage.
    const lightingOpen = state.mode === 'make' && DM.Editors && DM.Editors.isOpen('lighting');
    const hips = mats[skel.index.hips];
    if (DM.Cam && DM.Cam.drive([hips[12], hips[14]], dt)) {
      // a saved camera has the view (game/cam.js)
    } else if (!lightingOpen && !camera.goal) {
      camera.follow(hips[12], hips[14], dt);
    }

    const aspect = renderer.resize();
    const casters = body.casters(mats);
    const own = casters.length;
    for (const l of layers) if (l.casters) casters.push(...l.casters());
    // A game's things are spread about the stage: cover all of it.
    renderer.renderShadows(casters, casters.length === own ? around(body, mats) : null);
    renderer.begin(camera.matrices(aspect));
    const pulse = 0.5 + 0.5 * Math.sin(now / 180);
    stage.draw(state.selectedLight, pulse);
    for (const l of layers) l.draw && l.draw(renderer, pulse);

    let highlight = null;
    if (inScene() && state.selected && DM.Deck && (DM.Deck.isOpen('avatar') || DM.Deck.isOpen('dancer'))) {
      const sel = partById(state.selected);
      if (sel) highlight = new Set(App.editTargets(sel).map((p) => p.id));
    }
    let expression = null;
    if (state.face && state.face.expression && (state.pose === 'face' || state.pose === 'live')) {
      expression = state.liveMirror ? DM.Face.mirrorExpression(state.face.expression) : state.face.expression;
    }
    body.draw(mats, highlight, pulse, expression);
    requestAnimationFrame(frame);
  }

  const startMode = new URLSearchParams(location.search).get('mode');
  App.startedAs = startMode; // 'play' opens the studio on the Routine
  const startGame = new URLSearchParams(location.search).get('game');
  if (startGame) state.game = startGame;
  // Editors register in their own scripts, which load after this one.
  window.addEventListener('DOMContentLoaded', () => {
    // Play starts with the music last chosen there (the first song if never chosen).
    (async () => {
      const saved = DM.Storage.read(PLAY_KEY);
      let id = saved ? saved.songId : undefined;
      if (id === undefined && DM.Songs) id = ((await DM.Songs.list().catch(() => []))[0] || {}).id || null;
      if (id && !state.songId) await App.chooseSong(id);
      syncMusic();
    })();
    App.setMode(startMode);
    requestAnimationFrame(frame);
  });
})();
