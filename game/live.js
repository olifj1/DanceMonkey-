// One live tracking session, shared by the Capture tab and the games:
// camera -> tracker -> smoothing -> rig pose -> moving around the stage.
//
// DM.Live.start({ video, facing, model, smoothing, travel, onFrame, onStatus })
//   onFrame({ pose, image, world, t }) for each frame with someone in view,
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
      travel: new DM.Travel({ amount: opts.travel || 1 }),
      travelAmount: opts.travel ?? 1,
    };
  }

  function handle(s, r) {
    if (!r) {
      s.opts.onFrame(null);
      return;
    }
    const pts = s.smoother.apply(DM.Retarget.convert(r.world, r.image), r.t);
    const pose = s.retargeter.pose(pts);
    if (!pose) {
      s.opts.onFrame({ pose: null, image: r.image, world: r.world, t: r.t });
      return;
    }
    const v = s.opts.video;
    const aspect = v && v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 4 / 3;
    const move = s.travel.update(r.image, r.world, r.t, aspect);
    if (move) {
      if (s.travelAmount > 0) {
        pose.root[0] += move.x;
        pose.root[2] += move.z;
      }
      pose.root[1] += move.y;
    }
    s.opts.onFrame({ pose, image: r.image, world: r.world, t: r.t, move });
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
    start,
    stop,
    isRunning: () => !!session && DM.Tracker.isRunning(),
    recentre() {
      if (session) session.travel.recentre();
    },
    setSmoothing(level) {
      if (session) session.smoother.setLevel(level);
    },
    setTravel(amount) {
      if (!session) return;
      session.travelAmount = amount;
      session.travel.amount = amount || 1;
    },
  };
})();
