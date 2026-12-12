// Play's screens in the deck: Dance (what to dance, play / pause, speed,
// mirror) and Music (what to dance to).
(function () {
  const DM = window.DM;
  const App = DM.App;
  if (!App || !DM.Deck) return;
  const { el, button, iconButton, row, section, seg, empty, setText, time } = DM.UI;
  const state = App.state;

  // ---- The bar: play / pause, what's dancing and where, speed, mirror ----
  let playBtn = null;
  let posEl = null;
  let mirrorBtn = null;
  let speedSeg = null;
  function bar(barEl) {
    playBtn = iconButton(state.playing ? 'pause' : 'play', state.playing ? 'Pause' : 'Play', () => App.togglePlay(), 'btn round primary');
    playBtn.id = 'play-toggle';
    const title = el('div', 'bar-title');
    title.append(el('h2', null, danceName()));
    posEl = el('p', 'pos-label', '');
    title.append(posEl);
    speedSeg = seg([[0.5, '½×'], [0.75, '¾×'], [1, '1×']], state.speed, (v) => App.setSpeed(Number(v)), 'Speed');
    speedSeg.querySelectorAll('button').forEach((b) => (b.dataset.speed = b.dataset.v));
    mirrorBtn = iconButton('mirror', 'Mirror', () => App.setMirror(!state.mirror), 'btn icon-only' + (state.mirror ? ' on' : ''));
    mirrorBtn.id = 'mirror-toggle';
    barEl.append(playBtn, title, speedSeg, mirrorBtn);
  }
  function syncBar() {
    if (!playBtn || !playBtn.isConnected) return;
    const icon = state.playing ? 'pause' : 'play';
    if (playBtn.dataset.icon !== icon) {
      playBtn.dataset.icon = icon;
      playBtn.replaceChildren(DM.Icons.el(icon, 20));
      playBtn.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
    }
    speedSeg.set(state.speed);
    mirrorBtn.classList.toggle('on', state.mirror);
  }

  function danceName() {
    if (state.routine) return state.routine.name;
    if (state.clip) return state.clip.name;
    return 'Test dance';
  }

  // Where the dance is, written only when it changes.
  function tick() {
    requestAnimationFrame(tick);
    if (!posEl || !posEl.isConnected || state.mode !== 'play') return;
    let text;
    if (state.clip && !state.routine) text = `${time(Math.max(0, state.time))} / ${time(state.clip.duration)}`;
    else text = state.beat < 0 ? 'Getting ready' : `Bar ${Math.floor(state.beat / 4) + 1} · beat ${(Math.floor(state.beat) % 4) + 1}`;
    if (state.song) text += ` · ${state.song.name}`;
    setText(posEl, text);
  }
  requestAnimationFrame(tick);

  // ---- Dance: everything there is to dance ----
  let renders = 0;
  async function renderDances(body) {
    const my = ++renders;
    const takes = DM.Takes ? await DM.Takes.list().catch(() => []) : [];
    if (my !== renders) return;
    const routines = DM.Routines ? DM.Routines.list() : [];
    const pick = (id) => () => App.chooseDance(id);
    const list = el('div', 'list');
    if (routines.length) {
      body.append(section('Routines'));
      for (const r of routines) {
        list.append(
          row({
            icon: 'blocks',
            title: r.name,
            meta: `${r.blocks.length} move${r.blocks.length === 1 ? '' : 's'} · ${Math.ceil(DM.Routines.length(r) / 4)} bars`,
            on: state.dance === 'routine:' + r.id,
            onClick: pick('routine:' + r.id),
          })
        );
        list.lastChild.dataset.dance = 'routine:' + r.id;
      }
      body.append(list);
    }
    const takeList = el('div', 'list');
    body.append(section('Takes'));
    if (!takes.length) takeList.append(el('p', 'hint', 'Record a take in Make → Capture and it appears here.'));
    for (const t of takes) {
      const kind = t.source === 'bvh' ? 'mocap' : t.source === 'video' ? 'video' : 'live';
      takeList.append(
        row({
          icon: t.source === 'bvh' ? 'file' : t.source === 'video' ? 'film' : 'camera',
          title: t.name,
          meta: `${time(t.duration)} · ${kind}${t.songId ? ' · with music' : ''}`,
          on: state.dance === t.id,
          onClick: pick(t.id),
        })
      );
      takeList.lastChild.dataset.dance = t.id;
    }
    body.append(takeList);
    body.append(section('Practice'));
    const test = el('div', 'list');
    test.append(row({ icon: 'sparkles', title: 'Test dance', meta: 'Made up, to check the avatar and the music', on: state.dance === 'test', onClick: pick('test') }));
    body.append(test);
  }

  DM.Deck.register({
    id: 'play.dance',
    mode: 'play',
    label: 'Dance',
    icon: 'person',
    accent: '#ff5c8a',
    bar,
    render: (body) => renderDances(body),
  });

  // ---- Music ----
  async function renderMusic(body) {
    const my = ++renders;
    const songs = DM.Songs ? await DM.Songs.list().catch(() => []) : [];
    if (my !== renders) return;
    const list = el('div', 'list');
    list.append(row({ icon: 'close', title: 'No music', meta: 'Dance to the beat on its own', on: !state.songId, onClick: () => App.playSong(null) }));
    for (const s of songs) {
      list.append(
        row({
          icon: 'note',
          title: s.name,
          meta: `${s.artist ? s.artist + ' · ' : ''}${Math.round(s.bpm * 10) / 10} BPM · ${time(s.duration || 0)}`,
          on: state.songId === s.id,
          onClick: () => App.playSong(s.id),
        })
      );
    }
    body.append(list, el('p', 'hint', 'Add songs in Make → Songs.'));
  }

  DM.Deck.register({
    id: 'play.music',
    mode: 'play',
    label: 'Music',
    icon: 'notes',
    accent: '#ff9f43',
    bar,
    render: (body) => renderMusic(body),
  });

  App.on((what) => {
    if (what === 'playing') syncBar();
    if (state.mode !== 'play') return;
    if (what === 'dance' || what === 'takes' || what === 'routines' || what === 'song' || what === 'songs') DM.Deck.render();
  });
})();
