// Modo "Evolução de rating": um rating seu, só do app, que sobe e desce com as
// partidas valendo pontos contra o computador. Tudo salvo no próprio aparelho
// (localStorage), separado das configurações e dos outros modos.

const KEY = 'chesscraft-career';

export const START_LEVELS = [
  { rating: 600, label: 'Iniciante', desc: 'Sei mexer as peças' },
  { rating: 1000, label: 'Intermediário', desc: 'Jogo de vez em quando' },
  { rating: 1400, label: 'Avançado', desc: 'Conheço táticas e aberturas' },
  { rating: 1800, label: 'Forte', desc: 'Jogo com frequência e estudo' },
];

export const BOT_MIN = 600;
export const BOT_MAX = 2400;
export const PROVISIONAL_GAMES = 10;

export function loadCareer() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return null;
}

export function saveCareer(c) {
  try {
    if (c) localStorage.setItem(KEY, JSON.stringify(c));
    else localStorage.removeItem(KEY);
  } catch (_) {}
}

export function newCareer(startRating) {
  return { rating: startRating, start: startRating, games: [], pending: null, nextColor: 'w' };
}

// Adversário com o mesmo rating que você (arredondado), dentro do que o
// computador consegue imitar.
export function opponentFor(rating) {
  const r = Math.round(rating / 50) * 50;
  return Math.max(BOT_MIN, Math.min(BOT_MAX, r));
}

export function expectedScore(me, opp) {
  return 1 / (1 + Math.pow(10, (opp - me) / 400));
}

// K maior nas primeiras partidas (rating provisório) para chegar rápido ao seu nível.
export function kFactor(gamesPlayed) {
  return gamesPlayed < PROVISIONAL_GAMES ? 40 : 20;
}

export function ratingChange(me, opp, score, gamesPlayed) {
  return Math.round(kFactor(gamesPlayed) * (score - expectedScore(me, opp)));
}

// Registra o fim de uma partida e devolve o novo estado.
export function recordGame(career, { opp, color, score, reason, plies, uci }) {
  const delta = ratingChange(career.rating, opp, score, career.games.length);
  const after = Math.max(100, career.rating + delta);
  const game = {
    date: Date.now(), opp, color, score, reason, plies,
    before: career.rating, after, delta: after - career.rating, uci,
  };
  return {
    ...career,
    rating: after,
    games: [...career.games, game],
    pending: null,
    nextColor: color === 'w' ? 'b' : 'w',
  };
}

export function stats(career) {
  const g = career?.games || [];
  return {
    played: g.length,
    wins: g.filter((x) => x.score === 1).length,
    draws: g.filter((x) => x.score === 0.5).length,
    losses: g.filter((x) => x.score === 0).length,
    best: g.reduce((m, x) => Math.max(m, x.after), career?.start ?? 0),
    provisional: g.length < PROVISIONAL_GAMES,
  };
}
