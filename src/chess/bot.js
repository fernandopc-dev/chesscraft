// Adversário com estilo humano para o modo "Jogar contra o computador".
//
// O Stockfish sempre calcula na força máxima (MultiPV). Quem decide o lance é
// este arquivo, imitando uma pessoa do rating escolhido:
//  - escolhe entre os candidatos com probabilidade que cai conforme o lance
//    piora (quanto menor o rating, mais aceita lances piores);
//  - ratings baixos às vezes jogam um lance "da cabeça" (qualquer lance legal);
//  - quando está perdendo por pouco, fica mais afiado e prefere lances que
//    forçam (xeques e capturas) entre os bons — tenta virar o jogo;
//  - demora tempos diferentes: rápido em lances óbvios e na abertura, mais
//    lento quando há várias opções parecidas.

import { generateMoves, makeMove, inCheck, uciToMove } from './engine.js';
import { winPercent } from './report.js';

export const BOT_RATINGS = [800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400];

// Parâmetros por rating (interpolados entre os pontos).
const TABLE = [
  //  rating  depth  multipv  temp  maxDrop  randomMove
  [600,   5, 5, 20, 60, 0.12],
  [800,   6, 5, 14, 45, 0.07],
  [1200,  8, 5,  8, 28, 0.02],
  [1600, 10, 4,  4.5, 16, 0],
  [2000, 12, 4,  2.2, 9, 0],
  [2400, 14, 3,  0.8, 4, 0],
];

function lerp(a, b, t) { return a + (b - a) * t; }

export function botParams(rating) {
  const r = Math.min(2400, Math.max(600, rating));
  let i = 0;
  while (i < TABLE.length - 2 && r > TABLE[i + 1][0]) i++;
  const [r0, d0, m0, t0, x0, z0] = TABLE[i];
  const [r1, d1, m1, t1, x1, z1] = TABLE[i + 1];
  const t = (r - r0) / (r1 - r0);
  return {
    depth: Math.round(lerp(d0, d1, t)),
    multipv: Math.round(lerp(m0, m1, t)),
    temp: lerp(t0, t1, t),
    maxDrop: lerp(x0, x1, t),
    randomMove: lerp(z0, z1, t),
  };
}

function lineWin(line) {
  if (line.mate != null) return line.mate > 0 ? 100 : 0;
  return winPercent(line.cp || 0);
}

function isForcing(pos, move) {
  if (move.capture) return true;
  const next = makeMove(pos, move);
  return inCheck(next, next.turn);
}

// Escolhe o lance a partir das linhas do motor (já do ponto de vista de quem joga).
export function pickBotMove(pos, lines, rating, rand = Math.random) {
  const p = botParams(rating);
  const legal = generateMoves(pos);
  if (!legal.length) return null;
  if (legal.length === 1) return { move: legal[0], kind: 'forced' };

  const cands = (lines || [])
    .map((l) => ({ line: l, move: uciToMove(pos, l.uci), win: lineWin(l) }))
    .filter((c) => c.move);
  if (!cands.length) return { move: legal[Math.floor(rand() * legal.length)], kind: 'random' };

  const bestWin = cands[0].win;
  const losing = bestWin > 4 && bestWin < 40;   // perdendo, mas ainda há jogo
  const winningEasy = bestWin >= 90;

  // Descuido: lance qualquer (só ratings baixos, e nunca com mate na mão).
  if (p.randomMove > 0 && cands[0].line.mate == null && rand() < p.randomMove) {
    return { move: legal[Math.floor(rand() * legal.length)], kind: 'random' };
  }

  let temp = p.temp;
  let maxDrop = p.maxDrop;
  if (losing) { temp *= 0.45; maxDrop *= 0.6; }    // concentra quando está atrás
  if (winningEasy) { temp *= 1.3; }               // relaxa um pouco quando já ganhou

  const scored = cands.map((c) => {
    let drop = Math.max(0, bestWin - c.win);
    // perdendo: lances que forçam a resposta valem um pouco mais (mais perigosos)
    if (losing && isForcing(pos, c.move)) drop = Math.max(0, drop - 3);
    return { ...c, drop };
  }).filter((c, i) => i === 0 || c.drop <= maxDrop);

  const weights = scored.map((c) => Math.exp(-c.drop / Math.max(0.3, temp)));
  const total = weights.reduce((a, b) => a + b, 0);
  let x = rand() * total;
  for (let i = 0; i < scored.length; i++) {
    x -= weights[i];
    if (x <= 0) return { move: scored[i].move, kind: i === 0 ? 'best' : 'alt', drop: scored[i].drop };
  }
  return { move: scored[0].move, kind: 'best', drop: 0 };
}

// Tempo de "pensar" em ms, imitando uma pessoa.
export function thinkTime(pos, lines, rating, plyCount, rand = Math.random) {
  const legal = generateMoves(pos);
  if (legal.length === 1) return 400 + rand() * 500;

  // quantas opções estão perto da melhor = quanto a decisão é difícil
  const wins = (lines || []).map(lineWin);
  const best = wins[0] ?? 50;
  const close = wins.filter((w) => best - w <= 6).length;

  let base;
  if (plyCount < 8) base = 700 + rand() * 1300;               // abertura: quase de memória
  else base = 1400 + close * 900 + rand() * 2200;             // meio-jogo
  if (best < 40 && best > 4) base *= 1.35;                    // perdendo: pensa mais
  if (rating >= 2000) base *= 1.15;                           // fortes pensam um pouco mais
  // de vez em quando uma "pensada longa"
  if (plyCount >= 8 && rand() < 0.12) base += 2500 + rand() * 3500;
  return Math.min(11000, Math.max(500, base));
}
