// DM.Link: two phones linked directly (WebRTC data channel), set up by showing QR codes — no server.
// The Director (the phone running the studio) makes an offer, the Camera phone scans it and answers,
// the Director scans the answer. The offer and answer are squeezed into short codes (`pack` / `unpack`):
// just the parts a data-channel connection needs (ICE name and password, the DTLS fingerprint, the
// addresses), rebuilt into a full description on the other side (`sdp`).
//
//   DM.Link.host() → Promise<code>          Director: the offer code (show it as a QR, in a link)
//   DM.Link.join(code) → Promise<code>      Camera: the answer code (show it as a QR)
//   DM.Link.accept(code) → Promise          Director: the Camera's answer; the link opens
//   DM.Link.send(obj), sendBinary(buf)      messages (JSON) and raw data
//   DM.Link.on(fn)                          fn({ type: 'state', state } | { type: 'message', data } | { type: 'binary', data })
//   DM.Link.state(), role(), rtt(), close()
//   DM.Link.url(code)                       a link to open the app as the Camera with this code
//   DM.Link.codeFrom(text)                  a code from a scanned link or a bare code (or null)
//   DM.Link.pack(sdp, kind), unpack(code)   (exposed for the tests)
(function () {
  const DM = (window.DM = window.DM || {});

  const STUN = [{ urls: 'stun:stun.l.google.com:19302' }];
  const GATHER_MS = 2500;
  let pc = null;
  let channel = null;
  let state = 'none'; // none | hosting | joining | connecting | open | closed | failed
  let role = null; // 'director' | 'camera'
  let rtt = null;
  let session = 0;
  const listeners = [];
  const emit = (e) => listeners.forEach((fn) => fn(e));
  const setState = (s) => {
    if (s === state) return;
    state = s;
    emit({ type: 'state', state });
    if (DM.App) DM.App.emit('link');
  };

  // ---- Short codes ------------------------------------------------------------------------
  const b64 = {
    enc(bytes) {
      let s = '';
      for (const b of bytes) s += String.fromCharCode(b);
      return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    dec(text) {
      const s = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
      return Uint8Array.from(s, (c) => c.charCodeAt(0));
    },
  };
  // What a description needs: { kind: 'offer' | 'answer', session, ufrag, pwd, fingerprint: [32 bytes], candidates }
  function parse(sdp) {
    const get = (re) => {
      const m = sdp.match(re);
      return m ? m[1].trim() : null;
    };
    const fp = get(/a=fingerprint:sha-256 ([0-9A-Fa-f:]+)/);
    if (!fp) throw new Error('This browser’s link uses a fingerprint we don’t know.');
    const candidates = [];
    for (const m of sdp.matchAll(/a=candidate:(\S+) (\d) (\S+) (\d+) (\S+) (\d+) typ (\S+)/g)) {
      const [, , comp, proto, , addr, port, type] = m;
      if (comp !== '1' || proto.toLowerCase() !== 'udp' || (type !== 'host' && type !== 'srflx')) continue;
      if (candidates.some((c) => c.addr === addr && c.port === +port)) continue;
      candidates.push({ addr, port: +port, type });
    }
    return {
      ufrag: get(/a=ice-ufrag:(\S+)/),
      pwd: get(/a=ice-pwd:(\S+)/),
      fingerprint: fp.split(':').map((h) => parseInt(h, 16)),
      candidates,
    };
  }
  function pack(sdp, kind, sess = session) {
    const p = parse(sdp);
    const out = [1, kind === 'offer' ? 0 : 1, (sess >>> 24) & 255, (sess >>> 16) & 255, (sess >>> 8) & 255, sess & 255];
    const str = (s) => {
      const b = new TextEncoder().encode(s);
      out.push(b.length, ...b);
    };
    str(p.ufrag);
    str(p.pwd);
    out.push(...p.fingerprint);
    const cands = p.candidates.slice(0, 6);
    out.push(cands.length);
    for (const c of cands) {
      const v4 = c.addr.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
      const type = c.type === 'srflx' ? 1 : 0;
      if (v4) out.push(type | (4 << 4), ...v4.slice(1).map(Number));
      else if (/^[0-9a-f:]+$/i.test(c.addr) && c.addr.includes(':')) out.push(type | (6 << 4), ...ipv6(c.addr));
      else {
        out.push(type | (1 << 4));
        str(c.addr);
      }
      out.push((c.port >> 8) & 255, c.port & 255);
    }
    return b64.enc(out);
  }
  function ipv6(addr) {
    const [head, tail = ''] = addr.split('::');
    const h = head ? head.split(':') : [];
    const t = tail ? tail.split(':') : [];
    const parts = addr.includes('::') ? [...h, ...new Array(8 - h.length - t.length).fill('0'), ...t] : h;
    const out = [];
    for (const p of parts) {
      const v = parseInt(p || '0', 16);
      out.push((v >> 8) & 255, v & 255);
    }
    return out;
  }
  function unpack(code) {
    const b = b64.dec(code);
    let i = 0;
    if (b[i++] !== 1) throw new Error('That code is from a different version of the app.');
    const kind = b[i++] === 0 ? 'offer' : 'answer';
    const sess = ((b[i++] << 24) | (b[i++] << 16) | (b[i++] << 8) | b[i++]) >>> 0;
    const str = () => {
      const n = b[i++];
      const s = new TextDecoder().decode(b.subarray(i, i + n));
      i += n;
      return s;
    };
    const ufrag = str();
    const pwd = str();
    const fingerprint = Array.from(b.subarray(i, i + 32));
    i += 32;
    const n = b[i++];
    const candidates = [];
    for (let k = 0; k < n; k++) {
      const t = b[i++];
      const type = t & 1 ? 'srflx' : 'host';
      let addr;
      if (t >> 4 === 4) {
        addr = Array.from(b.subarray(i, i + 4)).join('.');
        i += 4;
      } else if (t >> 4 === 6) {
        const w = [];
        for (let j = 0; j < 8; j++) w.push(((b[i + j * 2] << 8) | b[i + j * 2 + 1]).toString(16));
        addr = w.join(':');
        i += 16;
      } else addr = str();
      const port = (b[i++] << 8) | b[i++];
      candidates.push({ addr, port, type });
    }
    if (i > b.length) throw new Error('That code is cut short.');
    return { kind, session: sess, ufrag, pwd, fingerprint, candidates };
  }
  // A full description from the short form.
  function sdp(d) {
    const fp = d.fingerprint.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(':');
    const lines = [
      'v=0',
      `o=- ${d.session || 1} 2 IN IP4 127.0.0.1`,
      's=-',
      't=0 0',
      'a=group:BUNDLE 0',
      'a=msid-semantic: WMS',
      'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
      'c=IN IP4 0.0.0.0',
    ];
    d.candidates.forEach((c, k) => {
      const prio = c.type === 'host' ? 2122260223 - k : 1686052607 - k;
      lines.push(`a=candidate:${k + 1} 1 udp ${prio} ${c.addr} ${c.port} typ ${c.type}${c.type === 'srflx' ? ' raddr 0.0.0.0 rport 0' : ''}`);
    });
    lines.push(
      'a=end-of-candidates',
      `a=ice-ufrag:${d.ufrag}`,
      `a=ice-pwd:${d.pwd}`,
      `a=fingerprint:sha-256 ${fp}`,
      `a=setup:${d.kind === 'offer' ? 'actpass' : 'active'}`,
      'a=mid:0',
      'a=sctp-port:5000',
      'a=max-message-size:262144'
    );
    return lines.join('\r\n') + '\r\n';
  }

  // ---- The connection -------------------------------------------------------------------------
  function fresh(newRole) {
    close(true);
    role = newRole;
    rtt = null;
    pc = new RTCPeerConnection({ iceServers: Link.iceServers });
    // Both sides make the same channel (negotiated), so neither waits for the other to open one.
    channel = pc.createDataChannel('link', { negotiated: true, id: 0, ordered: true });
    channel.binaryType = 'arraybuffer';
    channel.onopen = () => {
      setState('open');
      ping();
    };
    channel.onclose = () => state === 'open' && setState('closed');
    channel.onmessage = (e) => {
      if (typeof e.data !== 'string') return emit({ type: 'binary', data: e.data });
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch (err) {
        return;
      }
      if (msg.t === 'ping') return send({ t: 'pong', at: msg.at });
      if (msg.t === 'pong') {
        rtt = performance.now() - msg.at;
        if (DM.App) DM.App.emit('link');
        return;
      }
      emit({ type: 'message', data: msg });
    };
    pc.onconnectionstatechange = () => {
      const s = pc && pc.connectionState;
      if (s === 'failed') setState('failed');
      else if (s === 'disconnected' || s === 'closed') state === 'open' && setState('closed');
    };
    return pc;
  }
  // Wait until the addresses are gathered (or long enough).
  function gathered(conn) {
    return new Promise((ok) => {
      if (conn.iceGatheringState === 'complete') return ok();
      const done = () => {
        clearTimeout(timer);
        conn.removeEventListener('icegatheringstatechange', check);
        ok();
      };
      const check = () => conn.iceGatheringState === 'complete' && done();
      const timer = setTimeout(done, Link.gatherMs);
      conn.addEventListener('icegatheringstatechange', check);
    });
  }
  async function host() {
    const conn = fresh('director');
    session = Math.floor(Math.random() * 0xffffffff) >>> 0;
    setState('hosting');
    await conn.setLocalDescription(await conn.createOffer());
    await gathered(conn);
    return pack(conn.localDescription.sdp, 'offer');
  }
  async function join(code) {
    const offer = unpack(code);
    if (offer.kind !== 'offer') throw new Error('That’s an answer code: scan the code on the first phone instead.');
    const conn = fresh('camera');
    session = offer.session;
    setState('joining');
    await conn.setRemoteDescription({ type: 'offer', sdp: sdp(offer) });
    await conn.setLocalDescription(await conn.createAnswer());
    await gathered(conn);
    setState('connecting');
    return pack(conn.localDescription.sdp, 'answer');
  }
  async function accept(code) {
    const answer = unpack(code);
    if (answer.kind !== 'answer') throw new Error('That’s this phone’s own code: scan the other phone’s answer.');
    if (!pc || role !== 'director') throw new Error('Show the first code again and start over.');
    if (answer.session !== session) throw new Error('That answer is for an older code: scan the new one on the camera phone.');
    setState('connecting');
    await pc.setRemoteDescription({ type: 'answer', sdp: sdp(answer) });
  }
  function send(obj) {
    if (!channel || channel.readyState !== 'open') return false;
    channel.send(JSON.stringify(obj));
    return true;
  }
  function sendBinary(buf) {
    if (!channel || channel.readyState !== 'open') return false;
    channel.send(buf);
    return true;
  }
  function ping() {
    send({ t: 'ping', at: performance.now() });
  }
  function close(quiet) {
    if (channel) channel.onclose = null;
    if (pc) {
      pc.onconnectionstatechange = null;
      pc.close();
    }
    pc = null;
    channel = null;
    if (!quiet) {
      role = null;
      setState('none');
    }
  }
  const url = (code) => {
    const base = location.href.split('#')[0].split('?')[0].replace(/[^/]*$/, '');
    return `${base}play.html?mode=make&pair=${code}`;
  };
  function codeFrom(text) {
    if (!text) return null;
    const m = String(text).match(/[?&]pair=([A-Za-z0-9_-]+)/);
    const code = m ? m[1] : String(text).trim();
    if (!/^[A-Za-z0-9_-]{40,}$/.test(code)) return null;
    try {
      unpack(code);
      return code;
    } catch (err) {
      return null;
    }
  }

  const Link = {
    iceServers: STUN,
    gatherMs: GATHER_MS,
    host,
    join,
    accept,
    send,
    sendBinary,
    ping,
    close: () => close(false),
    on: (fn) => listeners.push(fn),
    state: () => state,
    role: () => role,
    rtt: () => rtt,
    url,
    codeFrom,
    pack,
    unpack,
    sdp,
    channel: () => channel,
  };
  DM.Link = Link;
})();
