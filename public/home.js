// Home page: host a new game, or join one with a code.
const app = document.getElementById('app');

// The last game hosted from this browser, so the host can get back to it.
let hosting = null;
try { hosting = JSON.parse(localStorage.getItem('mafiaHosting') || 'null'); } catch (e) {}

app.className = 'enter';
app.innerHTML = '<div class="emblem boss drop">' + SKULL + FEDORA + '</div><h1 class="title">' + LOGO + '</h1><div class="tagline">Trust no one</div>' +
  '<div class="stack" style="margin-top:28px">' +
  '<button class="btn" data-act="host">Host a new game</button>' +
  (hosting ? '<a class="btn ghost" href="/host/' + esc(hosting.code) + '#' + esc(hosting.key) + '">Back to my game ' + esc(hosting.code) + '</a>' : '') +
  '</div>' +
  '<h2>Or join a game</h2>' +
  '<label class="field" style="margin-top:0">Game code<input id="code" inputmode="numeric" maxlength="6" placeholder="000000" autocomplete="off"></label>' +
  '<div class="err" id="err"></div><button class="btn gold" data-act="join">Join</button>' +
  '<p class="hint">Got a link from the host? Just tap it instead.</p>';

async function host() {
  try {
    const g = await post('/api/create');
    try { localStorage.setItem('mafiaHosting', JSON.stringify(g)); } catch (e) {}
    sfx.noir();
    location.href = '/host/' + g.code + '#' + g.key;
  } catch (e) { fail(e.message); }
}
function join() {
  const code = document.getElementById('code').value.replace(/\D/g, '');
  if (code.length < 4) return fail('Enter the game code');
  location.href = '/g/' + code;
}
function fail(msg) { document.getElementById('err').textContent = msg; shake(); buzz(120); sfx.thud(); }

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'host') host();
  if (b.dataset.act === 'join') join();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'code') join(); });
