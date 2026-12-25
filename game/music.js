// The music player: one song at a time, through an <audio> element so slowed
// down music keeps its pitch. Its time is the clock dances follow.
//
// DM.Music.load(song)       get a song ready (does nothing if it already is)
// DM.Music.play(from?)      start, optionally from a time (seconds); returns a promise
//                           that fails if the phone wants a tap first
// DM.Music.prime()          call inside a tap so music may start a little later (a count-in)
// DM.Music.pause(), seek(t), time(), playing(), setRate(r), song()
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
  audio.addEventListener('play', () => emit('play'));
  audio.addEventListener('pause', () => emit('pause'));
  audio.addEventListener('ended', () => emit('ended'));

  async function load(song) {
    if (!song) {
      unload();
      return;
    }
    if (current && current.id === song.id) return loading;
    current = song;
    audio.pause();
    loading = (async () => {
      audio.src = await DM.Songs.url(song);
      audio.load();
    })();
    return loading;
  }

  function unload() {
    current = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }

  async function play(from) {
    if (!current) return;
    await loading;
    if (from !== undefined) seek(from);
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
    if (primed) return;
    primed = true;
    const p = audio.play();
    if (p && p.catch) p.catch(() => {});
    audio.pause();
  }

  function seek(t) {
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
    pause: () => audio.pause(),
    seek,
    time: () => audio.currentTime || 0,
    playing: () => !!current && !audio.paused && !audio.ended,
    setRate(r) {
      audio.playbackRate = r;
    },
    setLoop(on) {
      audio.loop = !!on;
    },
    song: () => current,
    duration: () => audio.duration || (current && current.duration) || 0,
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
})();
