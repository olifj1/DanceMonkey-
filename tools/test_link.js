// Pairing codes (game/link.js): a browser's description squeezed into a short code and rebuilt.
//   node tools/test_link.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ctx = { console, TextEncoder, TextDecoder, btoa, atob, location: { href: 'https://example.org/app/play.html?mode=make' } };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'game/link.js'), 'utf8'), ctx);
const L = ctx.DM.Link;
let checks = 0;
let failures = 0;
const check = (ok, what) => {
  checks++;
  if (!ok) {
    failures++;
    console.log('FAIL', what);
  }
};
const fp = Array.from({ length: 32 }, (_, i) => ((i * 37 + 11) & 255).toString(16).toUpperCase().padStart(2, '0')).join(':');
// Like Safari: an mDNS host name, an IPv6 address, a server-reflexive address, a TCP one (left out).
const safari = `v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\na=group:BUNDLE 0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\nc=IN IP4 0.0.0.0\r
a=candidate:1 1 udp 2113937151 3f2a1b4c-1111-2222-3333-444455556666.local 54321 typ host generation 0\r
a=candidate:2 1 udp 2113939711 2a02:c7f:1234:0:abcd::1 50000 typ host generation 0\r
a=candidate:3 1 udp 1677729535 81.2.69.160 61234 typ srflx raddr 0.0.0.0 rport 0 generation 0\r
a=candidate:4 1 tcp 1518280447 192.168.1.20 9 typ host tcptype active\r
a=ice-ufrag:Ab3d\r\na=ice-pwd:z9Y8x7W6v5U4t3S2r1Q0p9o8\r\na=fingerprint:sha-256 ${fp}\r\na=setup:actpass\r\na=mid:0\r\na=sctp-port:5000\r\n`;
const code = L.pack(safari, 'offer', 0xdeadbeef);
const d = L.unpack(code);
check(d.kind === 'offer' && d.session === 0xdeadbeef, 'kind and session');
check(d.ufrag === 'Ab3d' && d.pwd === 'z9Y8x7W6v5U4t3S2r1Q0p9o8', 'ICE name and password');
check(d.fingerprint.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(':') === fp, 'fingerprint');
check(d.candidates.length === 3, `UDP addresses only (${d.candidates.length})`);
check(d.candidates[0].addr.endsWith('.local') && d.candidates[0].port === 54321, 'mDNS name kept');
check(d.candidates[1].addr === '2a02:c7f:1234:0:abcd:0:0:1', `IPv6 kept (${d.candidates[1].addr})`);
check(d.candidates[2].addr === '81.2.69.160' && d.candidates[2].type === 'srflx', 'outside address kept');
check(code.length < 220, `the code is short (${code.length} characters)`);
const rebuilt = L.sdp(d);
const again = L.pack(rebuilt, 'offer', 0xdeadbeef);
check(again === code, 'rebuilt description packs to the same code');
check(/a=setup:actpass/.test(rebuilt) && /a=mid:0/.test(rebuilt) && /webrtc-datachannel/.test(rebuilt), 'rebuilt description has what a data channel needs');
check(/a=setup:active/.test(L.sdp(L.unpack(L.pack(safari, 'answer', 1)))), 'an answer is set up active');
const url = L.url(code);
check(url === 'https://example.org/app/play.html?mode=make&pair=' + code, `link (${url})`);
check(L.codeFrom(url) === code && L.codeFrom(code) === code, 'code from a link or a bare code');
check(L.codeFrom('https://example.org/?pair=abc') === null && L.codeFrom('hello') === null, 'not a code');
let threw = false;
try {
  L.pack(safari.replace(/a=fingerprint:sha-256/, 'a=fingerprint:sha-1'), 'offer', 1);
} catch (e) {
  threw = true;
}
check(threw, 'an unknown fingerprint is refused');
console.log(failures ? `${failures} of ${checks} link checks failed` : `All ${checks} link checks passed`);
process.exit(failures ? 1 : 0);
