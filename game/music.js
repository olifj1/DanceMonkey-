// The music player: one song at a time, through an <audio> element so slowed
// down music keeps its pitch. Its time is the clock dances follow.
//
// DM.Music.load(song)       get a song ready (does nothing if it already is)
// DM.Music.play(from?)      start, optionally from a time (seconds); returns a promise
//                           that fails if the phone wants a tap first
// DM.Music.prime()          call inside a tap so music may start a little later (a count-in)
// DM.Music.pause(), seek(t), time(), playing(), setRate(r), song()
// DM.Music.setRange(from, to)   repeat this part (seconds) without a gap; setRange() for none. Call it from the tap that
//                           turns it on. looping(): it is doing that now. Until it is ready, or on a phone that can't,
//                           the music just plays on: whoever set the range then seeks back at its end.
// DM.Music.on(fn)           fn('play' | 'pause' | 'ended' | 'blocked')
(function () {
  const DM = (window.DM = window.DM || {});

  const audio = new Audio();
  audio.preload = 'auto';
  audio.setAttribute('playsinline', '');
  audio.preservesPitch = true;
  audio.webkitPreservesPitch = true;
  audio.mozPreservesPitch = true;

  let current = null;
  let loading = null;
  const listeners = new Set();
  const emit = (what) => listeners.forEach((fn) => fn(what));
  // What happened lately, for Dev → Sound log: kept while the app is open, as the dev menu is another page.
  const LOG = 'dancemonkey.sound.v1';
  function note(what) {
    try {
      const l = JSON.parse(sessionStorage.getItem(LOG) || '[]').slice(-39);
      l.push(`${new Date().toTimeString().slice(0, 8)} ${what}${ctx ? ` (${ctx.state})` : ''}`);
      sessionStorage.setItem(LOG, JSON.stringify(l));
    } catch (err) {
      /* no log then */
    }
  }
  audio.addEventListener('play', () => emit('play'));
  audio.addEventListener('pause', () => !src && audio.paused && emit('pause')); // not when the exact loop takes over. It's told late: by then it may be playing again
  audio.addEventListener('ended', () => emit('ended'));

  // ---- A part repeated exactly -------------------------------------------------------
  // An <audio> element can only be told to jump back once its end has gone by, and takes a moment to do it. So a
  // repeated part is played from memory (Web Audio) instead, where going round is exact to the sample. The song's
  // time is then worked out from the sound's own clock.
  let ctx = null;
  let range = null; // { from, to } in seconds
  let whole = null; // the song decoded, while there is a range: { id, sound: a promise of an AudioBuffer }
  let ready = null; // the part, ready to go: { from, to, rate, buffer }
  let src = null; // playing it: { node, gain, part, t0 (the clock's time at the part's start) }
  let job = 0; // the latest preparing; older ones give up
  let wait = 0;
  let gaveUp = false; // the phone stopped the exact loop: the ordinary player does it, until there is no range

  // In a tap: the phone only lets sound start from one.
  function wake() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    session('playback'); // before there is any sound: changing it while something plays can stop that
    if (!ctx) {
      try {
        ctx = new AC();
      } catch (err) {
        return;
      }
      // The phone took the sound away.
      ctx.addEventListener('statechange', () => {
        if (src && ctx.state !== 'running') drop('taken away');
      });
    }
    // It takes a moment to wake: the music may have begun without it.
    if (ctx.state !== 'running') ctx.resume().then(() => playing() && !src && start(time())).catch(() => {});
  }
  document.addEventListener('click', () => range && wake(), true);

  // The exact loop stopped by itself. The music goes on with the ordinary player; if the app isn't being looked at (a call,
  // another app), that is a pause.
  function drop(why) {
    note(`loop ${why}`);
    if (performance.now() - src.began < 3000) gaveUp = true;
    const on = !document.hidden;
    toElement(on);
    if (!on) emit('pause');
  }

  // Heard like other music with the phone's silent switch on (where the phone knows this setting).
  function session(type) {
    try {
      if (navigator.audioSession && navigator.audioSession.type !== type) navigator.audioSession.type = type;
    } catch (err) {
      /* fine without */
    }
  }

  function setRange(from, to) {
    const want = from === undefined || !(to - from > 0.1) ? null : { from, to };
    if (want ? range && range.from === from && range.to === to : !range) return;
    range = want;
    if (!range) {
      job += 1;
      clearTimeout(wait);
      ready = null;
      whole = null;
      gaveUp = false;
      if (src) toElement(true);
      setTimeout(() => {
        if (range) return;
        if (ctx) ctx.suspend().catch(() => {}); // at rest until it's needed again
        session('auto');
      }, 100);
      return;
    }
    wake();
    prepare();
  }

  // Get the part ready; its ends may still be moving under a finger, so wait for them to rest.
  function prepare() {
    const mine = (job += 1);
    clearTimeout(wait);
    if (!range || !current || !ctx) return;
    wait = setTimeout(async () => {
      const song = current;
      const { from, to } = range;
      const rate = audio.playbackRate;
      const isOld = () => mine !== job;
      try {
        if (!whole || whole.id !== song.id) {
          whole = { id: song.id, sound: (async () => {
            const data = await (await DM.Songs.blobOf(song)).arrayBuffer();
            return new Promise((resolve, reject) => {
              const p = ctx.decodeAudioData(data, resolve, reject);
              if (p && p.catch) p.catch(reject);
            });
          })() };
        }
        const sound = await whole.sound;
        if (isOld()) return;
        const channels = [];
        for (let c = 0; c < sound.numberOfChannels; c++) channels.push(sound.getChannelData(c));
        let part = DM.LoopSound.cut(channels, sound.sampleRate, from, to);
        if (rate !== 1) part = await DM.LoopSound.stretch(part, sound.sampleRate, rate, isOld);
        if (!part || isOld()) return;
        const buffer = ctx.createBuffer(part.length, part[0].length, sound.sampleRate);
        part.forEach((ch, c) => buffer.getChannelData(c).set(ch));
        ready = { from, to, rate, buffer };
        const t = time();
        if (playing() && t >= from && t < to) start(t);
        else if (src) toElement(true); // the part moved away from what's playing
      } catch (err) {
        if (isOld()) return;
        whole = null;
        console.warn('Loop', err);
      }
    }, src || ready ? 150 : 0);
  }

  // Ready for the range and the speed as they are now, and allowed to sound.
  const canLoop = (t) => !!(!gaveUp && range && ready && ctx && ctx.state === 'running' && ready.from === range.from && ready.to === range.to
    && ready.rate === audio.playbackRate && t >= range.from - 0.005 && t < range.to);

  function stopSrc() {
    if (!src) return;
    const { node, gain } = src;
    src = null;
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.002); // no click
    try {
      node.stop(ctx.currentTime + 0.02);
    } catch (err) {
      /* already stopped */
    }
  }

  // The exact loop from song time t. False: not now.
  function start(t) {
    if (!canLoop(t)) return false;
    stopSrc();
    const node = ctx.createBufferSource();
    node.buffer = ready.buffer;
    node.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(1, ctx.currentTime, 0.001);
    node.connect(gain);
    gain.connect(ctx.destination);
    const offset = (Math.max(0, t - ready.from) / (ready.to - ready.from)) * node.buffer.duration;
    node.start(0, offset);
    src = { node, gain, part: ready, t0: ctx.currentTime - offset, at: ctx.currentTime, first: Math.max(t, ready.from), began: performance.now() };
    note('loop started');
    // A phone can say it is playing while its clock stands still.
    const mine = src;
    setTimeout(() => src === mine && ctx.currentTime - mine.at < 0.1 && drop('stood still'), 400);
    if (!audio.paused) audio.pause();
    return true;
  }

  // Back to the ordinary player, from where the loop is.
  function toElement(on) {
    const t = time();
    stopSrc();
    seekTo(t);
    if (on) audio.play().catch(() => {
      note('player blocked');
      emit('blocked');
    });
  }

  // Where the song is. In the loop: what is being heard, a little behind the sound's own clock.
  function time() {
    if (!src) return audio.currentTime || 0;
    const { part, t0, at, first } = src;
    const heard = ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
    if (heard <= at) return first;
    const long = part.buffer.duration;
    return part.from + (((heard - t0) % long) / long) * (part.to - part.from);
  }
  const playing = () => !!current && (!!src || (!audio.paused && !audio.ended));

  function pause() {
    if (!src) {
      audio.pause();
      return;
    }
    toElement(false);
    emit('pause');
  }

  async function load(song) {
    if (!song) {
      unload();
      return;
    }
    if (current && current.id === song.id) return loading;
    if (src) toElement(false);
    ready = null;
    whole = null;
    current = song;
    audio.pause();
    loading = (async () => {
      audio.src = await DM.Songs.url(song);
      audio.load();
    })();
    prepare();
    return loading;
  }

  function unload() {
    if (src) toElement(false);
    job += 1;
    ready = null;
    whole = null;
    current = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }

  async function play(from) {
    if (!current) return;
    await loading;
    if (from !== undefined) seek(from);
    if (src) return;
    if (start(audio.currentTime || 0)) {
      emit('play');
      return;
    }
    try {
      await audio.play();
    } catch (err) {
      emit('blocked');
      throw err;
    }
  }

  // Call straight from a tap: the phone then lets music start a moment later too
  // (after a count-in), not only from inside a tap.
  let primed = false;
  function prime() {
    if (range) wake();
    if (primed) return;
    primed = true;
    const p = audio.play();
    if (p && p.catch) p.catch(() => {});
    audio.pause();
  }

  function seek(t) {
    const to = Math.max(0, t);
    if (playing() && start(to)) return;
    if (src) {
      // Out of the part: the ordinary player, from there.
      toElement(false);
      seekTo(to);
      audio.play().catch(() => emit('blocked'));
      return;
    }
    seekTo(to);
  }
  function seekTo(t) {
    try {
      audio.currentTime = Math.max(0, t);
    } catch (err) {
      /* not ready yet: it starts from the beginning */
    }
  }

  DM.Music = {
    load,
    unload,
    play,
    prime,
    pause,
    setRange,
    looping: () => !!src,
    seek,
    time,
    playing,
    setRate(r) {
      if (audio.playbackRate === r) return;
      if (src) toElement(true); // at the new speed at once; the exact loop takes over again when it's ready
      audio.playbackRate = r;
      prepare();
    },
    setLoop(on) {
      audio.loop = !!on;
    },
    log: () => JSON.parse(sessionStorage.getItem(LOG) || '[]'),
    song: () => current,
    duration: () => audio.duration || (current && current.duration) || 0,
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
})();
