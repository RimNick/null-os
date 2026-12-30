/**
 * "Playing NULL" on the player's own Discord profile (0.3.65). Talks to the Discord program on this PC through its local
 * pipe, so nothing passes through a NULL server and no Discord sign-in is needed. Only sends which part of the game is open and since
 * when: never a name, a balance or an opponent. Without Discord it quietly tries again now and then.
 * Written out here instead of a package: it is one small message, and the usual package brings a full web client with it.
 */
const net = require('node:net');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const WHERE = {
  menu: { details: 'In the lobby' }, search: { details: 'Looking for a match' }, results: { details: 'Looking at the results' },
  ranked: { details: 'In a ranked match' }, match: { details: 'In a match' }, boss: { details: 'In a boss battle' }, solo: { details: 'Personal trading' }, academy: { details: 'Learning in the Academy' },
};
const RETRY_MS = 30_000, GAP_MS = 4_000, MAX_FRAME = 1 << 20;

function pipes() {
  const n = [0, 1, 2, 3];
  if (process.platform === 'win32') return n.map((i) => `\\\\?\\pipe\\discord-ipc-${i}`);
  const dir = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || '/tmp';
  return n.map((i) => path.join(dir, `discord-ipc-${i}`));
}
const frame = (op, data) => { const body = Buffer.from(JSON.stringify(data)), head = Buffer.alloc(8); head.writeInt32LE(op, 0); head.writeInt32LE(body.length, 4); return Buffer.concat([head, body]); };

function createDiscord(app, { list = pipes, retryMs = RETRY_MS, gapMs = GAP_MS } = {}) {
  let sock = null, ready = false, on = false, now = null, retry = null, soon = null, sentAt = 0;
  const push = () => {
    if (!ready || soon) return;
    soon = setTimeout(() => { // Discord takes only a few changes in 20 seconds, so quick ones are joined
      soon = null; if (!ready) return;
      sentAt = Date.now();
      sock.write(frame(1, { cmd: 'SET_ACTIVITY', nonce: randomUUID(), args: { pid: process.pid, activity: now && { ...WHERE[now.place], timestamps: { start: now.since } } } }));
    }, Math.max(0, sentAt + gapMs - Date.now()));
    soon.unref?.();
  };
  const later = () => { if (on && !retry) { retry = setTimeout(() => { retry = null; connect(); }, retryMs); retry.unref?.(); } };
  const drop = () => { ready = false; clearTimeout(soon); soon = null; if (sock) { sock.destroy(); sock = null; } };
  function connect(i = 0) {
    if (!on || sock) return;
    const all = list(); if (i >= all.length) { later(); return; }
    let buf = Buffer.alloc(0), joined = false;
    const s = sock = net.connect(all[i]);
    s.on('connect', () => { joined = true; s.write(frame(0, { v: 1, client_id: app })); });
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 8) {
        const op = buf.readInt32LE(0), len = buf.readInt32LE(4);
        if (len < 0 || len > MAX_FRAME) { s.destroy(); return; }
        if (buf.length < 8 + len) return;
        let m = null; try { m = JSON.parse(buf.subarray(8, 8 + len).toString('utf8')); } catch { /* not for us */ }
        buf = buf.subarray(8 + len);
        if (op === 3) s.write(frame(4, m)); else if (op === 2) { s.destroy(); return; } else if (m && m.evt === 'READY') { ready = true; push(); }
      }
    });
    s.on('error', () => undefined);
    s.on('close', () => { if (sock !== s) return; drop(); if (joined) later(); else connect(i + 1); });
  }
  return {
    /** Which part of the game is open. Anything unknown is ignored. */
    place(place) { if (!Object.hasOwn(WHERE, place) || now?.place === place) return; now = { place, since: Date.now() }; push(); },
    /** The player's setting. Off takes the line away from their profile at once. */
    enable(yes) { if (yes === on) return; on = yes; if (on) connect(); else { clearTimeout(retry); retry = null; drop(); } },
    connected: () => ready,
  };
}
module.exports = { createDiscord };
