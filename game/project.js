// The active project: the routine being worked on and its song. Every screen
// follows it — the Routine shows it, Capture records to its song (and tags
// takes with its id), Songs shows its song first.
//
//   DM.Project.active()        the routine (a project is a routine; see game/routines.js)
//   DM.Project.id()            its id (or null)
//   DM.Project.song()          a promise of its song (or null)
//   DM.Project.open(id)        make another project active (event 'project')
//   DM.Project.setSong(id)     change the active project's song (event 'project')
//   DM.Project.create(name), duplicate(id), remove(id)
//   DM.Project.cursor          { beat, loop: { on, from, to } | null }: where the Routine's playhead
//                              and loop are, so Capture can record from there (kept in memory)
//   DM.Project.range({ mode, bars })   what to record, in beats: { from, to } — 'free' from the bar
//                              of the playhead (to = null); 'clip' the loop (bars 'loop' with the
//                              loop on) or that many bars from the playhead's bar
//   DM.Project.times(range, song)  in song seconds: { start, stop, countFrom } (a bar of count-in)
(function () {
  const DM = (window.DM = window.DM || {});
  const emit = (what) => DM.App && DM.App.emit(what);

  const Project = {
    cursor: { beat: 0, loop: null },
    range({ mode = 'free', bars = 4 } = {}, cursor = Project.cursor) {
      const bar = Math.max(0, Math.floor((cursor.beat || 0) / 4 + 1e-6) * 4);
      if (mode !== 'clip') return { from: bar, to: null };
      const loop = cursor.loop;
      if (loop && loop.on && loop.to > loop.from && (bars === 'loop' || !bars)) return { from: loop.from, to: loop.to };
      const n = Number(bars) > 0 ? Number(bars) : 4;
      return { from: bar, to: bar + n * 4 };
    },
    times(range, song) {
      const spb = 60 / song.bpm;
      const start = (song.offset || 0) + range.from * spb;
      return { start, stop: range.to === null ? null : (song.offset || 0) + range.to * spb, countFrom: Math.max(0, start - 4 * spb) };
    },
    active: () => (DM.Routines ? DM.Routines.current() : null),
    id() {
      const p = Project.active();
      return p ? p.id : null;
    },
    async song() {
      const p = Project.active();
      if (!p || !p.songId || !DM.Songs) return null;
      return DM.Songs.get(p.songId);
    },
    open(id) {
      if (!DM.Routines.get(id) || Project.id() === id) return;
      DM.Routines.setCurrent(id);
      Project.cursor = { beat: 0, loop: null };
      emit('project');
    },
    setSong(songId) {
      const p = Project.active();
      if (!p || p.songId === (songId || null)) return;
      p.songId = songId || null;
      DM.Routines.save();
      emit('routines');
      emit('project');
    },
    create(name, songId) {
      const r = DM.Routines.create(name, songId);
      DM.Routines.setCurrent(r.id);
      Project.cursor = { beat: 0, loop: null };
      emit('routines');
      emit('project');
      return r;
    },
    duplicate(id) {
      const r = DM.Routines.duplicate(id);
      if (!r) return null;
      DM.Routines.setCurrent(r.id);
      emit('routines');
      emit('project');
      return r;
    },
    remove(id) {
      DM.Routines.remove(id);
      emit('routines');
      emit('project');
    },
  };
  DM.Project = Project;
})();
