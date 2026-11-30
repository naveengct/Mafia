// Host page: /host/<code>#<key>. The key in the link is what makes you the host; keep that link private.
const GAME = location.pathname.split('/')[2];
const KEY_STORE = 'mafiaHost:' + GAME;
const app = document.getElementById('app');

// Take the key from the link once, remember it in this browser, and clear it from the address bar.
let key = location.hash.slice(1);
try {
  if (key) {
    localStorage.setItem(KEY_STORE, key);
    localStorage.setItem('mafiaHosting', JSON.stringify({ code: GAME, key }));
  } else key = localStorage.getItem(KEY_STORE) || '';
} catch (e) {}
if (location.hash) history.replaceState(null, '', location.pathname);

let ver = '';
let view = '';
let prev = null;
let link = '';
const CONFIRM = {
  remove: 'Remove this player completely?',
  reset: 'Start a new game? This removes all players. The code and links stay the same.',
};

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act], [data-copy]');
  if (!b) return;
  if (b.dataset.copy) {
    const text = b.dataset.copy === 'host' ? location.origin + '/host/' + GAME + '#' + key : link;
    toast((await copyText(text)) ? 'Copied' : 'Could not copy. Select the link and copy it by hand.');
    return;
  }
  const act = b.dataset.act;
  if (CONFIRM[act] && !confirm(CONFIRM[act])) return;
  try { await post('/api/host/' + act, { game: GAME, target: b.dataset.id }, { 'x-host-key': key }); } catch (err) { toast(esc(err.message)); }
  tick();
});

function renderLocked(msg) {
  view = 'locked';
  document.body.classList.remove('voting');
  app.className = 'enter';
  app.innerHTML = '<div class="emblem boss drop">' + SKULL + FEDORA + '</div><h1 class="title sm">' + LOGO + '</h1>' +
    '<div class="notice" style="max-width:520px;margin-left:auto;margin-right:auto">' + esc(msg) +
    '<small>Open the host link you were given when you created the game.</small></div>' +
    '<div class="stack" style="max-width:520px;margin:18px auto 0"><a class="btn" href="/g/' + esc(GAME) + '">Join this game as a player</a>' +
    '<a class="btn ghost" href="/">Go to the start</a></div>';
}

function render(s) {
  document.body.classList.toggle('voting', s.voting);
  link = s.link;
  const ch = changes(prev, s);
  if (prev) {
    for (const p of ch.killed) killScene(p, false);
    for (const p of ch.revived) { toast('<b>' + esc(p.name) + '</b> is back from the dead'); sfx.win(); }
    if (!prev.voting && s.voting) { overlay('Vote', 'The town is choosing', '', 2400, EMBLEM); sfx.creak(); sfx.sting(); }
    if (prev.voting && !s.voting) { overlay('Votes are in', 'Only you can see them', '', 1500); sfx.thud(); }
    if (s.winner && prev.winner !== s.winner) winScene(s.winner);
  }
  const now = s.voting ? 'vote' : s.lastResult ? 'result' : 'wait';
  const invite = 'Join my Mafia game 🎩 Tap the link and type your name: ' + s.link;

  // Three columns on a monitor: controls | votes | players.
  let ctl = '<div class="ticket"><div class="lbl">Game code</div><div class="num">' + esc(s.code) + '</div>' +
    '<div class="url">' + esc(s.link) + '</div></div>' +
    '<div class="share stack"><div class="duo">' +
    '<a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(invite) + '">WhatsApp</a>' +
    '<button class="btn ghost" data-copy="player">Copy link</button></div>' +
    '<button class="btn ghost" data-copy="host">Copy my host link (keep it private)</button></div>' +
    '<div class="notice' + (s.voting ? ' live' : '') + '">' + (s.voting ? '<span class="dot"></span>Voting is open' : 'No vote running') +
    '<small>' + s.aliveCount + ' alive of ' + s.players.length + ' players</small></div>' +
    '<button class="btn" style="margin-top:16px" data-act="' + (s.voting ? 'end' : 'start') + '">' + (s.voting ? 'End vote' : 'Start vote') + '</button>';
  if (!s.voting) {
    ctl += '<h2>Announce the winner</h2>' +
      '<div class="notice' + (s.winner ? ' live' : '') + '">' + (s.winner
        ? 'Players are seeing: <b>' + WIN[s.winner] + '</b>'
        : 'Nothing announced.<small>Players only ever see what you announce here.</small>') + '</div>' +
      '<div class="duo"><button class="btn gold" data-act="announce" data-id="town">Town won</button>' +
      '<button class="btn" data-act="announce" data-id="mafia">Mafia won</button></div>' +
      (s.winner ? '<button class="btn ghost" style="margin-top:12px" data-act="announce" data-id="">Take it back</button>' : '');
  }

  let votes;
  if (s.voting) {
    votes = '<h2>Live votes · ' + s.votedCount + ' of ' + s.aliveCount + ' done</h2>' + resultHtml(s.tally) +
      (s.waitingOn.length ? '<p class="hint">Waiting on: ' + s.waitingOn.map(esc).join(', ') + '</p>' : '');
  } else if (s.lastResult) {
    votes = '<h2>Last vote · only you see this</h2>' + resultHtml(s.lastResult);
  } else {
    votes = '<h2>Votes</h2><div class="empty">No vote yet. Counts and who voted for whom will show here.</div>';
  }

  let ppl = '<h2>Players · ' + s.aliveCount + ' alive</h2>';
  for (const p of s.players) {
    ppl += '<div class="prow' + (p.alive ? '' : ' dead') + (prev && !ch.known[p.id] ? ' new' : '') + '"><div class="mini">' + initial(p.name) + '</div><div class="pn">' + esc(p.name) + '</div>' +
      (p.alive
        ? '<button class="btn sm" data-act="kill" data-id="' + p.id + '">Kill</button>'
        : '<button class="btn sm ghost" data-act="revive" data-id="' + p.id + '">Revive</button>') +
      '<button class="btn sm ghost" title="Remove from game" aria-label="Remove ' + esc(p.name) + ' from game" data-act="remove" data-id="' + p.id + '">✕</button></div>';
  }
  if (!s.players.length) ppl += '<div class="empty">No one has joined yet. Share the link.</div>';
  ppl += '<button class="btn ghost" style="margin-top:26px" data-act="reset">New game (clears all players)</button>';

  app.className = 'wide' + (app.classList.contains('shake') ? ' shake' : '') + (now !== view ? ' enter' : '');
  app.innerHTML = '<h1 class="title sm">' + LOGO + '</h1><div class="tagline">The Godfather</div>' +
    '<div class="cols"><section>' + ctl + '</section><section>' + votes + '</section><section>' + ppl + '</section></div>';
  view = now; prev = s;
}

async function tick() {
  if (!key) { if (view !== 'locked') renderLocked('You are not the host of this game.'); return; }
  try {
    const r = await fetch('/api/state?game=' + GAME + '&v=' + ver, { headers: { 'x-host-key': key } });
    if (r.status === 204) return;
    const s = await r.json();
    if (r.status === 403 || r.status === 404) { if (view !== 'locked') renderLocked(s.error); clearInterval(timer); return; } // nothing more to ask for
    if (!r.ok) return;
    ver = s.v;
    render(s);
  } catch (e) {} // offline for a moment: try again on the next tick
}
const timer = setInterval(tick, 1000);
tick();
