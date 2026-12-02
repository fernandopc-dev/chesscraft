// Classificação da qualidade de um lance, usada tanto nas sugestões (antes de
// jogar) quanto no relatório da partida (depois de jogar).
//
// A régua é a queda de "chance de vitória" (win%, 0..100) em relação ao melhor
// lance, no mesmo estilo de Lichess/Chess.com. Usar win% em vez de centipawns
// evita chamar de "erro" perder 2 peões numa posição já ganha por +8.

import { makeMove, uciToMove } from './engine.js';

export const QUALITY = {
  brilliant:  { key: 'brilliant',  label: 'Brilhante',  color: '#38bdf8' }, // azul claro
  best:       { key: 'best',       label: 'Melhor',     color: '#4ade80' }, // verde claro
  good:       { key: 'good',       label: 'Boa',        color: '#a78bfa' }, // roxo
  inaccuracy: { key: 'inaccuracy', label: 'Imprecisa',  color: '#facc15' }, // amarelo
  mistake:    { key: 'mistake',    label: 'Erro',       color: '#fb923c' },
  blunder:    { key: 'blunder',    label: 'Erro grave', color: '#ef4444' },
};

export const QUALITY_ORDER = ['brilliant', 'best', 'good', 'inaccuracy', 'mistake', 'blunder'];

// Limites de queda de win% (pontos percentuais).
// "Melhor" (verde) é o lance do motor. Uma alternativa só ganha verde se for
// praticamente idêntica a ele (diferença menor que isto); senão é no máximo "Boa".
const EQUAL_MAX = 0.5;
const GOOD_MAX = 5;
const INACCURACY_MAX = 10;
const MISTAKE_MAX = 20;

export function classifyDrop(drop, isTop = false) {
  if (isTop || drop <= EQUAL_MAX) return 'best';
  if (drop <= GOOD_MAX) return 'good';
  if (drop <= INACCURACY_MAX) return 'inaccuracy';
  if (drop <= MISTAKE_MAX) return 'mistake';
  return 'blunder';
}

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

// Material de quem joga menos o do adversário.
function balance(pos, color) {
  let s = 0;
  for (const p of pos.board) {
    if (!p) continue;
    const v = VALUE[p.toLowerCase()];
    s += (p === p.toUpperCase() ? 'w' : 'b') === color ? v : -v;
  }
  return s;
}

// Um lance é sacrifício quando, seguindo a linha principal do motor, quem jogou
// fica com pelo menos 2 pontos de material a menos depois da resposta do
// adversário — e continua assim no lance seguinte (para não confundir com uma
// simples troca em que se recaptura logo em seguida). Sacrifício de peão não conta.
export function isSacrifice(pos, pv) {
  if (!pos || !pv || pv.length < 2) return false;
  const mover = pos.turn;
  const start = balance(pos, mover);
  let cur = pos;
  const after = [];
  for (let i = 0; i < Math.min(3, pv.length); i++) {
    const mv = uciToMove(cur, pv[i]);
    if (!mv) return false;
    cur = makeMove(cur, mv);
    after.push(balance(cur, mover) - start);
  }
  if (after[1] > -2) return false;
  if (after.length > 2 && after[2] > -2) return false;
  return true;
}

// isTop = é o lance que o motor indicou como melhor.
// Brilhante = é o melhor lance (ou empatado com ele), é um sacrifício, e a
// posição não estava já completamente ganha nem fica perdida depois dele.
export function classifyMove({ drop, winBefore, winAfter, pos, pv, isTop = false }) {
  const base = classifyDrop(drop, isTop);
  if (base === 'best' && winBefore < 95 && winAfter >= 40 && isSacrifice(pos, pv)) return 'brilliant';
  return base;
}
