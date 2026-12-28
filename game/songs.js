// Songs: the ones built into the app (music/library.json, files in music/)
// and ones imported on the device (IndexedDB store 'songs').
//
// A song: { id, name, artist, bpm, offset (seconds to the first beat),
//           duration, credit, builtIn, confidence? }
// Imported songs also keep { blob, type, size, created } in the store.
// Fine-tuning a built-in song's beat saves { id, builtIn: true, bpm, offset }
// in the same store, which is laid over the library entry.
(function () {
  const DM = (window.DM = window.DM || {});
  const { tx, req } = DM.DB;

  let library = null;
  async function builtIns() {
    if (!library) {
      library = fetch('music/library.json')
        .then((r) => (r.ok ? r.json() : { songs: [] }))
        .then((j) => (j.songs || []).map((s) => Object.assign({ builtIn: true }, s)))
        .catch(() => []);
    }
    return library;
  }

  const stored = () => tx(['songs'], 'readonly', (t) => req(t.objectStore('songs').getAll())).catch(() => []);
  const strip = ({ blob, ...rest }) => rest;

  async function list() {
    const [lib, rows] = await Promise.all([builtIns(), stored()]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const out = lib.map((s) => {
      const o = byId.get(s.id);
      return o ? Object.assign({}, s, { bpm: o.bpm ?? s.bpm, offset: o.offset ?? s.offset, edited: true, came: { bpm: s.bpm, offset: s.offset } }) : s;
    });
    for (const r of rows) if (!r.builtIn) out.push(strip(r));
    return out;
  }

  async function get(id) {
    return (await list()).find((s) => s.id === id) || null;
  }

  // Where to play a song from. Imported songs get an object address that lasts
  // while the page is open.
  const urls = new Map();
  async function url(song) {
    if (song.builtIn) return song.file;
    if (urls.has(song.id)) return urls.get(song.id);
    const row = await tx(['songs'], 'readonly', (t) => req(t.objectStore('songs').get(song.id)));
    if (!row || !row.blob) throw new Error('That song’s file is missing.');
    const u = URL.createObjectURL(row.blob);
    urls.set(song.id, u);
    return u;
  }

  async function blobOf(song) {
    if (song.builtIn) {
      const r = await fetch(song.file);
      if (!r.ok) throw new Error('The song file couldn’t be loaded.');
      return r.blob();
    }
    const row = await tx(['songs'], 'readonly', (t) => req(t.objectStore('songs').get(song.id)));
    return row && row.blob;
  }

  // Decode a music file to one channel at about 22 kHz: { samples, rate, duration }.
  async function decode(blob) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('This device can’t read music files here.');
    const ctx = new AC();
    try {
      const data = await blob.arrayBuffer();
      const audio = await new Promise((resolve, reject) => {
        const p = ctx.decodeAudioData(data, resolve, reject);
        if (p && p.then) p.then(resolve, reject);
      });
      const step = Math.max(1, Math.round(audio.sampleRate / 22050));
      const n = Math.floor(audio.length / step);
      const mono = new Float32Array(n);
      for (let c = 0; c < audio.numberOfChannels; c++) {
        const ch = audio.getChannelData(c);
        for (let i = 0; i < n; i++) mono[i] += ch[i * step] / audio.numberOfChannels;
      }
      return { samples: mono, rate: audio.sampleRate / step, duration: audio.duration };
    } finally {
      if (ctx.close) ctx.close().catch(() => {});
    }
  }

  // Decode a song and find its beat. Returns { bpm, offset, confidence, duration }.
  async function analyse(blob) {
    const { samples, rate, duration } = await decode(blob);
    // Let the page update before the heavy part.
    await new Promise((r) => setTimeout(r, 30));
    const beat = DM.Beat.analyse(samples, rate);
    return Object.assign(beat, { duration });
  }

  // The loudness outline of a song, for drawing its waveform:
  // { perSecond, data } with data from 0 to 1. Kept while the page is open.
  const PEAKS_PER_SECOND = 40;
  const peakCache = new Map();
  function peaks(song) {
    const key = song.id;
    if (!peakCache.has(key)) {
      const p = (async () => {
        const { samples, rate } = await decode(await blobOf(song));
        const per = Math.max(1, Math.floor(rate / PEAKS_PER_SECOND));
        const n = Math.ceil(samples.length / per);
        const data = new Float32Array(n);
        let top = 1e-6;
        for (let i = 0; i < n; i++) {
          let m = 0;
          const end = Math.min(samples.length, (i + 1) * per);
          for (let j = i * per; j < end; j++) {
            const v = Math.abs(samples[j]);
            if (v > m) m = v;
          }
          data[i] = m;
          if (m > top) top = m;
        }
        for (let i = 0; i < n; i++) data[i] = Math.sqrt(data[i] / top); // quieter parts still show
        return { perSecond: rate / per, data };
      })();
      p.catch(() => peakCache.delete(key));
      peakCache.set(key, p);
    }
    return peakCache.get(key);
  }

  async function importFile(file) {
    const found = await analyse(file);
    const song = {
      id: `song-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name.replace(/\.[^.]+$/, '') || 'Song',
      artist: '',
      credit: '',
      bpm: found.bpm,
      offset: found.offset,
      confidence: found.confidence,
      duration: found.duration,
      created: new Date().toISOString(),
      type: file.type || 'audio/mpeg',
      size: file.size,
      blob: file,
    };
    await tx(['songs'], 'readwrite', (t) => t.objectStore('songs').put(song));
    return strip(song);
  }

  // Change a song's details: { bpm, offset } for any song; { name } for imported ones.
  async function update(id, changes) {
    const song = await get(id);
    if (!song) return null;
    if (song.builtIn) {
      const rec = { id, builtIn: true, bpm: changes.bpm ?? song.bpm, offset: changes.offset ?? song.offset };
      await tx(['songs'], 'readwrite', (t) => t.objectStore('songs').put(rec));
    } else {
      // Read, then write in a second step (older Safari ends a step that waits in between).
      const row = await tx(['songs'], 'readonly', (t) => req(t.objectStore('songs').get(id)));
      if (row) await tx(['songs'], 'readwrite', (t) => t.objectStore('songs').put(Object.assign(row, changes)));
    }
    return get(id);
  }

  // Put a built-in song's beat back to how it came.
  async function resetBuiltIn(id) {
    await tx(['songs'], 'readwrite', (t) => t.objectStore('songs').delete(id));
  }

  async function remove(id) {
    const song = await get(id);
    if (!song || song.builtIn) return;
    await tx(['songs'], 'readwrite', (t) => t.objectStore('songs').delete(id));
    if (urls.has(id)) {
      URL.revokeObjectURL(urls.get(id));
      urls.delete(id);
    }
  }

  DM.Songs = { list, get, url, blobOf, decode, analyse, peaks, importFile, update, resetBuiltIn, remove };
})();
