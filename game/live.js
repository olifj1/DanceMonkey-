// One live tracking session, shared by the Capture tab and the games:
// camera -> tracker -> the body led by the picture (game/picture-fit.js) -> smoothing -> rig pose -> standing on its
// feet (game/footing.js).
//
// DM.Live.start({ video, facing, model, smoothing, travel, onFrame, onStatus })
//   onFrame({ pose, seen, image, world, t }) (seen: from game/picture-fit.js) for each frame with someone in view,
//   or onFrame(null) when nobody is. pose.root carries the travel and jumps.
// DM.Live.stop(), DM.Live.recentre(), DM.Live.setSmoothing(level),
// DM.Live.setTravel(amount)  (0 keeps the dancer on the spot, jumps still count)
(function () {
  const DM = (window.DM = window.DM || {});

  let session = null;

  function makeSession(opts) {
    const skel = opts.skel;
    return {
      opts,
      smoother: new DM.Retarget.Smoother(opts.smoothing || 'medium'),
      retargeter: new DM.Retarget.Retargeter(skel, DM.TestPoses.stand(), { head: { camera: true } }),
      travel: new DM.Travel(), // jumps
      footing: new DM.Footing(skel, { amount: opts.travel ?? 1 }),
      fitter: null,
      recent: [], // the last few fits, for how fast the feet go
    };
  }

  function handle(s, r) {
    if (!r) {
      s.opts.onFrame(null);
      return;
    }
    const v = s.opts.video;
    const aspect = v && v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 4 / 3;
    if (!s.fitter || s.fitter.aspect !== aspect) s.fitter = new DM.PictureFit.Fitter({ aspect }); // new, or the phone was turned
    const move = s.travel.update(r.image, r.world, r.t, aspect);
    const fit = s.fitter.solve({ image: r.image, world: r.world, jump: move ? move.y : 0 });
    const seen = fit && { ...fit, pts: s.smoother.apply(fit.pts, r.t) };
    const pose = seen && s.retargeter.pose(seen.pts);
    if (!pose) {
      s.opts.onFrame({ pose: null, image: r.image, world: r.world, t: r.t });
      return;
    }
    while (s.recent.length > 1 && s.recent[1].t < r.t - 0.1) s.recent.shift();
    const before = s.recent[0];
    const speeds = DM.Footing.speeds(before && r.t - before.t < 0.4 ? before.fit : fit, fit, before ? r.t - before.t : 0);
    s.recent.push({ t: r.t, fit });
    s.footing.place(pose, seen, speeds, r.t, move ? move.y : 0);
    s.opts.onFrame({ pose, seen, image: r.image, world: r.world, t: r.t, move });
  }

  async function start(opts) {
    stop();
    const s = makeSession(opts);
    session = s;
    await DM.Tracker.start({
      video: opts.video,
      facing: opts.facing,
      model: opts.model,
      onStatus: opts.onStatus || (() => {}),
      onResult: (r) => {
        if (session === s) handle(s, r);
      },
    });
  }

  function stop() {
    session = null;
    DM.Tracker.stop();
  }

  DM.Live = {
    makeSession,
    handle,
    start,
    stop,
    isRunning: () => !!session && DM.Tracker.isRunning(),
    recentre() {
      if (session) session.footing.recentre();
    },
    setSmoothing(level) {
      if (session) session.smoother.setLevel(level);
    },
    setTravel(amount) {
      if (session) session.footing.amount = amount;
    },
  };
})();
