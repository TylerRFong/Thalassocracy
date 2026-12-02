# Thalassocracy

A browser prototype of **Thalassocracy**, the turn-based colonial trading game described in
[Thalassocracy.md](Thalassocracy.md). Gather goods, charter colonies, form alliances, and be the
first captain to 15 victory points.

You can play it three ways, all in the browser:

| Mode | Who runs the game | Needs |
| --- | --- | --- |
| **On this device** | Your tab | Nothing. Play against bots, or pass-and-play with friends on one screen. |
| **Peer-to-peer** | The host's tab; others connect to it directly over WebRTC | A static web host (or `npm run dev`). A public signaling server introduces the players. |
| **Dedicated server** | A Node.js server | `npm start` on a machine everyone can reach. |

Bots can fill empty seats in every mode.

## Quick start

Requires Node.js 22.18 or newer (the server runs TypeScript directly).

```sh
npm install
npm run dev        # http://localhost:5173: every mode works, including the game server
```

To play with others on your network, run `npm run dev -- --host` and share the "Network" address.

### Production

```sh
npm run build      # builds the client into dist/
npm start          # serves dist/ and game rooms on port 8080 (PORT=... to change)
```

The server also exposes `GET /healthz`. For peer-to-peer only, you don't need the server at all:
upload `dist/` to any static host (GitHub Pages, Netlify, itch.io, etc.).

### Other scripts

| Command | What it does |
| --- | --- |
| `npm test` | Unit, simulation, room and WebSocket-server tests (Vitest) |
| `npm run typecheck` | TypeScript, no emit |
| `npm run simulate` | Bot-vs-bot balance report. Options: `-- --games 500 --players 2,3 --check` |
| `npm run check` | Typecheck, test and build in one go |

## How it works

```
                 ┌──────────────── src/engine (pure, deterministic rules) ────────────────┐
                 │  createGame · validateAction · applyAction · viewFor · chooseBotAction │
                 └────────────────────────────────────▲───────────────────────────────────┘
                                                      │
                          ┌───────────────── src/net/room.ts ─────────────────┐
                          │ Room: lobby, seats, bots, chat, the authoritative │
                          │ GameState, and a filtered view per participant    │
                          └──────▲────────────────▲─────────────────▲─────────┘
               in the same tab   │      WebSocket │          WebRTC │ (PeerJS)
            ┌────────────────────┴──┐  ┌──────────┴─────────┐  ┌────┴───────────────────┐
            │ local game / P2P host │  │ server/ (Node, ws) │  │ P2P host's browser tab │
            │ LoopbackTransport     │  │ WebSocketTransport │  │ PeerClientTransport    │
            └───────────────────────┘  └────────────────────┘  └────────────────────────┘
                                   ▲ each client is a Session (src/net/session.ts) ▲
                                   └────────────── React UI (src/client) ───────────┘
```

- **One rules engine everywhere.** `applyAction(state, playerId, action)` is a pure function with a
  seeded RNG stored in the state, so games are reproducible (the seed is shown at game end). The UI
  calls the same validation functions to grey out illegal moves, but the host always re-validates.
- **One authoritative `Room` for every mode.** The Node server, a P2P host's tab and a local game all
  run the same class. Only the transport differs. Clients send intents and receive snapshots.
- **Hidden information stays hidden.** Clients never receive the decks or RNG state, and colonies
  reserved blind are sent as face-down cards to everyone but their owner. Bots play from the same
  filtered view, so they can't cheat either.
- **Resilience.** Clients reconnect automatically and reclaim their seat with a secret token (a page
  reload works too). If a player leaves mid-game, a bot takes over their colonies. The host can also
  hand a disconnected player's seat to a bot, and the player can take it back on return.
- **P2P signaling.** WebRTC needs a short introduction between browsers. By default that's the free
  public PeerJS server. To self-host one, run `npx peerjs --port 9000` and enter its address under
  *Play online → Advanced*. Game traffic always flows directly between browsers, using PeerJS's
  default STUN/TURN servers when NAT gets in the way.

### Project layout

```
src/engine/   rules: types, rules.ts (all the numbers), generate.ts (colonies & alliances),
              game.ts (actions), view.ts (hidden info), bot.ts (AI), simulate.ts
src/net/      protocol.ts, room.ts, transport.ts (loopback + WebSocket), p2p.ts (PeerJS), session.ts
src/client/   React UI: App.tsx, connect.ts, components/, styles.css
server/       gameServer.ts (attaches to any http.Server; also used by `npm run dev`), index.ts
scripts/      simulate.ts
tests/        engine, simulation, room and server tests
```

## Rules as implemented

Everything in the design doc is implemented. **A turn is exactly one action:** take goods (up to 3
different, or 2 of one good whose supply is full), take 1 gold and reserve a colony, or purchase a
colony, or pass. **The token limit is 10, gold included.** If taking tokens would put you over, you
return tokens of your choice to the supply to get back down to 10. This applies to the gold from
reserving too. **Every colony costs at least 2 of one good** (`minLargestCost`), so no price is a flat
1-1-1. This only affects level I; higher levels always cost more than they have kinds of goods.

Where the doc is silent or ambiguous, the prototype makes the choice below. Every number lives in
[src/engine/rules.ts](src/engine/rules.ts), and the assumptions are grouped in `ASSUMPTIONS` so
they're easy to change.

| Question the doc leaves open | Prototype's answer |
| --- | --- |
| How many colonies are in each level's deck? | Endless: colonies are generated as needed, so rows always refill (`deckSize: null`; set a number for finite decks). Each batch has one colony per good, keeping goods balanced. |
| How do a colony's VP relate to its cost? | A difficulty score: total cost, plus 0.5 for each token by which the largest single good exceeds an even spread. The level's VP range is split into equal-width difficulty bands, so the same price always gives the same VP. See `vpForCost` in [generate.ts](src/engine/generate.ts). |
| Can a colony cost 13 of a single good? | No single good costs more than 8 (`maxCostPerGood`), so 1-good level III colonies cost exactly 8. |
| Can a colony cost its own good? | Yes; goods in the cost are drawn at random. |
| Which tokens can be returned when going over 10? | Any you hold, including gold and the ones just taken, but exactly enough to get back to 10. |
| Can you take nothing? | Yes, as a **Pass** ("up to 3 tokens" allows zero). It's there for when nothing else is possible or wanted. |
| Can you reserve when no gold is left? | No. Gold and reserving are one action, as the doc couples them ("if they already have 3 [reserved] colonies, they cannot obtain another gold token"). |
| Are blind reservations secret? | Yes, from opponents, until bought or until the game ends. |
| What if one purchase completes two alliances? | You form both. Alliances are checked after every purchase. |
| "Prestige points" at game end | Treated as victory points. |
| What if nobody can (or will) do anything? | If every player passes in a row, nothing can change, so the game is scored as it stands. Taking tokens and returning the very same ones counts as a pass here. This never happened in simulation. |

## What the simulations say about the design

`npm run simulate -- --games 500` plays bot-vs-bot games. The bot is a greedy one-turn lookahead
player: it beats a random player 100% of the time, but it isn't an expert, so treat these as
signals for playtesting rather than proof.

| | 2 players | 3 players | 4 players |
| --- | --- | --- | --- |
| Rounds per game | 22.8 | 22.0 | 21.6 |
| Colonies per player at the end | 10.6 | 10.5 | 10.5 |
| Wins by seat (1st, 2nd, ...) | 47% / 53% | 35% / 34% / 31% | 29% / 27% / 23% / 21% |
| Alliances formed (of those available) | 13% | 16% | 22% |
| Purchases of level I / II / III | 44% / 47% / 9% | 47% / 46% / 8% | 50% / 43% / 7% |
| Turns that return tokens | 2.4% | 2.1% | 2.1% |
| Ties decided by fewest colonies | 5% | 7% | 9% |

Things worth a look in playtesting:

1. **Alliances are uncommon.** Players reach 15 VP with about 10–11 colonies spread over five
   goods, while an alliance needs 8–9 colonies in 2–3 specific goods. More players means more
   alliances on the table, so more get formed (13% in 2-player, 22% in 4-player), but a bot built to
   chase them won only 9% of its games. Cheaper alliances (e.g. 3×2 or 2×3), or a higher VP target,
   would make them a real strategy.
2. **Reserving is a minor tool.** It gives one gold for a whole turn, versus three goods. A bot that
   never reserves does about as well as the standard bot (46% of games), while an eager reserver
   wins only 22%. Something extra on reserving (two gold, or a free good) could make it a real
   choice.
3. **Level III colonies are rarely bought** (7–9% of purchases): at 8–13 goods for 3–5 VP,
   cheaper colonies are usually the better deal.
4. **Seat order matters a little with more players.** With 4 players the first seat wins 29% and
   the last 21%, against a fair 25%; 2- and 3-player games are close to even.

## Known limitations

- A P2P game lives in the host's tab: if the host closes or reloads it, the game ends. Other
  players can drop out and rejoin freely.
- Browsers slow down timers in background tabs, so bots move slowly while a P2P host's tab is hidden.
- Payment is automatic (goods first, gold only for what's missing); you can't choose to spend gold
  instead of goods.
- The dedicated server keeps rooms in memory; restarting it ends the games in progress. Idle rooms
  are cleaned up after 15 minutes.
