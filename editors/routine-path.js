// Where the moves of a routine go, changed on the dance floor while the routine is changed: the dots of the move being looked
// at (editors/path-tool.js), kept in its block (game/block-path.js). The move itself, and other routines, stay as they are.
//   DM.RoutinePath.show(routine, block, hooks)   every frame (block null: none). hooks: { seek(beat), pause(), changed(), chose() }
//   DM.RoutinePath.section(body, routine, block, hooks)   what goes with it, in the block's page
//   DM.RoutinePath.dot()   the dot chosen: { placed } or null;   putBack() lets it go
(function () {
  const DM = window.DM;
  const App = DM.App;
  const P = DM.BlockPath;
  const { el, button, section, toggle } = DM.UI;

  let on = null; // { routine, block, model, key, hooks, source }
  const index = () => on.routine.blocks.indexOf(on.block);
  const fresh = () => (on.model = P.model(on.routine, index()));

  function change(done) {
    P.keep(on.routine, index(), on.model);
    const i = DM.PathTool.chosen();
    const b = i >= 0 ? on.model.points[i].b : null;
    DM.TravelLines.refresh();
    fresh();
    // The same dot goes on being the one chosen: one put close to a usual one takes its place.
    const now = on.model.points.findIndex((p) => b !== null && Math.abs(p.b - b) < 1e-3);
    if (now !== i) DM.PathTool.choose(now);
    look();
    if (done) on.hooks.changed();
    on.hooks.chose();
  }
  // The dancer stands at the dot.
  function look() {
    const p = on.model.points[DM.PathTool.chosen()];
    if (!p) return;
    const { beat, beats } = on.block;
    on.hooks.seek(beat + Math.min(beats - 0.001, on.model.beatAt(p.b)));
  }

  function show(routine, block, hooks) {
    const i = block ? routine.blocks.indexOf(block) : -1;
    if (i < 0 || !P.can(routine, i)) {
      if (on) DM.PathTool.edit(null);
      on = null;
      return;
    }
    if (!on || on.block !== block || on.routine !== routine) {
      on = { routine, block, hooks };
      const mine = on;
      on.source = {
        shape: () => mine.model,
        get beats() {
          return mine.model.beats;
        },
        get colour() {
          return (DM.Routines.info(mine.block) || {}).colour || '#38bdf8';
        },
        filmed: (b) => mine.model.filmed(b),
        line: (b) => mine.model.line(b),
        path: (b) => mine.model.path(b),
        fixed: (n) => n === 0 && !mine.model.startMoves,
        change,
        facing: (b) => mine.model.facing(mine.model.beatAt(b)),
        turn(b, by, done) {
          P.setTrack(mine.block, 'turns', DM.CurveTrack.nudge(P.track(mine.block, 'turns'), mine.block.beats, mine.model.beatAt(b), by));
          fresh();
          DM.TravelLines.refresh();
          look();
          if (done) hooks.changed();
        },
        holds: true,
        chose(n) {
          if (n >= 0) {
            hooks.pause();
            look();
          }
          hooks.chose();
        },
      };
      on.key = '';
    }
    if (backRow && backRow.block === block && backRow.r.hidden === P.changed(block)) backRow.r.hidden = !P.changed(block);
    // Something else changed it: another length, a move before it, another flip.
    const place = DM.Routines.places(routine)[i];
    const key = `${place.from}|${place.yaw}|${block.beats}|${block.moveId}|${!!block.mirror}|${place.shaped ? place.shaped.key : ''}|${JSON.stringify(block.path || 0)}`;
    if (key !== on.key && !DM.PathTool.busy()) {
      on.key = key;
      const many = on.model && on.model.points.length;
      fresh();
      if (many && many !== on.model.points.length && DM.PathTool.chosen() >= on.model.points.length) DM.PathTool.choose(-1);
    }
    DM.PathTool.edit(on.source);
  }

  function dot() {
    const p = on && on.model.points[DM.PathTool.chosen()];
    if (!p) return null;
    const start = p.b < 1e-6 && index() > 0; // it's where the one before ends
    const last = start && on.routine.blocks[index() - 1].path;
    return { placed: start ? !!last && (last.points || []).some((x) => x.k === 1) : !p.free && !p.loose };
  }
  function putBack() {
    if (!dot()) return;
    P.letGo(on.routine, index(), on.model, DM.PathTool.chosen());
    DM.PathTool.choose(-1);
    fresh();
    DM.TravelLines.refresh();
    on.hooks.changed();
    on.hooks.chose();
  }

  let backRow = null;
  let open = 'turns';
  function part(body, routine, block, hooks) {
    const { changed } = hooks;
    body.append(section('Path'));
    if (!P.can(routine, routine.blocks.indexOf(block))) {
      body.append(el('p', 'hint', 'To change where this move goes, let it carry on from the one before (above).'));
      return;
    }
    const path = block.path || {};
    body.append(
      el('p', 'hint', 'Tap a big dot on the floor, then drag it. A dot you place stays there; the rest goes along. The arrow at the chosen one turns the dancer. It’s just for this routine.'),
      toggle('Turn with the path', !!path.along, (v) => {
        P.set(block, { along: v });
        changed();
      }),
      toggle('Keep the feet on the floor', path.feet !== false, (v) => {
        P.set(block, { feet: v });
        changed();
      })
    );
    // Turning and speed along it, one at a time.
    const slot = el('div', 'maker-slot');
    const hint = el('p', 'hint');
    const showTrack = (kind) => {
      open = kind;
      hint.textContent = DM.CurveTrack.KINDS[kind].hint;
      slot.replaceChildren(DM.CurveTrack.make({
        kind,
        beats: () => block.beats,
        list: () => P.track(block, kind),
        set(list, done) {
          P.setTrack(block, kind, list);
          DM.TravelLines.refresh();
          if (done) changed();
        },
        head: () => ((b) => (b >= 0 && b <= block.beats ? b : null))(App.state.beat - block.beat),
        scrub: (b) => hooks.seek(block.beat + Math.min(block.beats - 0.001, b)),
        look: (b) => !App.state.playing && hooks.seek(block.beat + Math.min(block.beats - 0.001, b)),
      }).el);
    };
    const tabs = DM.UI.seg([['turns', 'Rotation'], ['speeds', 'Speed']], open, showTrack, 'Track');
    tabs.id = 'block-tracks';
    body.append(tabs, slot, hint);
    showTrack(open);
    {
      const r = el('div', 'btn-row');
      r.hidden = !P.changed(block);
      backRow = { r, block }; // shown as soon as there is something to go back from
      r.append(button('Back to how the move goes', 'btn', () => {
        P.clear(block);
        DM.PathTool.choose(-1);
        changed();
        DM.Sheet.render();
      }, 'refresh'));
      body.append(r);
    }
  }

  DM.RoutinePath = { show, section: part, dot, putBack, state: () => on };
})();
