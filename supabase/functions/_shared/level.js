// One scale from 1 to 100 for both the computer players and the player.
// How strong each step is was measured, not guessed: the computer players met each other in thousands of whole games
// (tests/ladder.mjs). The steps are as even as they can be for a table of 2 and a table of 4 together.
import { ruleMove, carelessMove } from './bot.js';
import { searchMove } from './search.js';

// [level, play, rating with 2 players, rating with 4 players, and the same two under Danish rules].
// Play below 0: how often it overlooks the good move. 0: plays by fixed rules. Above 0: deals imagined per move.
// Ratings are Elo points: 400 more means winning 10 times as often as losing.
const STEPS = [
  [1, -0.55, -416, -718, -332, -577], [34, -0.35, -93, -345, -179, -247], [48, -0.18, -25, -158, -82, -96], [55, 0, 0, 0, 0, 0],
  [82, 150, 490, 50, 338, 248], [94, 400, 600, 190, 493, 333], [100, 1500, 680, 250, 543, 423]
];
// The two steps around a level, and how far between them it is.
function around(level) {
  const i = Math.max(1, STEPS.findIndex(([l]) => l >= level)), a = STEPS[i - 1], b = STEPS[i];
  return [a, b, (level - a[0]) / (b[0] - a[0])];
}
function rating(level, players, rules) {
  const [a, b, t] = around(level), k = (players === 2 ? 2 : 3) + (rules === 'dk' ? 2 : 0);
  return a[k] + (b[k] - a[k]) * t;
}

export const BANDS = [[1, 'Begynder'], [16, 'Let øvet'], [36, 'Øvet'], [56, 'Dygtig'], [76, 'Ekspert'], [91, 'Mester']];
export const bandOf = level => BANDS.findLast(([from]) => Math.round(level) >= from)[1];

export function strength(level) {
  const [[, a], [, b], t] = around(level);
  if (a > 0) return { sims: Math.round(a * (b / a) ** t), search: 1, mistakes: 0 };
  if (b > 0) {
    // Looks ahead at some of its moves. A few already help a lot: a third of them gives most of the strength.
    return { sims: b, search: t < 0.85 ? t * 0.365 : 0.31 + (t - 0.85) * 4.6, mistakes: 0 };
  }
  return { sims: 0, search: 0, mistakes: -(a + (b - a) * t) };
}

export function chooseMove(v, level, rng = Math.random) {
  const { sims, search, mistakes } = strength(level);
  if (search && rng() < search) return searchMove(v, { sims, rng });
  return mistakes ? carelessMove(v, mistakes, rng) : ruleMove(v);
}

// The player's chance of winning. With 4 players the partner is as good as the opponents,
// so the player is only half of the side's strength.
export const chance = (level, difficulty, players, rules) =>
  1 / (1 + 10 ** ((rating(difficulty, players, rules) - rating(level, players, rules)) / (players === 4 ? 2 : 1) / 400));

// The level after a game. Beating strong opponents counts a lot, beating weak ones hardly at all.
// The first games move it most, so that a wrong guess at the start is soon put right.
export function nextLevel(level, { difficulty, players, rules, won, played }) {
  const step = (3 + 14 * 0.88 ** played) * (players === 4 ? 1.5 : 1); // one of four decides less, so each game must count more
  const next = level + step * ((won ? 1 : 0) - chance(level, difficulty, players, rules));
  return Math.round(Math.min(100, Math.max(1, next)) * 100) / 100;
}

// Points for the league: a win gives most against opponents who are hard to beat, a loss costs most against easy ones.
// The best a player can do is to meet opponents of the same level, whatever that level is.
export function leaguePoints(level, { difficulty, players, rules, won }) {
  const p = chance(level, difficulty, players, rules);
  return won ? Math.max(1, Math.round(20 * (1 - p))) : 0 - Math.round(10 * p);
}

// What a new player can choose: id, level to start from, name, explanation.
export const EXPERIENCE = [
  ['new', 8, 'Helt ny', 'Jeg skal lære reglerne'],
  ['beginner', 25, 'Begynder', 'Jeg kender reglerne'],
  ['casual', 45, 'Øvet', 'Jeg spiller af og til'],
  ['regular', 65, 'Rutineret', 'Jeg spiller tit og vinder ofte'],
  ['expert', 80, 'Ekspert', 'Andre canasta-spil er for nemme']
];
