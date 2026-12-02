// Bot-vs-bot balance report.
// Usage: npm run simulate -- [--games 300] [--players 2,3,4] [--seed 1] [--check]

import { parseArgs } from 'node:util';
import { simulateGame } from '../src/engine/simulate.ts';
import { playerVp } from '../src/engine/game.ts';

const { values } = parseArgs({
  options: {
    games: { type: 'string', default: '300' },
    players: { type: 'string', default: '2,3,4' },
    seed: { type: 'string', default: '1' },
    check: { type: 'boolean', default: false },
  },
});

const games = Number(values.games);
const counts = values.players.split(',').map(Number);
const firstSeed = Number(values.seed);
const pct = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const fmt = (n: number) => n.toFixed(1);

console.log(`Thalassocracy balance report: ${games} bot games per player count\n`);
for (const n of counts) {
  const started = performance.now();
  const rounds: number[] = [];
  const winnerVp: number[] = [];
  const allVp: number[] = [];
  const coloniesOwned: number[] = [];
  const winsBySeat = new Array(n).fill(0) as number[];
  const alliancesFormed: number[] = [];
  const allianceShare: number[] = [];
  let stalemates = 0;
  let sharedWins = 0;
  let tieBreaks = 0;
  let passes = 0;
  let turns = 0;
  let atCap = 0;
  let returns = 0;
  let reserves = 0;
  let blind = 0;
  const purchases = { 1: 0, 2: 0, 3: 0 };

  for (let i = 0; i < games; i++) {
    const sim = simulateGame(n, firstSeed + i * 7919, { check: values.check });
    const s = sim.final;
    const result = s.result!;
    rounds.push(s.round);
    if (result.reason === 'stalemate') stalemates++;
    if (result.winners.length > 1) sharedWins++;
    const top = result.standings.filter((r) => r.vp === result.standings[0]!.vp);
    if (top.length > 1 && result.winners.length < top.length) tieBreaks++;
    for (const w of result.winners) winsBySeat[s.players.findIndex((p) => p.id === w)]! += 1 / result.winners.length;
    winnerVp.push(result.standings[0]!.vp);
    for (const p of s.players) {
      allVp.push(playerVp(s, p));
      coloniesOwned.push(p.colonies.length);
    }
    const formed = s.alliances.filter((a) => a.ownerId).length;
    alliancesFormed.push(formed);
    allianceShare.push(formed / s.alliances.length);
    passes += sim.passes;
    turns += s.players.reduce((t, p) => t + p.turns, 0);
    atCap += sim.turnsAtTokenCap;
    returns += sim.turnsWithReturns;
    reserves += sim.reserves;
    blind += sim.blindReserves;
    for (const l of [1, 2, 3] as const) purchases[l] += sim.purchases[l];
  }

  const secs = ((performance.now() - started) / 1000).toFixed(1);
  const totalBuys = purchases[1] + purchases[2] + purchases[3];
  console.log(`== ${n} players (${secs}s)`);
  console.log(`  rounds per game        avg ${fmt(avg(rounds))}  min ${Math.min(...rounds)}  max ${Math.max(...rounds)}`);
  console.log(`  winning VP             avg ${fmt(avg(winnerVp))}   all players avg ${fmt(avg(allVp))}`);
  console.log(`  colonies per player    avg ${fmt(avg(coloniesOwned))}`);
  console.log(`  wins by turn position  ${winsBySeat.map((w, i) => `#${i + 1} ${pct(w, games)}`).join('  ')}`);
  console.log(`  alliances formed       avg ${fmt(avg(alliancesFormed))} (${pct(avg(allianceShare), 1)} of those available)`);
  console.log(`  purchases by level     I ${pct(purchases[1], totalBuys)}  II ${pct(purchases[2], totalBuys)}  III ${pct(purchases[3], totalBuys)}`);
  console.log(`  reservations per game  ${fmt((reserves + blind) / games)} (${fmt(blind / games)} blind)`);
  console.log(`  passed turns           ${pct(passes, turns)}   at the token cap ${pct(atCap, turns)}   returned tokens ${pct(returns, turns)}`);
  console.log(`  stalemates ${stalemates}   shared wins ${sharedWins}   decided by fewest colonies ${tieBreaks}\n`);
}
