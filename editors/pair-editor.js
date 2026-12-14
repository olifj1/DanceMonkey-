// DM.Pair: the sheet for linking two phones (DM.Link) by QR codes.
//   Director: shows its code → scans the Camera phone's answer → linked.
//   Camera:   scans the Director's code (or opens its link from the Camera app) → shows its answer → linked.
// Copy / paste of the codes is there too, for when scanning won't work.
//   DM.Pair.open()               the sheet (choose a role, or the link's state)
//   DM.Pair.open('camera', code) be the camera for this code (a scanned link opens the app like this)
(function () {
  const DM = (window.DM = window.DM || {});
  const App = DM.App;
  const { el, button, row, section } = DM.UI;

  let step = 'choose'; // choose | offer | scan-answer | scan-offer | answer | linked
  let code = ''; // the code this phone shows
  let message = '';
  let busy = false;
  let stopScan = null;
  let body = null;

  const linked = () => DM.Link.state() === 'open';
  const btnRow = (items) => {
    const r = el('div', 'btn-row');
    r.append(...items);
    return r;
  };

  function scanOff() {
    if (stopScan) stopScan();
    stopScan = null;
  }
  function go(next) {
    scanOff();
    step = next;
    message = '';
    draw();
  }
  function fail(err) {
    busy = false;
    message = err && err.message ? err.message : String(err);
    draw();
  }

  function qrCanvas(text) {
    const qr = DM.QR.encode(text, { ecl: 'L' });
    const box = el('div', 'pair-qr');
    const c = el('canvas');
    // As big as fits in the sheet without scrolling (the deck is short in portrait).
    const w = (body && body.clientWidth) || 300;
    const h = (body && body.clientHeight) || 300;
    const side = Math.max(150, Math.min(w - 48, h - 64, 360));
    const px = Math.max(2, Math.floor(side / (qr.size + 2)));
    DM.QR.draw(c, qr, { px, quiet: 1 });
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', 'Pairing code');
    box.append(c);
    return box;
  }
  function scanner(onText, prompt) {
    const box = el('div', 'pair-scan');
    const video = el('video');
    video.setAttribute('playsinline', '');
    video.muted = true;
    box.append(video, el('div', 'pair-scan-frame'));
    const hint = el('p', 'hint', prompt);
    let done = false;
    DM.QRScan.start(video, (text) => {
      if (done) return;
      const found = DM.Link.codeFrom(text);
      if (!found) return;
      done = true;
      scanOff();
      onText(found);
    })
      .then((stop) => {
        if (step.startsWith('scan')) stopScan = stop;
        else stop();
      })
      .catch((err) => fail(new Error(`The camera couldn’t start (${err.message || err}). You can paste the code instead.`)));
    return [box, hint];
  }
  // Paste a code (from Messages, AirDrop…): a box and a button.
  function paste(label, use) {
    const wrap = el('div', 'pair-paste');
    const input = el('input');
    input.type = 'text';
    input.placeholder = 'Paste the code or link';
    input.autocomplete = 'off';
    input.className = 'pair-paste-input';
    const go = button(label, 'btn', () => {
      const found = DM.Link.codeFrom(input.value);
      if (!found) return fail(new Error('That doesn’t look like a pairing code.'));
      use(found);
    }, 'check');
    wrap.append(input, go);
    return wrap;
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      message = 'Copied.';
    } catch (err) {
      message = 'Couldn’t copy here; long-press the code box to copy it.';
    }
    draw();
  }

  // ---- The steps -----------------------------------------------------------------------------
  async function startDirector() {
    if (DM.CaptureEditor) DM.CaptureEditor.stopCamera();
    busy = true;
    step = 'offer';
    message = 'Making a code…';
    draw();
    try {
      code = await DM.Link.host();
      busy = false;
      message = '';
      draw();
    } catch (err) {
      fail(err);
    }
  }
  async function useAnswer(answer) {
    busy = true;
    message = 'Linking…';
    step = 'offer';
    draw();
    try {
      await DM.Link.accept(answer);
      busy = false;
    } catch (err) {
      fail(err);
    }
  }
  async function useOffer(offer) {
    if (DM.CaptureEditor) DM.CaptureEditor.stopCamera();
    busy = true;
    step = 'answer';
    message = 'Making the answer…';
    draw();
    try {
      code = await DM.Link.join(offer);
      busy = false;
      message = '';
      draw();
    } catch (err) {
      fail(err);
    }
  }

  function draw() {
    if (!body || !DM.Sheet.isOpen('pair')) return;
    body.replaceChildren();
    const status = el('p', 'pair-status' + (message ? '' : ' empty'), message);
    if (linked() && step !== 'linked') step = 'linked';
    if (step === 'choose') {
      body.append(
        el('p', 'hint', 'Film from two sides at once: one phone runs the studio (the director), the other is a camera. Both need the same Wi-Fi.'),
        row({ icon: 'qr', title: 'Use another phone as a camera', meta: 'This phone is the director: it shows a code', onClick: startDirector }),
        row({ icon: 'scan', title: 'Be the camera for another phone', meta: 'Scan the code on the director phone', onClick: () => go('scan-offer') })
      );
    } else if (step === 'offer') {
      if (code && !busy) {
        const link = DM.Link.url(code);
        body.append(qrCanvas(link));
        body.append(el('p', 'pair-step', '1. On the camera phone, open Dance Monkey → Capture → settings → Two phones → Be the camera, and scan this. (The iPhone Camera app can scan it too.)'));
        body.append(el('p', 'pair-step', '2. It then shows its own code: scan that here.'));
        const scan = button('Scan its answer', 'btn primary', () => go('scan-answer'), 'scan');
        scan.id = 'pair-scan-answer';
        const cp = button('Copy link', 'btn', () => copy(link), 'copy');
        body.append(btnRow([scan, cp]));
        body.append(section('Or paste its answer'), paste('Link', useAnswer));
      }
    } else if (step === 'scan-answer') {
      body.append(...scanner(useAnswer, 'Point this phone at the code on the camera phone.'));
      body.append(btnRow([button('Show my code again', 'btn', () => go('offer'), 'qr')]));
    } else if (step === 'scan-offer') {
      body.append(...scanner(useOffer, 'Point this phone at the code on the director phone.'));
      body.append(section('Or paste its link'), paste('Use', useOffer));
    } else if (step === 'answer') {
      if (code && !busy) {
        body.append(qrCanvas(code));
        body.append(el('p', 'pair-step', 'Now let the director phone scan this (Scan its answer).'));
        body.append(btnRow([button('Copy code', 'btn', () => copy(code), 'copy')]));
        body.append(el('p', 'hint', 'This phone stays waiting until they link.'));
      }
    } else if (step === 'linked') {
      const rtt = DM.Link.rtt();
      body.append(
        row({
          icon: 'link',
          title: DM.Link.role() === 'director' ? 'Linked to the camera phone' : 'Linked to the director phone',
          meta: rtt === null ? 'Checking the link…' : `Messages take ${Math.round(rtt)} ms there and back`,
          on: true,
        })
      );
      if (DM.Link.role() === 'camera') {
        // This phone films: its preview, and what it's doing.
        const box = el('div', 'duo-box');
        box.append(DM.Duo.cameraView());
        body.append(el('p', 'pair-step duo-state', DM.Duo.status() || 'Starting the camera…'), box);
        body.append(el('p', 'hint', 'Stand this phone where it sees the whole dancer from the side or the front corner. Keep this screen open.'));
      } else {
        if (DM.Duo.status()) body.append(el('p', 'pair-step duo-state', DM.Duo.status()));
        body.append(...sheetSection());
      }
      const test = button('Check again', 'btn', () => DM.Link.ping(), 'refresh');
      const off = button('Unlink', 'btn', () => {
        DM.Link.close();
        go('choose');
      }, 'close');
      off.id = 'pair-unlink';
      body.append(btnRow([test, off]));
    }
    if (DM.Link.state() === 'failed') message = 'The phones couldn’t reach each other. Are they on the same Wi-Fi? Start again from the director.';
    status.textContent = message;
    status.classList.toggle('empty', !message);
    body.append(status);
  }

  // Director: where the cameras are, from the printed sheet (game/calibrate.js).
  let finding = null; // { stream } while looking
  function sheetSection() {
    const out = [section('Where the cameras are')];
    const cal = DM.Duo.calibration();
    if (cal)
      out.push(
        row({
          icon: 'target',
          title: 'Cameras found with the sheet',
          meta: `${cal.distance.toFixed(1)} m apart, looking ${Math.round(cal.angle)}° apart. Find it again if a phone moves.`,
          on: true,
        })
      );
    out.push(el('p', 'hint', 'For the best two-camera dances: print the sheet at actual size, hold it up at chest height where the dancer will be, facing between the two phones (each within about 3 m), and tap Find the sheet. Without it, the dancer’s body is used instead (less exact).'));
    if (finding) {
      const box = el('div', 'duo-box');
      box.append(finding.video);
      out.push(box);
    }
    const print = button('Print the sheet', 'btn', () => window.open('calibration-sheet.html', '_blank'), 'file');
    const find = button(finding ? 'Looking…' : 'Find the sheet', 'btn primary', () => findSheet(), 'target');
    find.id = 'find-sheet';
    find.disabled = !!finding;
    out.push(btnRow([find, print]));
    return out;
  }
  async function findSheet() {
    if (finding) return;
    if (DM.CaptureEditor) DM.CaptureEditor.stopCamera();
    const video = el('video');
    video.setAttribute('playsinline', '');
    video.muted = true;
    finding = { video, stream: null };
    draw();
    try {
      const facing = DM.CaptureEditor ? DM.CaptureEditor.facing() : 'user';
      // Big pictures (the sheet is small from a few metres), 4:3 like Capture's camera.
      finding.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, aspectRatio: { ideal: 4 / 3 } }, audio: false });
      video.srcObject = finding.stream;
      await video.play().catch(() => {});
      await DM.Duo.findSheet(video);
    } catch (err) {
      message = `Couldn’t look for the sheet: ${err.message || err}`;
    }
    if (finding.stream) finding.stream.getTracks().forEach((t) => t.stop());
    finding = null;
    draw();
  }

  function open(as, withCode) {
    if (as === 'camera' && withCode) {
      step = 'answer';
      code = '';
    } else if (!linked()) step = 'choose';
    message = '';
    DM.Sheet.open({
      id: 'pair',
      title: 'Two phones',
      sub: 'Link a second phone as a camera',
      icon: 'phone',
      render(b) {
        body = b;
        draw();
      },
      onClose: () => {
        scanOff();
        body = null;
      },
    });
    if (as === 'camera' && withCode) useOffer(withCode);
  }

  App.on((what) => {
    if (what === 'duo') {
      // Only the status line changes: update it without rebuilding (keeps the preview playing).
      const line = body && body.querySelector('.duo-state');
      if (line) line.textContent = DM.Duo.status();
      return;
    }
    if (what !== 'link') return;
    if (DM.Link.state() === 'open' && step !== 'linked') message = '';
    draw();
  });

  // Opened from a scanned link: be the camera for that code.
  const fromUrl = new URLSearchParams(location.search).get('pair');
  if (fromUrl) {
    const url = new URL(location.href);
    url.searchParams.delete('pair');
    history.replaceState(null, '', url.toString());
    setTimeout(() => {
      DM.Editors.open('capture');
      open('camera', fromUrl);
    }, 300);
  }

  DM.Pair = { open, step: () => step, code: () => code };
})();
