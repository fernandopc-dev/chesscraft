// Motor de regras de xadrez próprio — geração de lances legais, FEN, SAN.
// Tabuleiro: array de 64 posições. idx = r*8 + c, onde r=0 é a 8ª fileira (topo),
// c=0 é a coluna 'a'. Peças: maiúsculas = brancas, minúsculas = pretas, '' vazio.

const KN = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
const KINGD = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const BISH = [[-1,-1],[-1,1],[1,-1],[1,1]];
const ROOK = [[-1,0],[1,0],[0,-1],[0,1]];

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function colorOf(p) { return p === p.toUpperCase() ? 'w' : 'b'; }

export function squareName(idx) {
  const r = Math.floor(idx / 8), c = idx % 8;
  return String.fromCharCode(97 + c) + (8 - r);
}

export function nameToIndex(name) {
  const c = name.charCodeAt(0) - 97;
  const r = 8 - Number(name[1]);
  return r * 8 + c;
}

export function parseFEN(fen) {
  const parts = fen.trim().split(/\s+/);
  const board = new Array(64).fill('');
  const rows = parts[0].split('/');
  for (let r = 0; r < 8; r++) {
    let c = 0;
    for (const ch of rows[r]) {
      if (/\d/.test(ch)) c += Number(ch);
      else { board[r * 8 + c] = ch; c++; }
    }
  }
  return {
    board,
    turn: parts[1] || 'w',
    castling: parts[2] || '-',
    ep: parts[3] && parts[3] !== '-' ? nameToIndex(parts[3]) : null,
    halfmove: parts[4] ? Number(parts[4]) : 0,
    fullmove: parts[5] ? Number(parts[5]) : 1,
  };
}

export function toFEN(pos) {
  let s = '';
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    for (let c = 0; c < 8; c++) {
      const p = pos.board[r * 8 + c];
      if (!p) { empty++; continue; }
      if (empty) { s += empty; empty = 0; }
      s += p;
    }
    if (empty) s += empty;
    if (r < 7) s += '/';
  }
  return [s, pos.turn, pos.castling || '-', pos.ep != null ? squareName(pos.ep) : '-',
    pos.halfmove, pos.fullmove].join(' ');
}

function findKing(board, color) {
  const k = color === 'w' ? 'K' : 'k';
  return board.indexOf(k);
}

export function isAttacked(board, idx, byColor) {
  const r = Math.floor(idx / 8), c = idx % 8;
  // peões
  const pr = r + (byColor === 'w' ? 1 : -1);
  for (const dc of [-1, 1]) {
    const cc = c + dc;
    if (pr >= 0 && pr < 8 && cc >= 0 && cc < 8) {
      const p = board[pr * 8 + cc];
      if (p && colorOf(p) === byColor && p.toUpperCase() === 'P') return true;
    }
  }
  // cavalos
  for (const [dr, dc] of KN) {
    const rr = r + dr, cc = c + dc;
    if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
    const p = board[rr * 8 + cc];
    if (p && colorOf(p) === byColor && p.toUpperCase() === 'N') return true;
  }
  // rei
  for (const [dr, dc] of KINGD) {
    const rr = r + dr, cc = c + dc;
    if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
    const p = board[rr * 8 + cc];
    if (p && colorOf(p) === byColor && p.toUpperCase() === 'K') return true;
  }
  // bispos / dama (diagonais)
  for (const [dr, dc] of BISH) {
    let rr = r + dr, cc = c + dc;
    while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
      const p = board[rr * 8 + cc];
      if (p) {
        if (colorOf(p) === byColor && (p.toUpperCase() === 'B' || p.toUpperCase() === 'Q')) return true;
        break;
      }
      rr += dr; cc += dc;
    }
  }
  // torres / dama (linhas)
  for (const [dr, dc] of ROOK) {
    let rr = r + dr, cc = c + dc;
    while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
      const p = board[rr * 8 + cc];
      if (p) {
        if (colorOf(p) === byColor && (p.toUpperCase() === 'R' || p.toUpperCase() === 'Q')) return true;
        break;
      }
      rr += dr; cc += dc;
    }
  }
  return false;
}

export function inCheck(pos, color) {
  const k = findKing(pos.board, color);
  if (k < 0) return false;
  return isAttacked(pos.board, k, color === 'w' ? 'b' : 'w');
}

function pushPawnMoves(moves, from, to, color, capture, ep, dbl) {
  const r = Math.floor(to / 8);
  const promoRank = color === 'w' ? 0 : 7;
  if (r === promoRank) {
    for (const pr of ['q', 'r', 'b', 'n']) {
      moves.push({ from, to, promo: pr, capture, ep: false, castle: null, double: false });
    }
  } else {
    moves.push({ from, to, promo: null, capture, ep: !!ep, castle: null, double: !!dbl });
  }
}

function pseudoMoves(pos) {
  const moves = [];
  const b = pos.board;
  const color = pos.turn;
  for (let idx = 0; idx < 64; idx++) {
    const p = b[idx];
    if (!p || colorOf(p) !== color) continue;
    const r = Math.floor(idx / 8), c = idx % 8;
    const type = p.toUpperCase();

    if (type === 'P') {
      const dir = color === 'w' ? -1 : 1;
      const startRank = color === 'w' ? 6 : 1;
      const one = idx + dir * 8;
      if (one >= 0 && one < 64 && !b[one]) {
        pushPawnMoves(moves, idx, one, color, false, false, false);
        if (r === startRank) {
          const two = idx + dir * 16;
          if (!b[two]) pushPawnMoves(moves, idx, two, color, false, false, true);
        }
      }
      for (const dc of [-1, 1]) {
        const cc = c + dc;
        const rr = r + dir;
        if (cc < 0 || cc > 7 || rr < 0 || rr > 7) continue;
        const t = rr * 8 + cc;
        if (b[t] && colorOf(b[t]) !== color) {
          pushPawnMoves(moves, idx, t, color, true, false, false);
        } else if (pos.ep != null && t === pos.ep) {
          pushPawnMoves(moves, idx, t, color, true, true, false);
        }
      }
    } else if (type === 'N') {
      for (const [dr, dc] of KN) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
        const t = rr * 8 + cc;
        if (!b[t] || colorOf(b[t]) !== color)
          moves.push({ from: idx, to: t, promo: null, capture: !!b[t], ep: false, castle: null, double: false });
      }
    } else if (type === 'K') {
      for (const [dr, dc] of KINGD) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
        const t = rr * 8 + cc;
        if (!b[t] || colorOf(b[t]) !== color)
          moves.push({ from: idx, to: t, promo: null, capture: !!b[t], ep: false, castle: null, double: false });
      }
      // roque
      const cr = pos.castling || '';
      const enemy = color === 'w' ? 'b' : 'w';
      if (color === 'w' && idx === 60) {
        if (cr.includes('K') && !b[61] && !b[62] &&
          !isAttacked(b, 60, enemy) && !isAttacked(b, 61, enemy) && !isAttacked(b, 62, enemy))
          moves.push({ from: 60, to: 62, promo: null, capture: false, ep: false, castle: 'K', double: false });
        if (cr.includes('Q') && !b[59] && !b[58] && !b[57] &&
          !isAttacked(b, 60, enemy) && !isAttacked(b, 59, enemy) && !isAttacked(b, 58, enemy))
          moves.push({ from: 60, to: 58, promo: null, capture: false, ep: false, castle: 'Q', double: false });
      } else if (color === 'b' && idx === 4) {
        if (cr.includes('k') && !b[5] && !b[6] &&
          !isAttacked(b, 4, enemy) && !isAttacked(b, 5, enemy) && !isAttacked(b, 6, enemy))
          moves.push({ from: 4, to: 6, promo: null, capture: false, ep: false, castle: 'K', double: false });
        if (cr.includes('q') && !b[3] && !b[2] && !b[1] &&
          !isAttacked(b, 4, enemy) && !isAttacked(b, 3, enemy) && !isAttacked(b, 2, enemy))
          moves.push({ from: 4, to: 2, promo: null, capture: false, ep: false, castle: 'Q', double: false });
      }
    } else {
      const dirs = type === 'B' ? BISH : type === 'R' ? ROOK : KINGD;
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const t = rr * 8 + cc;
          if (!b[t]) {
            moves.push({ from: idx, to: t, promo: null, capture: false, ep: false, castle: null, double: false });
          } else {
            if (colorOf(b[t]) !== color)
              moves.push({ from: idx, to: t, promo: null, capture: true, ep: false, castle: null, double: false });
            break;
          }
          rr += dr; cc += dc;
        }
      }
    }
  }
  return moves;
}

export function makeMove(pos, m) {
  const b = pos.board.slice();
  const piece = b[m.from];
  const color = colorOf(piece);
  b[m.to] = piece;
  b[m.from] = '';
  if (m.ep) {
    const capIdx = color === 'w' ? m.to + 8 : m.to - 8;
    b[capIdx] = '';
  }
  if (m.promo) b[m.to] = color === 'w' ? m.promo.toUpperCase() : m.promo.toLowerCase();
  if (m.castle === 'K') {
    const rf = color === 'w' ? 63 : 7, rt = color === 'w' ? 61 : 5;
    b[rt] = b[rf]; b[rf] = '';
  } else if (m.castle === 'Q') {
    const rf = color === 'w' ? 56 : 0, rt = color === 'w' ? 59 : 3;
    b[rt] = b[rf]; b[rf] = '';
  }
  let cr = pos.castling || '-';
  const rm = (ch) => { cr = cr.replace(ch, ''); };
  if (piece === 'K') { rm('K'); rm('Q'); }
  if (piece === 'k') { rm('k'); rm('q'); }
  if (m.from === 63 || m.to === 63) rm('K');
  if (m.from === 56 || m.to === 56) rm('Q');
  if (m.from === 7 || m.to === 7) rm('k');
  if (m.from === 0 || m.to === 0) rm('q');
  if (!cr) cr = '-';
  let ep = null;
  if (m.double) ep = color === 'w' ? m.from - 8 : m.from + 8;
  return {
    board: b,
    turn: color === 'w' ? 'b' : 'w',
    castling: cr,
    ep,
    halfmove: (m.capture || piece.toUpperCase() === 'P') ? 0 : pos.halfmove + 1,
    fullmove: color === 'b' ? pos.fullmove + 1 : pos.fullmove,
  };
}

export function generateMoves(pos) {
  const pseudo = pseudoMoves(pos);
  const legal = [];
  for (const m of pseudo) {
    const next = makeMove(pos, m);
    if (!inCheck(next, pos.turn)) legal.push(m);
  }
  return legal;
}

export function toUci(m) {
  return squareName(m.from) + squareName(m.to) + (m.promo || '');
}

export function uciToMove(pos, uci) {
  if (!uci || uci.length < 4) return null;
  const from = nameToIndex(uci.slice(0, 2));
  const to = nameToIndex(uci.slice(2, 4));
  const promo = uci.length > 4 ? uci[4] : null;
  const legal = generateMoves(pos);
  return legal.find((m) => m.from === from && m.to === to && (promo ? m.promo === promo : true)) || null;
}

export function toSAN(pos, move) {
  if (!move) return '';
  const piece = pos.board[move.from];
  const type = piece.toUpperCase();
  const next = makeMove(pos, move);
  const opp = pos.turn === 'w' ? 'b' : 'w';
  const gaveCheck = inCheck(next, opp);
  const mate = gaveCheck && generateMoves(next).length === 0;
  const suffix = mate ? '#' : gaveCheck ? '+' : '';

  if (move.castle === 'K') return 'O-O' + suffix;
  if (move.castle === 'Q') return 'O-O-O' + suffix;

  const dest = squareName(move.to);
  const isCap = move.capture;

  if (type === 'P') {
    let s = '';
    if (isCap) s += squareName(move.from)[0] + 'x';
    s += dest;
    if (move.promo) s += '=' + move.promo.toUpperCase();
    return s + suffix;
  }

  // desambiguação
  let dis = '';
  const others = generateMoves(pos).filter(
    (m) => m.to === move.to && m.from !== move.from &&
      pos.board[m.from].toUpperCase() === type
  );
  if (others.length) {
    const sameFile = others.some((m) => m.from % 8 === move.from % 8);
    const sameRank = others.some((m) => Math.floor(m.from / 8) === Math.floor(move.from / 8));
    if (!sameFile) dis = squareName(move.from)[0];
    else if (!sameRank) dis = squareName(move.from)[1];
    else dis = squareName(move.from);
  }
  return type + dis + (isCap ? 'x' : '') + dest + suffix;
}

export function gameStatus(pos) {
  const legal = generateMoves(pos);
  if (legal.length === 0) {
    if (inCheck(pos, pos.turn)) return { over: true, type: 'checkmate', winner: pos.turn === 'w' ? 'b' : 'w' };
    return { over: true, type: 'stalemate', winner: null };
  }
  if (pos.halfmove >= 100) return { over: true, type: 'fifty', winner: null };
  // material insuficiente simples
  const pieces = pos.board.filter(Boolean).map((p) => p.toUpperCase());
  const heavy = pieces.filter((p) => p === 'P' || p === 'Q' || p === 'R').length;
  if (heavy === 0 && pieces.length <= 3) return { over: true, type: 'insufficient', winner: null };
  return { over: false };
}
