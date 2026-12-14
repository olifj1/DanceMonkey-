// DM.QRScan: read QR codes from the back camera, a few times a second.
//   const stop = await DM.QRScan.start(videoEl, (text) => …)   stop() turns the camera off
// Frames are shrunk to at most 480 px before reading (fast enough on a phone, big enough for
// a code filling a third of the picture). `DM.QRScan.fromCanvas(canvas)` reads a canvas (tests).
(function () {
  const DM = (window.DM = window.DM || {});
  const MAX = 480;
  const EVERY_MS = 150;

  function readCanvas(canvas) {
    const g = canvas.getContext('2d', { willReadFrequently: true });
    const img = g.getImageData(0, 0, canvas.width, canvas.height);
    return DM.QRRead.decode(DM.QRRead.gray(img));
  }

  async function start(video, onText, { facing = 'environment' } = {}) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('This browser can’t use the camera.');
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    video.setAttribute('playsinline', '');
    video.muted = true;
    video.srcObject = stream;
    await video.play().catch(() => {});
    const canvas = document.createElement('canvas');
    let stopped = false;
    let last = 0;
    let raf = 0;
    const tick = (now) => {
      if (stopped) return;
      raf = requestAnimationFrame(tick);
      if (now - last < EVERY_MS || !video.videoWidth) return;
      last = now;
      const k = Math.min(1, MAX / Math.max(video.videoWidth, video.videoHeight));
      const w = Math.round(video.videoWidth * k);
      const h = Math.round(video.videoHeight * k);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const g = canvas.getContext('2d', { willReadFrequently: true });
      g.drawImage(video, 0, 0, w, h);
      let res = null;
      try {
        res = DM.QRRead.decode(DM.QRRead.gray(g.getImageData(0, 0, w, h)));
      } catch (err) {
        res = null;
      }
      if (res && res.text) onText(res.text);
    };
    raf = requestAnimationFrame(tick);
    return function stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    };
  }

  DM.QRScan = { start, fromCanvas: readCanvas };
})();
