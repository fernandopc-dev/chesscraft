// Treino de ameaças: em vez de sugerir o seu lance, mostra o que o adversário
// está ameaçando fazer — para você mesmo pensar na defesa.
//
// A ameaça é calculada com um "lance nulo": o motor analisa a posição como se
// você passasse a vez. O melhor lance do adversário nessa posição é a ameaça,
// e o quanto a avaliação muda em relação à posição real mede o tamanho dela.

import { generateMoves, makeMove, inCheck, isAttacked, squareName, toSAN, uciToMove } from './engine.js';

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const PIECE_PT = { p: 'peão', n: 'cavalo', b: 'bispo', r: 'torre', q: 'dama', k: 'rei' };

// Mesma posição, mas com o adversário na vez (você "passou").
export function nullMovePos(pos) {
  return { ...pos, turn: pos.turn === 'w' ? 'b' : 'w', ep: null };
}

// Peças de quem está na vez que podem ser capturadas com vantagem agora:
// atacadas e sem defesa, ou atacadas por uma peça de menor valor.
export function piecesInDanger(pos) {
  const me = pos.turn;
  const opp = nullMovePos(pos);
  const captures = generateMoves(opp).filter((m) => pos.board[m.to]);
  const out = [];
  for (let idx = 0; idx < 64; idx++) {
    const p = pos.board[idx];
    if (!p || p.toLowerCase() === 'k') continue;
    if ((p === p.toUpperCase() ? 'w' : 'b') !== me) continue;
    const attackers = captures.filter((m) => m.to === idx);
    if (!attackers.length) continue;
    const value = VALUE[p.toLowerCase()];
    const minAtt = Math.min(...attackers.map((m) => VALUE[pos.board[m.from].toLowerCase()]));
    const defended = isAttacked(pos.board, idx, me);
    if (!defended || minAtt < value) {
      out.push({ idx, piece: p.toLowerCase(), square: squareName(idx), defended });
    }
  }
  return out;
}

function cpOf(line) {
  if (!line) return 0;
  if (line.mate != null) return line.mate > 0 ? 2000 : -2000;
  return line.cp || 0;
}

// threatLine: melhor linha do adversário na posição com lance nulo (ponto de
// vista dele). currentLine: melhor linha na posição real (seu ponto de vista).
export function describeThreat(pos, threatLine, currentLine) {
  if (!threatLine || !threatLine.uci) return null;
  const opp = nullMovePos(pos);
  const move = uciToMove(opp, threatLine.uci);
  if (!move) return null;
  const san = toSAN(opp, move);

  if (threatLine.mate != null && threatLine.mate > 0) {
    const n = threatLine.mate;
    return {
      move, san, severity: 'mate',
      text: n === 1 ? `ameaça xeque-mate com ${san}` : `ameaça xeque-mate em ${n} lances, começando com ${san}`,
    };
  }

  // quanto o adversário ganharia se você ignorasse a ameaça
  const gain = cpOf(threatLine) + cpOf(currentLine);
  if (gain < 80) return null;

  const captured = pos.board[move.to];
  const next = makeMove(opp, move);
  const check = inCheck(next, next.turn);
  let text;
  if (captured) text = `ameaça capturar seu ${PIECE_PT[captured.toLowerCase()]} em ${squareName(move.to)} (${san})`;
  else if (check) text = `ameaça ${san} com xeque`;
  else text = `ameaça ${san}`;
  const pawns = gain / 100;
  return {
    move, san, severity: gain >= 250 ? 'high' : 'medium',
    text,
    detail: gain >= 1500 ? 'ganharia muito material' : `vale cerca de ${pawns.toFixed(1).replace('.', ',')} peão${pawns >= 1.95 ? 's' : ''}`,
  };
}
