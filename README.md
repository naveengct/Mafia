# Mafia

A voting companion for the party game Mafia (also known as Werewolf). One person hosts, shares a link, and everyone else joins and votes from their phone. The host kills players, sees who voted for whom, and announces the winner.

It does not deal roles or run the night phase. It handles the part that is awkward with a big group: collecting votes and keeping track of who is still alive.

No dependencies and no build step. It is one Node.js server and a folder of static files.

## Run it

You need [Node.js](https://nodejs.org) 18 or newer.

```
node server.js
```

Then open http://localhost:4321.

Anyone on the same Wi-Fi can join through the address the server prints, for example `http://192.168.1.20:4321`.

## How a game works

1. The host opens the site and presses **Host a new game**. They get a six-digit game code, a player link, and a private host link.
2. The host shares the player link. The **WhatsApp** button opens WhatsApp with the invitation ready to send; **Copy link** works for anything else.
3. Players tap the link and type a name. That is all they need.
4. The host presses **Start vote**. Each player picks two people, and cannot pick themselves. The host watches the votes come in, with names.
5. The host presses **End vote**, then **Kill** next to whoever is out.
6. When the game is over the host presses **Town won** or **Mafia won**. That announcement is the only result players are shown; vote counts stay with the host.

Things worth knowing:

- **The host link is the key to the game.** Whoever has it can run the game. The browser that created the game remembers it, and **Copy my host link** lets the host move to another device.
- A name belongs to whoever joined with it first. A player who loses their page (new phone, cleared browser) asks the host to remove them, then joins again.
- Guessing game codes gets an address locked out for a minute after 30 wrong tries, and a code on its own shows nothing about a game until you join it.
- A game is deleted after 24 hours without activity.

## Put it on the internet

Run it on any host that can run a Node.js process or a container, and set `PUBLIC_URL` so share links point at your address.

```
PUBLIC_URL=https://mafia.example.com node server.js
```

With Docker:

```
docker build -t mafia .
docker run -p 4321:4321 -v mafia-data:/data -e PUBLIC_URL=https://mafia.example.com mafia
```

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `4321` | Port to listen on. |
| `PUBLIC_URL` | none | Public address of the site, used in share links. Without it, links use the address the host's browser used. |
| `DATA_DIR` | `./data` | Where games are saved, so a restart does not lose them. |
| `TRUST_PROXY` | off | Set to `1` behind a reverse proxy, so rate limits use the visitor's real address and links use `https`. |

`GET /healthz` returns `{"ok":true,"games":N}` for uptime checks.

Serve it over HTTPS when it is public. The host key travels in a request header, and without HTTPS anyone on the network path can read it.

## Limits

- **One server process.** Games live in memory and are saved to one JSON file. That is fine for thousands of games on one machine, but you cannot run several copies behind a load balancer; they would not see each other's games. Sharing state (Redis, a database) would be the change to make first.
- Pages ask the server for news once a second. An unchanged game answers with an empty reply, so idle games cost very little.
- Up to 60 players per game and 5,000 games at once. Creating and joining games is limited to 40 a minute per address. All of these are constants at the top of `server.js`.
- Names are not protected. Anyone with the player link can rejoin as an existing player by typing that name. That is deliberate, so people can recover from a dead phone, and it suits a game among friends.

## Layout

```
server.js          the whole server: games, rules, HTTP
public/
  home.html/.js    start page: host a game or join one
  player.html/.js  the player's page, /g/<code>
  host.html/.js    the host's page, /host/<code>
  shared.js        artwork, sounds, effects, card rendering
  style.css        all styling and animation
```

The rules live in `playerActions` and `hostActions` in `server.js`. `view()` decides what each side is allowed to see. Sounds are synthesised in the browser, so there are no audio files.

## Contributing

Issues and pull requests are welcome. Please keep it dependency-free and keep the effects easy on the eyes: nothing bright or strobing, and sound only in response to something happening.

## Licence

MIT. See [LICENSE](LICENSE).
