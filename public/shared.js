// Shared by every page: artwork, sound effects, visual effects and the card renderer.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LOGO = ['M', 'A', 'F', '<i>I</i>', 'A'].map((c, i) => '<span style="--i:' + i + '">' + c + '</span>').join('');
const WIN = { town: 'Town wins', mafia: 'Mafia wins' };
const SKULL = '<svg class="sk" viewBox="0 0 100 110"><path fill="currentColor" d="M50 5C24 5 8 22 8 46c0 14 6 24 15 30v14c0 4 3 7 7 7h40c4 0 7-3 7-7V76c9-6 15-16 15-30C92 22 76 5 50 5z"/><ellipse cx="33" cy="48" rx="11" ry="13" fill="#120203"/><ellipse cx="67" cy="48" rx="11" ry="13" fill="#120203"/><path d="M50 60l-6 12h12z" fill="#120203"/><path d="M38 84v13M50 84v13M62 84v13" stroke="#120203" stroke-width="3"/><circle class="eye" cx="33" cy="50" r="4" fill="#ff2b3a"/><circle class="eye" cx="67" cy="50" r="4" fill="#ff2b3a"/></svg>';
const FEDORA = '<svg class="hat" viewBox="0 0 120 60"><path d="M26 42C27 16 39 5 51 8c5 1 7 4 9 4s4-3 9-4c12-3 24 8 25 34z" fill="#171313" stroke="#4a3f3f" stroke-width="1.5"/><path d="M26 42c12 3 56 3 68 0l-1-9c-14 3-52 3-66 0z" fill="#c1121f"/><path d="M2 43c0-7 26-4 58-4s58-3 58 4-26 11-58 11S2 50 2 43z" fill="#171313" stroke="#4a3f3f" stroke-width="1.5"/></svg>';
const KNIFE = '<svg viewBox="0 0 160 30"><path d="M0 15L100 4v22z" fill="#d3d7da"/><path d="M0 15l100 11v-11z" fill="#8e969c"/><path d="M0 15l30-3.3v6.6z" fill="#c1121f"/><rect x="100" y="0" width="7" height="30" rx="2" fill="#5a4a3a"/><rect x="107" y="7" width="48" height="16" rx="6" fill="#2a1a14"/><path d="M118 7v16M130 7v16M142 7v16" stroke="#5a4a3a" stroke-width="2"/></svg>';
const boss = (cls) => '<div class="boss ' + cls + '">' + SKULL + FEDORA + '</div>';
const EMBLEM = '<div class="skull">' + boss('drop') + '</div>';
const HOLE = '<svg viewBox="0 0 100 100"><path fill="none" stroke="#f4ecd8" stroke-width="1.5" d="M50 50L8 20M50 50L92 14M50 50L96 62M50 50L60 98M50 50L14 86M50 50L2 54M50 50L44 4M30 35L18 44M68 30L80 40M70 70L84 80"/><circle cx="50" cy="50" r="11" fill="#050304" stroke="#f4ecd8" stroke-width="2"/></svg>';
const ECG = '<svg class="ecg" viewBox="0 0 420 60"><path d="M0 30H40l8-22 10 44 8-30 6 8H110l8-22 10 44 8-30 6 8H420"/></svg>';
const xmark = (cls) => '<svg class="xmark ' + cls + '" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M10 10L90 90"/><path d="M90 10L10 90"/></svg>';
const rnd = (a, b) => a + Math.random() * (b - a);
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const buzz = (ms) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} };

async function post(path, body, headers) {
  const r = await fetch(path, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong');
  return j;
}
function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) | 0; return Math.abs(h); }
const initial = (name) => esc((Array.from(name.trim())[0] || '?').toUpperCase());
const tilt = (name) => ((hash(name) % 7) - 3) * 0.6;

// ---------- sound: all synthesised, no files ----------
let AC = null;
let muted = false;
try { muted = localStorage.getItem('mafiaMute') === '1'; } catch (e) {}
function audio() {
  if (muted) return null;
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    return AC;
  } catch (e) { return null; }
}
function tone(f, dur, type, vol, to, at) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + (at || 0), o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, vol, freq, kind, at) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + (at || 0), buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain();
  s.buffer = buf; fl.type = kind || 'lowpass'; fl.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(a.destination); s.start(t);
}
const sfx = {
  shot() { noise(.35, 1, 2200); tone(160, .3, 'square', .5, 40); },
  slash() { noise(.22, .5, 3500, 'highpass'); tone(1400, .18, 'sawtooth', .12, 300); },
  thud() { tone(95, .35, 'sine', .9, 35); },
  bell() { [[196, .5], [392, .3], [494, .18], [588, .12]].forEach((p) => tone(p[0], 3.2, 'sine', p[1], p[0] * .995)); },
  flat() { tone(880, 2.4, 'sine', .18, 0, 1.6); },
  sting() { tone(110, 1.6, 'sawtooth', .2, 52); tone(117, 1.6, 'sawtooth', .2, 55); tone(55, 1.8, 'sine', .5, 40); },
  scream() { tone(700, .5, 'sawtooth', .18, 1500); tone(733, .5, 'square', .1, 1400); },
  win() { [262, 330, 392, 523].forEach((f, i) => tone(f, .8, 'triangle', .35, 0, i * .16)); },
  doom() { [220, 208, 175, 110].forEach((f, i) => tone(f, 1.2, 'sawtooth', .2, 0, i * .4)); tone(55, 3.2, 'sine', .5, 30); },
  cock() { noise(.05, .6, 3000, 'highpass'); noise(.06, .7, 2200, 'highpass', .13); },
  tommy() { for (let i = 0; i < 7; i++) { noise(.12, .9, 2400, 'lowpass', i * .095); tone(150, .1, 'square', .35, 50, i * .095); } },
  laugh() { [190, 176, 164, 150, 138, 122].forEach((f, i) => tone(f, .17, 'sawtooth', .22, f * .8, i * .21)); },
  creak() { tone(70, 1.3, 'sawtooth', .12, 170); tone(73, 1.3, 'square', .05, 180); },
  whoosh() { noise(.5, .45, 1200, 'bandpass'); },
  whisper() { for (let i = 0; i < 5; i++) noise(.16, .16, 2600 + i * 250, 'bandpass', i * .2); },
  wind() { noise(3.5, .3, 380, 'bandpass'); tone(220, 3.2, 'sine', .04, 300); },
  noir() { [220, 262, 330, 415].forEach((f, i) => tone(f, 1.6, 'triangle', .22, 0, i * .22)); tone(110, 2.4, 'sine', .3); },
};
document.addEventListener('pointerdown', audio, { passive: true }); // browsers only allow sound after a tap
(function muteButton() {
  const b = document.createElement('button');
  b.className = 'mute';
  const paint = () => { b.textContent = muted ? 'Sound off' : 'Sound on'; };
  paint();
  b.addEventListener('click', () => {
    muted = !muted;
    try { localStorage.setItem('mafiaMute', muted ? '1' : '0'); } catch (e) {}
    paint();
    if (!muted) sfx.thud();
  });
  document.body.appendChild(b);
})();

// ---------- effects ----------
function el(cls, style, html, life, parent) {
  const d = document.createElement('div');
  d.className = cls;
  if (style) d.style.cssText = style;
  if (html) d.innerHTML = html;
  (parent || document.body).appendChild(d);
  if (life) setTimeout(() => d.remove(), life);
  return d;
}
function shake(target) {
  const m = target || document.getElementById('app');
  m.classList.remove('shake'); void m.offsetWidth; m.classList.add('shake');
}
function dim() { if (!calm) el('dim', '', '', 560); } // a quick dip to black; never a bright flash
function splatter(x, y, n) {
  if (calm) return;
  for (let i = 0; i < n; i++) {
    const a = rnd(0, 6.283), r = rnd(30, 190);
    el('blob', '--x:' + x + 'px;--y:' + y + 'px;--s:' + rnd(8, 34) + 'px;--dx:' + Math.cos(a) * r + 'px;--dy:' + (Math.sin(a) * r + rnd(0, 60)) + 'px;--st:' + rnd(1, 2.2), '', 2100);
  }
}
function hole(x, y) { el('hole', '--x:' + x + 'px;--y:' + y + 'px', HOLE, 2400); }
function slashes(n) {
  if (calm) return;
  const a = rnd(-40, 40);
  for (let i = 0; i < n; i++)
    el('slash', '--a:' + a + 'deg;--y:' + (n > 1 ? 36 + i * 13 : rnd(30, 70)) + '%;--dl:' + i * .07 + 's;--h:' + (n > 1 ? 5 : 9) + 'px', '', 1400);
}
function scare() { if (!calm) el('scare', '', boss(''), 1150); }
function hatFly() { if (!calm) el('fly', '--y:' + rnd(20, 60) + '%', FEDORA, 1100); }
// Every vote tap gets one of these at random.
const VOTE_FX = [
  (x, y) => { sfx.shot(); dim(); hole(x, y); splatter(x, y, 12); },
  (x, y) => { sfx.slash(); slashes(1); splatter(x, y, 7); },
  (x, y) => { sfx.slash(); slashes(3); },
  (x, y) => { sfx.laugh(); scare(); },
  (x, y) => { sfx.thud(); splatter(x, y, 24); },
  (x, y) => { sfx.tommy(); for (let i = 0; i < 5; i++) setTimeout(() => hole(rnd(40, innerWidth - 40), rnd(120, innerHeight - 80)), i * 95); },
  (x, y) => { sfx.whoosh(); hatFly(); splatter(x, y, 5); },
  (x, y) => { sfx.cock(); sfx.whisper(); splatter(x, y, 9); },
];
function randomFx(x, y) { VOTE_FX[Math.floor(Math.random() * VOTE_FX.length)](x, y); shake(); buzz(40); }

// Background, all silent: drifting fog, embers, a slow red pulse at the edges during votes, eyes in the dark.
(function ambience() {
  const fx = document.createElement('div');
  fx.className = 'fx';
  let h = '<div class="fog" style="--b:-8vh;--t:23s"></div><div class="fog" style="--b:34vh;--t:31s"></div>';
  for (let i = 0; i < 16; i++)
    h += '<span class="ember" style="--x:' + rnd(0, 100) + '%;--s:' + rnd(2, 5) + 'px;--d:' + rnd(7, 15) + 's;--dl:-' + rnd(0, 15) + 's;--dx:' + rnd(-70, 70) + 'px"></span>';
  fx.innerHTML = h;
  document.body.prepend(fx);
  el('vig');
  if (calm) return;
  const eyes = () => {
    if (!document.hidden) el('eyes', '--x:' + rnd(4, 80) + '%;--y:' + rnd(8, 88) + '%', '<i></i><i></i>', 3700, fx);
    setTimeout(eyes, rnd(5000, 12000));
  };
  // Silent visitors that come and go: a knife thrown across, a knife stabbing in, the boss peeking round an edge.
  const visits = [
    () => el('visit kfly', '--y:' + rnd(12, 80) + '%;--a:' + rnd(-14, 14) + 'deg', KNIFE, 1700),
    () => el('visit kstab', '--x:' + rnd(8, 78) + '%', KNIFE, 3000),
    () => el('visit peek ' + ['l', 'r', 'b'][Math.floor(Math.random() * 3)], '--p:' + rnd(15, 65) + '%', boss(''), 3400),
    () => el('visit wisp', '--x:' + rnd(8, 80) + '%;--y:' + rnd(20, 80) + '%', SKULL, 3600),
  ];
  const visit = () => {
    if (!document.hidden && !document.querySelector('.ov')) visits[Math.floor(Math.random() * visits.length)]();
    setTimeout(visit, rnd(5000, 11000));
  };
  setTimeout(visit, 3000);
  setTimeout(eyes, 4000);
})();

// Full-screen scenes play one after another, never on top of each other.
let scenes = Promise.resolve();
function scene(build) {
  scenes = scenes.then(() => new Promise((done) => {
    const o = document.createElement('div');
    const timers = [];
    let closed = false;
    const close = () => {
      if (closed) return; closed = true;
      timers.forEach(clearTimeout);
      o.classList.add('out');
      setTimeout(() => { o.remove(); done(); }, 400);
    };
    const at = (ms, fn) => timers.push(setTimeout(() => { if (!closed) fn(); }, ms));
    document.body.appendChild(o);
    o.addEventListener('click', close);
    build(o, at, close);
  }));
}
// Title card. kind: 'red' pours blood, 'gold' rains confetti. top: extra html above the title.
function overlay(big, sub, kind, life, top) {
  scene((o, at, close) => {
    o.className = 'ov ' + (kind || '');
    let h = '';
    if (kind === 'red') for (let i = 0; i < 16; i++)
      h += '<span class="pour" style="--x:' + (i * 6.5 - 2) + '%;--w:' + rnd(5, 10) + '%;--h:' + rnd(35, 100) + '%;--t:' + rnd(.7, 2.2) + 's"></span>';
    if (kind === 'gold') for (let i = 0; i < 50; i++)
      h += '<span class="conf" style="--x:' + rnd(0, 100) + '%;--c:' + ['#ffe08a', '#c8a14b', '#fff', '#ff9d3c'][i % 4] + ';--t:' + rnd(1.6, 3.4) + 's;--dl:-' + rnd(0, 3) + 's"></span>';
    o.innerHTML = h + '<div class="in">' + (top || '') + '<div class="big">' + big + '</div><div class="sub">' + sub + '</div></div>';
    at(life || 1900, close);
  });
}
// The kill: the victim's card, a shot, an X, then rain and a tolling bell.
function killScene(p, isMe) {
  scene((o, at, close) => {
    o.className = 'ov kill';
    o.innerHTML = '<div class="loom">' + boss('') + '</div><div class="in"><div class="vic">' + card({ id: p.id, name: p.name, alive: true }, { note: 'Marked' }) + '</div><div class="late"></div></div>';
    sfx.sting();
    at(650, () => sfx.cock());
    at(1100, () => {
      const v = o.querySelector('.vic'), r = v.getBoundingClientRect();
      const x = r.left + r.width * rnd(.35, .65), y = r.top + r.height * rnd(.25, .5);
      sfx.shot(); dim(); hole(x, y); splatter(x, y, 28); shake(o.querySelector('.in')); buzz([80, 40, 250]);
      v.classList.add('hit');
      v.querySelector('.mug').insertAdjacentHTML('beforeend', xmark('draw'));
    });
    at(2300, () => {
      let rain = '';
      if (!calm) for (let i = 0; i < 46; i++)
        rain += '<span class="rain" style="--x:' + rnd(0, 100) + '%;--h:' + rnd(40, 110) + 'px;--t:' + rnd(.5, 1.1) + 's;--dl:-' + rnd(0, 1) + 's"></span>';
      o.insertAdjacentHTML('afterbegin', rain);
      o.querySelector('.late').innerHTML = '<div class="big">' + (isMe ? 'You are dead' : esc(p.name) + '<br>is dead') + '</div>' +
        '<div class="sub">Rest in peace</div>' + (isMe ? ECG : '');
      sfx.bell(); sfx.wind();
      if (isMe) sfx.flat();
    });
    at(isMe ? 6800 : 5400, close);
  });
}
function winScene(w) {
  if (w === 'mafia') {
    overlay(WIN.mafia, 'Game over', 'red', 5200, EMBLEM);
    sfx.tommy(); setTimeout(sfx.laugh, 900); setTimeout(sfx.doom, 2100);
    if (!calm) for (let i = 0; i < 7; i++) setTimeout(() => hole(rnd(30, innerWidth - 30), rnd(60, innerHeight - 60)), i * 95);
  } else { overlay(WIN.town, 'Game over', 'gold', 4200); sfx.win(); setTimeout(sfx.bell, 900); }
  buzz([40, 40, 40, 40, 400]);
}
function toast(html) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = html;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3700);
}

// One suspect card; the dead become tombstones. opts: { tag, i, chosen, thunk, note, cls }
function card(p, opts) {
  const tag = opts.tag || 'div';
  return '<' + tag + ' class="card' + (p.alive ? '' : ' dead') + (opts.chosen ? ' chosen' : '') + (opts.cls ? ' ' + opts.cls : '') +
    '" style="--r:' + tilt(p.name) + 'deg;--i:' + (opts.i || 0) + '"' +
    (tag === 'button' ? ' data-act="vote" data-id="' + p.id + '"' : '') + '>' +
    (p.alive
      ? '<div class="mug">' + initial(p.name) + (opts.chosen ? xmark(opts.thunk ? 'draw' : '') : '') + '</div>'
      : '<div class="rip"><span class="crs"></span>R.I.P.</div>') +
    '<div class="nm">' + esc(p.name) + '</div>' +
    '<div class="tag">' + (opts.note || (p.alive ? 'Alive' : 'Dead')) + '</div>' +
    '</' + tag + '>';
}
// Vote counts, with voter names. Admin page only.
function resultHtml(rows) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return rows.map((r, i) =>
    '<div class="res' + (r.count === max && r.count > 0 ? ' top' : '') + '" style="--w:' + Math.round(r.count / max * 100) + '%;--i:' + i + '">' +
    '<div class="fill"></div>' +
    '<div class="who">' + esc(r.name) + (r.voters && r.voters.length ? '<div class="by">Voted by ' + r.voters.map(esc).join(', ') + '</div>' : '') + '</div>' +
    '<div class="n">' + r.count + '</div></div>').join('');
}
// Who died / came back between two states.
function changes(was, s) {
  const alive = {}, known = {};
  if (was) for (const p of was.players) { known[p.id] = true; alive[p.id] = p.alive; }
  return {
    known: known,
    killed: was ? s.players.filter((p) => !p.alive && alive[p.id]) : [],
    revived: was ? s.players.filter((p) => p.alive && alive[p.id] === false) : [],
  };
}

// Clipboard that also works on plain http (a LAN address), where navigator.clipboard is unavailable.
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
  const t = document.createElement('textarea');
  t.value = text; t.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(t); t.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) {}
  t.remove();
  return ok;
}
