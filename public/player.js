// Player page: /g/<code>. Join with a name, vote when the host opens a vote.
const GAME = location.pathname.split('/')[2];
const TOKEN_KEY = 'mafiaToken:' + GAME;
const app = document.getElementById('app');

let token = null;     // private: proves which player this browser is. Never shown to other players.
try { token = localStorage.getItem(TOKEN_KEY); } catch (e) {}
let ver = '';         // version of the state we last drew; the server replies "nothing new" when it matches
let prev = null;      // previous state, to spot what just happened
let view = '';        // which screen is showing; entrance animations play when it changes
let justVoted = false;

async function join() {
  const name = document.getElementById('name').value;
  try {
    const r = await post('/api/join', { game: GAME, name });
    token = r.token;
    try { localStorage.setItem(TOKEN_KEY, token); } catch (e) {}
    ver = ''; sfx.noir(); tick();
  } catch (e) { document.getElementById('err').textContent = e.message; shake(); buzz(120); sfx.thud(); }
}
async function vote(target, x, y) {
  const undo = prev && prev.myVotes.includes(target);
  if (undo) { sfx.thud(); shake(); } else { justVoted = target; randomFx(x, y); }
  try { await post('/api/vote', { game: GAME, token, target }); } catch (e) { justVoted = false; toast(esc(e.message)); }
  tick();
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'join') join();
  if (b.dataset.act === 'vote') vote(b.dataset.id, e.clientX, e.clientY);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'name') join(); });

function renderGone(msg) {
  view = 'gone';
  document.body.classList.remove('voting', 'ghost');
  app.className = 'enter';
  app.innerHTML = '<div class="emblem boss drop">' + SKULL + FEDORA + '</div><h1 class="title">' + LOGO + '</h1>' +
    '<div class="notice">' + esc(msg) + '<small>Check the code with your host.</small></div>' +
    '<a class="btn" style="margin-top:18px" href="/">Go to the start</a>';
}

function render(s) {
  document.body.classList.toggle('voting', !!(s.me && s.voting));
  document.body.classList.toggle('ghost', !!(s.me && !s.me.alive));
  if (!s.me) {
    prev = null;
    if (view === 'join' && document.getElementById('name')) return; // don't wipe what they're typing
    view = 'join';
    app.className = 'enter';
    app.innerHTML = '<div class="emblem boss drop">' + SKULL + FEDORA + '</div><h1 class="title">' + LOGO + '</h1><div class="tagline">Trust no one</div>' +
      '<div class="gamecode">Game<b>' + esc(s.code) + '</b></div>' +
      '<label class="field">Your name<input id="name" maxlength="20" placeholder="Type it here" autocomplete="off"></label>' +
      '<div class="err" id="err"></div><button class="btn" data-act="join">Join game</button>' +
      '<p class="hint">Lost your place? Ask the host to remove you, then join again.</p>';
    return;
  }

  // What just happened since the last update?
  const was = prev && prev.me ? prev : null;
  const ch = changes(was, s);
  if (was) {
    for (const p of ch.killed) killScene(p, p.id === s.me.id);
    for (const p of ch.revived) { toast('<b>' + esc(p.name) + '</b> is back from the dead'); sfx.win(); }
    if (!was.voting && s.voting && s.me.alive) { overlay('Vote', 'Pick ' + s.picks + (s.picks === 1 ? ' person' : ' people'), '', 2400, EMBLEM); sfx.creak(); sfx.sting(); buzz([60, 60, 60]); }
    if (s.winner && was.winner !== s.winner) winScene(s.winner);
  }

  const canVote = s.voting && s.me.alive;
  const now = canVote ? 'vote' : s.winner ? s.winner : 'wait';
  let h = '<h1 class="title sm">' + LOGO + '</h1>' +
    '<div class="nameplate">' + (s.me.alive ? 'You are' : 'You were') + '<b>' + esc(s.me.name) + '</b></div>';
  if (canVote) {
    let pips = '';
    for (let i = 0; i < s.picks; i++) pips += '<span class="pip' + (i < s.myVotes.length ? ' on' : '') + '"></span>';
    h += '<div class="notice live sticky"><span class="dot"></span>Vote for ' + s.picks + (s.picks === 1 ? ' person' : ' people') +
      '<div class="pips">' + pips + '</div>' +
      '<small>Tap a card again to undo it. ' + s.votedCount + ' of ' + s.aliveCount + ' voted.</small></div>' +
      '<h2>Who is it?</h2><div class="grid">';
    let i = 0;
    for (const p of s.players) if (p.alive) {
      const chosen = s.myVotes.includes(p.id);
      // Your own card is shown but cannot be tapped: no voting for yourself.
      if (p.id === s.me.id) h += card(p, { i: i++, note: 'You', cls: 'self' });
      else h += card(p, { tag: 'button', i: i++, chosen: chosen, thunk: justVoted === p.id, note: chosen ? 'Your vote' : 'Tap to vote' });
    }
    h += '</div>';
  } else {
    if (s.winner) h += '<div class="win ' + s.winner + '"><small>Game over</small>' + WIN[s.winner] + '</div>';
    else if (!s.me.alive) h += '<div class="notice">You are dead.<small>You can watch, but you cannot vote.</small></div>';
    if (s.voting) h += '<div class="notice live"><span class="dot"></span>Voting in progress<small>' + s.votedCount + ' of ' + s.aliveCount + ' voted.</small></div>';
    else if (s.me.alive && !s.winner) h += '<div class="notice">Waiting for the next vote.<small>Keep this page open.</small></div>';
    h += '<h2>The town</h2><div class="grid">';
    s.players.forEach((p, i) => {
      const fresh = ch.killed.includes(p);
      h += card(p, { i: i, note: p.id === s.me.id ? 'You' : '', cls: fresh ? 'killed' : (was && !ch.known[p.id] ? 'new' : '') });
    });
    h += '</div>';
  }
  app.className = (app.classList.contains('shake') ? 'shake ' : '') + (now !== view ? 'enter' : '');
  app.innerHTML = h;
  view = now; prev = s; justVoted = false;
}

async function tick() {
  try {
    const r = await fetch('/api/state?game=' + GAME + '&token=' + encodeURIComponent(token || '') + '&v=' + ver);
    if (r.status === 204) return;
    const s = await r.json();
    if (r.status === 404) { if (view !== 'gone') renderGone(s.error); clearInterval(timer); return; } // the game is over: stop asking
    if (!r.ok) return;
    ver = s.v;
    render(s);
  } catch (e) {} // offline for a moment: try again on the next tick
}
const timer = setInterval(tick, 1000);
tick();
