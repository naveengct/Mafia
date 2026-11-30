// Mafia — a voting companion for the party game.
// One server hosts many games. Each game has a code, a private host key, and a player link to share.
// No dependencies: `node server.js`, then open http://localhost:4321
const http = require('http');
const os = require('os');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 4321;
// Set PUBLIC_URL (e.g. https://mafia.example.com) when deployed, so share links point at the right address.
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const TRUST_PROXY = process.env.TRUST_PROXY === '1'; // behind a reverse proxy: trust X-Forwarded-For / -Proto

const PICKS = 2; // how many people each player votes for
const MAX_PLAYERS = 60; // per game
const MAX_GAMES = 5000;
const IDLE_MS = 24 * 60 * 60 * 1000; // games untouched for a day are deleted
const JOINS_PER_MINUTE = 40; // per IP, covers creating and joining games
const MISSES_PER_MINUTE = 30; // per IP, wrong game codes and wrong keys; past this, guessing is locked out for the rest of the minute

// ---------- games ----------
// game: { code, key, players: [{ id, token, name, alive }], votes: { voterId: [targetId] }, voting, lastResult, winner, v, active }
const games = new Map();
const SAVE_FILE = path.join(DATA_DIR, 'games.json');

try {
  for (const g of JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8'))) games.set(g.code, g);
} catch {}

let saveTimer = null;
function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SAVE_FILE + '.tmp', JSON.stringify([...games.values()]));
    fs.renameSync(SAVE_FILE + '.tmp', SAVE_FILE); // rename is atomic: a crash never leaves half a file
  } catch (e) {
    console.error('Could not save games (they stay in memory until restart):', e.message);
  }
}
// Call after every change: bumps the version clients poll against, and saves shortly after.
function changed(g) {
  g.v++;
  g.active = Date.now();
  if (!saveTimer) saveTimer = setTimeout(saveNow, 500);
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { saveNow(); process.exit(0); });

setInterval(() => {
  const cutoff = Date.now() - IDLE_MS;
  let gone = 0;
  for (const g of games.values()) if (g.active < cutoff) { games.delete(g.code); gone++; }
  if (gone) saveNow();
}, 10 * 60 * 1000).unref();

function newGame() {
  let code;
  do code = String(crypto.randomInt(100000, 1000000)); while (games.has(code));
  const g = { code, key: crypto.randomBytes(18).toString('base64url'), players: [], votes: {}, voting: false, lastResult: null, winner: null, v: 0, active: 0 };
  games.set(code, g);
  changed(g);
  return g;
}

const byId = (g, id) => g.players.find((p) => p.id === id);
// A player's id is public: everyone at the table sees it. Their token is private, and is what proves who they are.
const byToken = (g, token) => (typeof token === 'string' && token && g.players.find((p) => p.token === token)) || null;
const newToken = () => crypto.randomBytes(16).toString('base64url');
// You cannot vote for yourself, so with few players left there may be fewer than PICKS people to choose from.
const picksFor = (aliveCount) => Math.max(0, Math.min(PICKS, aliveCount - 1));
// Has this player used all their picks?
const done = (g, id, aliveCount) => (g.votes[id] || []).length >= picksFor(aliveCount);

function tally(g) {
  const rows = g.players.filter((p) => p.alive).map((p) => ({ id: p.id, name: p.name, count: 0, voters: [] }));
  for (const [voterId, targets] of Object.entries(g.votes)) {
    const voter = byId(g, voterId);
    for (const targetId of targets) {
      const row = rows.find((r) => r.id === targetId);
      if (row && voter) {
        row.count++;
        row.voters.push(voter.name);
      }
    }
  }
  return rows.sort((a, b) => b.count - a.count);
}

// What one client is allowed to see. Vote counts and who voted for whom go to the host only.
// Someone who has not joined (and is not the host) learns only that the game exists.
function view(g, isHost, me, base) {
  if (!isHost && !me) return { v: g.v, code: g.code, me: null };
  const id = me ? me.id : '';
  const alive = g.players.filter((p) => p.alive);
  const s = {
    v: g.v,
    code: g.code,
    me: me ? { id: me.id, name: me.name, alive: me.alive } : null,
    players: g.players.map((p) => ({ id: p.id, name: p.name, alive: p.alive })),
    voting: g.voting,
    picks: picksFor(alive.length),
    myVotes: g.votes[id] || [],
    votedCount: alive.filter((p) => done(g, p.id, alive.length)).length,
    aliveCount: alive.length,
    winner: g.winner,
  };
  if (isHost) {
    s.link = base + '/g/' + g.code;
    s.lastResult = g.lastResult;
    s.tally = tally(g);
    s.waitingOn = alive.filter((p) => !done(g, p.id, alive.length)).map((p) => p.name);
  }
  return s;
}

// Actions return an error string, or a result object / nothing on success.
const playerActions = new Map(Object.entries({
  join(g, { name }) {
    name = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 20);
    if (!name) return 'Enter a name';
    // A name belongs to whoever joined with it first. Typing someone's name does not make you them.
    const existing = g.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (existing && existing.token) return 'That name is taken. If it is yours, ask the host to remove you, then join again.';
    if (existing) return { token: (existing.token = newToken()) }; // saved before players had tokens: first to return claims it
    if (g.players.length >= MAX_PLAYERS) return 'This game is full';
    const p = { id: crypto.randomUUID(), token: newToken(), name, alive: true };
    g.players.push(p);
    return { token: p.token };
  },
  vote(g, { token, target }) {
    const me = byToken(g, token);
    const id = me && me.id;
    const t = byId(g, target);
    if (!g.voting) return 'Voting is closed';
    if (!me || !me.alive) return 'You cannot vote';
    if (!t || !t.alive) return 'Invalid choice';
    if (target === id) return 'You cannot vote for yourself';
    // Tap again to un-pick. Picking a third drops your oldest pick.
    const mine = g.votes[id] || [];
    if (mine.includes(target)) g.votes[id] = mine.filter((x) => x !== target);
    else g.votes[id] = [...mine, target].slice(-PICKS);
  },
}));

function kill(g, { target }) {
  const p = byId(g, target);
  if (!p) return;
  p.alive = false;
  delete g.votes[target];
  for (const v of Object.keys(g.votes)) g.votes[v] = g.votes[v].filter((x) => x !== target);
}
const hostActions = new Map(Object.entries({
  start(g) {
    g.votes = {};
    g.lastResult = null;
    g.winner = null;
    g.voting = true;
  },
  end(g) {
    if (g.voting) g.lastResult = tally(g).map(({ name, count, voters }) => ({ name, count, voters }));
    g.voting = false;
    g.votes = {};
  },
  announce(g, { target }) {
    g.winner = target === 'town' || target === 'mafia' ? target : null;
  },
  kill,
  revive(g, { target }) {
    const p = byId(g, target);
    if (p) p.alive = true;
  },
  remove(g, { target }) {
    kill(g, { target });
    g.players = g.players.filter((p) => p.id !== target);
  },
  // Same code and links, empty table.
  reset(g) {
    g.players = [];
    g.votes = {};
    g.voting = false;
    g.lastResult = null;
    g.winner = null;
  },
}));

const isHostKey = (g, key) => {
  const a = Buffer.from(String(key || '')), b = Buffer.from(g.key);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

// ---------- http ----------
const lanIp = () => {
  const nets = os.networkInterfaces();
  const v4 = (list) => list.filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
  // Prefer Wi-Fi/Ethernet (en0, en1, eth0, wlan0...) over virtual adapters.
  const real = v4(Object.keys(nets).filter((k) => /^(en|eth|wl)/.test(k)).flatMap((k) => nets[k]));
  return real[0] || v4(Object.values(nets).flat())[0] || 'localhost';
};
// The address players should use. On the host's own computer "localhost" is useless to phones, so swap in the LAN address.
function baseUrl(req) {
  if (PUBLIC_URL) return PUBLIC_URL;
  const host = req.headers.host || 'localhost:' + PORT;
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host)) return 'http://' + lanIp() + ':' + PORT;
  const proto = (TRUST_PROXY && req.headers['x-forwarded-proto']) || 'http';
  return String(proto).split(',')[0] + '://' + host;
}
const clientIp = (req) => (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress;

const hits = new Map(); // ip -> { n, reset }
function allow(req) {
  const ip = clientIp(req), now = Date.now();
  let h = hits.get(ip);
  if (!h || h.reset < now) hits.set(ip, (h = { n: 0, reset: now + 60000 }));
  return ++h.n <= JOINS_PER_MINUTE;
}
// Guessing game codes: every wrong code or wrong key counts as a miss. Too many, and that address gets no answers
// about games it is not already part of. Players and hosts in a real game are never affected.
const misses = new Map(); // ip -> { n, reset }
const missed = (req) => {
  const ip = clientIp(req), now = Date.now();
  let h = misses.get(ip);
  if (!h || h.reset < now) misses.set(ip, (h = { n: 0, reset: now + 60000 }));
  h.n++;
};
const guessing = (req) => { const h = misses.get(clientIp(req)); return !!h && h.reset >= Date.now() && h.n > MISSES_PER_MINUTE; };
setInterval(() => {
  const now = Date.now();
  for (const m of [hits, misses]) for (const [ip, h] of m) if (h.reset < now) m.delete(ip);
}, 60000).unref();

const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const ASSETS = new Set(['/style.css', '/shared.js', '/home.js', '/player.js', '/host.js', '/favicon.svg']);
function sendFile(res, name) {
  fs.readFile(path.join(PUBLIC, name), (err, data) => {
    if (err) return send(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(name)], 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}
function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(body === undefined ? '' : JSON.stringify(body));
}
function readJson(req, cb) {
  let raw = '';
  req.on('data', (c) => { raw += c; if (raw.length > 10000) req.destroy(); });
  req.on('end', () => {
    let body = null;
    try { body = JSON.parse(raw || '{}'); } catch {}
    cb(body && typeof body === 'object' ? body : {});
  });
}
const TOO_MANY = { error: 'Too many tries. Wait a minute.' };
const NO_GAME = { error: 'This game does not exist or has ended' };

function get(req, res, url) {
  const p = url.pathname;
  if (p === '/') return sendFile(res, 'home.html');
  if (p === '/admin') { res.writeHead(302, { Location: '/' }); return res.end(); } // old address, from before each game had its own host link
  if (/^\/g\/\d{4,6}$/.test(p)) return sendFile(res, 'player.html');
  if (/^\/host\/\d{4,6}$/.test(p)) return sendFile(res, 'host.html');
  if (ASSETS.has(p)) return sendFile(res, p.slice(1));
  if (p === '/healthz') return send(res, 200, { ok: true, games: games.size });
  if (p === '/favicon.ico') { res.writeHead(302, { Location: '/favicon.svg' }); return res.end(); }
  if (p === '/api/state') {
    const g = games.get(url.searchParams.get('game'));
    const key = req.headers['x-host-key'];
    const isHost = !!g && key !== undefined && isHostKey(g, key);
    const me = g ? byToken(g, url.searchParams.get('token')) : null;
    if (!isHost && !me && guessing(req)) return send(res, 429, TOO_MANY);
    if (!g) { missed(req); return send(res, 404, NO_GAME); }
    if (key !== undefined && !isHost) { missed(req); return send(res, 403, { error: 'Not the host of this game' }); }
    // Nothing new since the version the client already has: an empty reply keeps polling cheap.
    if (url.searchParams.get('v') === String(g.v)) return send(res, 204);
    return send(res, 200, view(g, isHost, me, baseUrl(req)));
  }
  send(res, 404, { error: 'Not found' });
}

function post(req, res, url, body) {
  const p = url.pathname;
  if (p === '/api/create') {
    if (!allow(req)) return send(res, 429, TOO_MANY);
    if (games.size >= MAX_GAMES) return send(res, 503, { error: 'The server is full. Try again later.' });
    const g = newGame();
    return send(res, 200, { code: g.code, key: g.key });
  }
  const asHost = p.startsWith('/api/host/');
  const act = asHost ? hostActions.get(p.slice(10)) : p.startsWith('/api/') ? playerActions.get(p.slice(5)) : null;
  if (!act) return send(res, 404, { error: 'Not found' });
  if (p === '/api/join' && !allow(req)) return send(res, 429, TOO_MANY);
  const g = games.get(String(body.game));
  const isHost = !!g && asHost && isHostKey(g, req.headers['x-host-key']);
  if (!isHost && !(g && byToken(g, body.token)) && guessing(req)) return send(res, 429, TOO_MANY);
  if (!g) { missed(req); return send(res, 404, NO_GAME); }
  if (asHost && !isHost) { missed(req); return send(res, 403, { error: 'Not the host of this game' }); }
  const out = act(g, body);
  if (typeof out === 'string') return send(res, 400, { error: out });
  changed(g);
  send(res, 200, out || { ok: true });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET') return get(req, res, url);
  if (req.method === 'POST') return readJson(req, (body) => post(req, res, url, body));
  send(res, 405, { error: 'Method not allowed' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('\nMafia is running. Keep this window open.\n');
  console.log(`  On this computer:   http://localhost:${PORT}`);
  console.log(`  On the same Wi-Fi:  ${PUBLIC_URL || 'http://' + lanIp() + ':' + PORT}`);
  console.log(`  Games in progress:  ${games.size}\n`);
});
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Mafia may already be running.` : e.message);
  process.exit(1);
});
