// Cálculo do relatório de fim de partida: perda de centipawns por lance,
// precisão (modelo win%, estilo Lichess/Chess.com) e rating estimado por cor.
// Tudo derivado das análises que o app já faz em cada posição.

import { QUALITY_ORDER, classifyMove } from './quality.js';

const MATE_CP = 10000;

// Converte uma entrada de avaliação (na perspectiva de quem está na vez)
// para centipawns na perspectiva desejada.
export function entryCp(entry, fromMoverPerspective) {
  if (!entry) return null;
  let cp;
  if (entry.mate != null) cp = entry.mate > 0 ? MATE_CP : -MATE_CP;
  else if (entry.cp != null) cp = entry.cp;
  else return null;
  return fromMoverPerspective ? cp : -cp;
}

// Win% (0..100) de quem joga, dado o cp na sua perspectiva.
export function winPercent(cp) {
  const c = Math.max(-1200, Math.min(1200, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}

// Precisão de um lance (0..100) a partir da queda de win%.
export function moveAccuracy(winBefore, winAfter) {
  const drop = Math.max(0, winBefore - winAfter);
  const acc = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return Math.max(0, Math.min(100, acc));
}

// Rating estimado a partir da precisão média (heurística aproximada).
export function estimateRating(accuracy) {
  if (accuracy == null) return null;
  const r = Math.round((accuracy - 45) * 38);
  return Math.max(400, Math.min(2850, r));
}

export const CATEGORIES = QUALITY_ORDER;

function blankSide() {
  return {
    count: 0,
    accSum: 0,
    cpLossSum: 0,
    cats: Object.fromEntries(QUALITY_ORDER.map((k) => [k, 0])),
    accuracy: null,
    avgCpLoss: null,
    estRating: null,
  };
}

// plies: [{ mover: 'w'|'b', cpLoss, accuracy, category }]
export function buildReport(plies) {
  const sides = { w: blankSide(), b: blankSide() };
  for (const p of plies) {
    const s = sides[p.mover];
    if (!s) continue;
    s.count++;
    s.accSum += p.accuracy;
    s.cpLossSum += p.cpLoss;
    s.cats[p.category]++;
  }
  for (const k of ['w', 'b']) {
    const s = sides[k];
    if (s.count) {
      s.accuracy = s.accSum / s.count;
      s.avgCpLoss = s.cpLossSum / s.count;
      s.estRating = estimateRating(s.accuracy);
    }
  }
  return sides;
}

// Constrói a lista de lances pontuados a partir do histórico de jogadas e
// das avaliações capturadas em cada posição.
// moves: [{ uci, san, mover }]  (lance i: de history[i] para history[i+1])
// evals: paralelo a history; cada item { cp, mate, bestUci, pv } ou null.
// history: posições (para detectar sacrifícios brilhantes).
export function computePlies(moves, evals, history = []) {
  const plies = [];
  for (let i = 0; i < moves.length; i++) {
    const before = evals[i];
    const after = evals[i + 1];
    if (!before || !before.bestUci) continue;
    const bestCp = entryCp(before, true);          // melhor possível, persp. de quem jogou
    const afterCp = entryCp(after, false);          // posição após o lance, persp. de quem jogou
    if (bestCp == null || afterCp == null) continue;
    const playedBest = moves[i].uci === before.bestUci;
    // Se jogou exatamente o lance do motor, a queda é zero por definição
    // (diferenças vêm só da profundidade limitada da análise).
    const cpLoss = playedBest ? 0 : Math.min(1000, Math.max(0, bestCp - afterCp));
    const winBefore = winPercent(bestCp);
    const winAfter = playedBest ? winBefore : winPercent(afterCp);
    const accuracy = moveAccuracy(winBefore, winAfter);
    const category = classifyMove({
      drop: Math.max(0, winBefore - winAfter),
      winBefore,
      winAfter,
      pos: history[i],
      pv: playedBest ? before.pv : null,
      isTop: playedBest,
    });
    plies.push({ mover: moves[i].mover, cpLoss, accuracy, category });
  }
  return plies;
}
