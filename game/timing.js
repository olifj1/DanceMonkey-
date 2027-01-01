// Keeping a clip in time with its song.
//   const r = DM.Timing.reads(); r.add(song time, seconds since the clip began); r.start(otherwise)
//        where in the song a clip begins, from many looks at the music's clock: one look as it starts can be a tenth of a second out
//   DM.Timing.beat(take, song)     { by, sure }: how far off the beat the dancing is (seconds to add to its start), or null.
//        People go down on the beat, so it's when the hips are lowest. Only for small slips: `sure` 0 to 1
//   DM.Timing.shift(id, by)        begin that much later in its song, in every routine too
(function () {
  const DM = (window.DM = window.DM || {});
  const SURE = 0.4;
  const MOST = 0.17; // seconds: past that it may be someone who goes up on the beat

  function reads() {
    const list = [];
    return {
      add: (music, since) => music > 0.05 && list.push(music - since),
      start: (otherwise) => (list.length < 3 ? otherwise : list.sort((a, b) => a - b)[list.length >> 1]),
    };
  }

  function beat(take, song) {
    if (!song || !take.song || take.song.id !== song.id) return null;
    const n = take.times.length;
    const wide = 3 + take.bones.length * 4;
    const spb = 60 / song.bpm;
    const low = Array.from({ length: n }, (_, i) => -take.poses[i * wide + 1]);
    let [c, s, all, m] = [0, 0, 0, 0];
    const around = Math.round(spb * 30); // against how high the hips are over two beats
    for (let i = around; i < n - around; i++) {
      let mean = 0;
      for (let k = -around; k < around; k++) mean += low[i + k] / (around * 2);
      const v = low[i] - mean;
      const p = (2 * Math.PI * (take.song.start + take.times[i] - song.offset)) / spb;
      c += v * Math.cos(p);
      s += v * Math.sin(p);
      all += v * v;
      m++;
    }
    if (m < 120 || !(all > 0)) return null;
    const sure = Math.hypot(c, s) / Math.sqrt((all * m) / 2);
    const by = (-Math.atan2(s, c) / (2 * Math.PI)) * spb;
    return sure >= SURE && Math.abs(by) <= MOST ? { by, sure } : null;
  }

  async function shift(id, by) {
    const take = await DM.Takes.get(id);
    if (!take || !take.song) return null;
    take.song = { ...take.song, start: take.song.start + by };
    await DM.Takes.save(take);
    DM.Routines.retimed(take, by);
    return take;
  }

  DM.Timing = { reads, beat, shift };
})();
