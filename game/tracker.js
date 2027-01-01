// Camera tracking with Google's MediaPipe Pose Landmarker (the body) and
// Face Landmarker (the face) — Apache 2.0, running on the device: no video
// leaves the phone.
//
// The tracker's code and model are loaded from their official hosts the first
// time; the service worker then keeps copies so it works offline. The version
// is pinned so cached copies stay valid.
//
// DM.Tracker.start({ video, facing, task, model, onResult, onStatus })
//   task 'pose' (default): onResult({ world, image, t }) for each camera frame
//     with a person in it.
//   task 'face': onResult({ face: { blend, matrix, points }, t }) — blend is
//     { expressionName: 0..1 } (eyeBlinkLeft, jawOpen, mouthSmileLeft …),
//     matrix the head's 4×4 transform (column-major), points the face's dots.
//   onResult(null) when nobody is in view. t is in seconds.
// DM.Tracker.stop()
(function () {
  const DM = (window.DM = window.DM || {});

  const VERSION = '0.10.14';
  const BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
  const MODELS = {
    lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
    full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
    heavy: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task',
  };

  const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

  let api = null;
  let fileset = null;
  const landmarkers = {}; // 'pose:lite', 'face' … -> promise of a landmarker

  async function loadApi() {
    if (api) return api;
    // The bundle's exports have been named in some versions and a default
    // object in others, so accept either, and try the package's main file too.
    let lastErr = null;
    for (const url of [`${BASE}/vision_bundle.mjs`, `${BASE}/+esm`]) {
      try {
        const mod = await import(url);
        const found = mod.PoseLandmarker ? mod : mod.default;
        if (found && found.PoseLandmarker) {
          api = found;
          break;
        }
      } catch (err) {
        lastErr = err;
      }
    }
    if (!api) throw lastErr || new Error('The tracker code did not load properly.');
    fileset = await api.FilesetResolver.forVisionTasks(`${BASE}/wasm`);
    return api;
  }

  // MediaPipe's VIDEO mode needs every timestamp a landmarker sees to be later than the
  // last one, for its whole life (not just one video): each landmarker remembers its last.
  function nextStamp(lm, wantedMs) {
    const stamp = Math.max((lm.lastStamp || 0) + 1, Math.round(wantedMs));
    lm.lastStamp = stamp;
    return stamp;
  }

  function landmarker(task, model) {
    const key = task === 'face' ? 'face' : `pose:${MODELS[model] ? model : 'lite'}`;
    if (!landmarkers[key]) {
      landmarkers[key] = (async () => {
        await loadApi();
        const make = (delegate) =>
          task === 'face'
            ? api.FaceLandmarker.createFromOptions(fileset, {
                baseOptions: { modelAssetPath: FACE_MODEL, delegate },
                runningMode: 'VIDEO',
                numFaces: 1,
                outputFaceBlendshapes: true,
                outputFacialTransformationMatrixes: true,
              })
            : api.PoseLandmarker.createFromOptions(fileset, {
                baseOptions: { modelAssetPath: MODELS[model] || MODELS.lite, delegate },
                runningMode: 'VIDEO',
                numPoses: 1,
              });
        try {
          return await make('GPU');
        } catch (err) {
          console.warn('GPU tracking unavailable, using the CPU', err);
          return await make('CPU');
        }
      })();
      landmarkers[key].catch(() => delete landmarkers[key]);
    }
    return landmarkers[key];
  }

  function forget(task, model) {
    delete landmarkers[task === 'face' ? 'face' : `pose:${MODELS[model] ? model : 'lite'}`];
  }

  // A face result -> { blend, matrix, points }, or null.
  function faceOf(res) {
    if (!res || !res.faceLandmarks || !res.faceLandmarks.length) return null;
    const blend = {};
    const cats = res.faceBlendshapes && res.faceBlendshapes[0] && res.faceBlendshapes[0].categories;
    for (const c of cats || []) blend[c.categoryName] = c.score;
    const m = res.facialTransformationMatrixes && res.facialTransformationMatrixes[0];
    return { blend, matrix: m ? Array.from(m.data || m) : null, points: res.faceLandmarks[0] };
  }

  let run = null; // { stream, video, raf, stopped }

  async function start({ video, facing = 'user', task = 'pose', model = 'lite', onResult, onStatus = () => {} }) {
    stop();
    const me = { stopped: false, video, raf: 0, stream: null };
    run = me;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('This browser can’t use the camera here.');
    }
    onStatus('Starting the camera…');
    me.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } },
    });
    if (me.stopped) return stopStream(me);
    video.srcObject = me.stream;
    video.muted = true;
    video.setAttribute('playsinline', '');
    await video.play();

    onStatus('Loading the tracker… (needs the internet the first time)');
    const lm = await landmarker(task, model);
    if (me.stopped) return;
    onStatus('Tracking');

    let lastVideoTime = -1;
    let lastStamp = 0;
    const tick = () => {
      if (me.stopped) return;
      me.raf = requestAnimationFrame(tick);
      if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;
      const stamp = nextStamp(lm, Math.max(lastStamp + 1, performance.now()));
      lastStamp = stamp;
      let res;
      try {
        res = lm.detectForVideo(video, stamp);
      } catch (err) {
        console.warn('Tracking frame failed', err);
        return;
      }
      if (task === 'face') {
        const face = faceOf(res);
        onResult(face ? { face, t: stamp / 1000 } : null);
      } else if (res && res.worldLandmarks && res.worldLandmarks.length) {
        onResult({ world: res.worldLandmarks[0], image: res.landmarks[0], t: stamp / 1000 });
      } else {
        onResult(null);
      }
    };
    me.raf = requestAnimationFrame(tick);
  }

  function stopStream(me) {
    if (me.stream) me.stream.getTracks().forEach((t) => t.stop());
    me.stream = null;
  }

  function stop() {
    if (!run) return;
    const me = run;
    run = null;
    me.stopped = true;
    cancelAnimationFrame(me.raf);
    stopStream(me);
    if (me.video) me.video.srcObject = null;
  }

  // Friendly words for camera errors.
  function explain(err) {
    const name = err && err.name;
    if (name === 'NotAllowedError') return 'The camera wasn’t allowed. Tap Start camera again and choose Allow (or allow the camera for this site in Settings).';
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found for that side. Try the other camera.';
    if (name === 'NotReadableError') return 'Another app is using the camera. Close it and try again.';
    if (/fetch|import|load|network/i.test(String(err && err.message))) return 'The tracker couldn’t be downloaded. It needs the internet the first time; after that it works offline.';
    return `Tracking couldn’t start: ${(err && err.message) || err}`;
  }

  DM.Tracker = {
    start,
    stop,
    explain,
    isRunning: () => !!run,
    // The live camera's stream (for recording video alongside tracking), or null.
    stream: () => (run && run.stream) || null,
    // A landmarker for processing a video without the camera ('pose' or 'face').
    landmarker,
    forget, // the next one asked for is made afresh
    nextStamp,
    VERSION,
    BASE,
    MODELS,
    FACE_MODEL,
  };
})();
