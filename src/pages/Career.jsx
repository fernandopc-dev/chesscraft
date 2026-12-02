import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Trophy, Play as PlayIcon, RotateCcw } from 'lucide-react';
import RatedGame from '../components/RatedGame';
import {
  START_LEVELS, PROVISIONAL_GAMES, loadCareer, saveCareer, newCareer, opponentFor,
  recordGame, stats, expectedScore, kFactor,
} from '../career';

// Modo "Evolução de rating": separado dos outros modos. Você tem um rating
// próprio no app, joga partidas valendo pontos contra um computador do seu
// nível e acompanha a evolução.
export default function Career() {
  const nav = useNavigate();
  const [career, setCareer] = useState(loadCareer);
  const [game, setGame] = useState(null); // partida aberta na tela
  const [confirmReset, setConfirmReset] = useState(false);

  function commit(c) { saveCareer(c); setCareer(c); }

  if (!career) return <Setup onBack={() => nav('/')} onPick={(r) => commit(newCareer(r))} />;

  if (game) {
    const g = game;
    return (
      <RatedGame
        key={g.id}
        opp={g.opp}
        color={g.color}
        initialUci={g.uci || []}
        onProgress={(uci) => {
          const cur = loadCareer();
          if (cur?.pending?.id === g.id) saveCareer({ ...cur, pending: { ...cur.pending, uci } });
        }}
        onFinish={({ score, reason, plies, uci }) => {
          const cur = loadCareer() || career;
          if (cur.pending?.id !== g.id) return null;
          const next = recordGame(cur, { opp: g.opp, color: g.color, score, reason, plies, uci });
          commit(next);
          return next.rating - cur.rating;
        }}
        onExit={() => { setCareer(loadCareer()); setGame(null); }}
      />
    );
  }

  function startGame() {
    const c = career.pending ? career : {
      ...career,
      pending: { id: Date.now(), opp: opponentFor(career.rating), color: career.nextColor || 'w', uci: [] },
    };
    commit(c);
    setGame(c.pending);
  }

  const st = stats(career);
  const opp = career.pending?.opp ?? opponentFor(career.rating);
  const nextColor = career.pending?.color ?? career.nextColor ?? 'w';
  const k = kFactor(career.games.length);
  const winGain = Math.round(k * (1 - expectedScore(career.rating, opp)));
  const lossCost = Math.round(k * (0 - expectedScore(career.rating, opp)));

  return (
    <div className="h-full overflow-y-auto pt-[env(safe-area-inset-top)]">
      <div className="max-w-md mx-auto px-4 pb-10">
        <div className="flex items-center gap-3 py-4">
          <button onClick={() => nav('/')} className="w-9 h-9 rounded-lg surface-2 flex items-center justify-center active:scale-95 transition">
            <ArrowLeft size={18} />
          </button>
          <h1 className="font-display text-xl font-extrabold flex items-center gap-2">
            <Trophy size={19} color="#f5b400" /> Evolução de rating
          </h1>
        </div>

        <div className="surface rounded-2xl p-4 border brd">
          <div className="flex items-end justify-between gap-3">
            <div>
              <div className="text-[11px] text-dim uppercase tracking-wide">Seu rating no app</div>
              <div className="font-display font-extrabold text-5xl tabular-nums leading-none mt-1">{career.rating}</div>
              {st.provisional && (
                <div className="text-[11px] mt-1.5 font-semibold" style={{ color: '#f5b400' }}>
                  Provisório · {st.played}/{PROVISIONAL_GAMES} partidas
                </div>
              )}
            </div>
            <div className="text-right text-xs text-dim space-y-0.5">
              <div><b className="text-[13px]" style={{ color: '#4ade80' }}>{st.wins}</b> vitórias</div>
              <div><b className="text-[13px]" style={{ color: 'rgb(var(--text))' }}>{st.draws}</b> empates</div>
              <div><b className="text-[13px]" style={{ color: '#ef4444' }}>{st.losses}</b> derrotas</div>
              <div>Recorde <b style={{ color: 'rgb(var(--text))' }}>{st.best}</b></div>
            </div>
          </div>
          <RatingChart career={career} />
        </div>

        <button onClick={startGame}
          className="mt-4 w-full rounded-2xl p-4 text-white text-left active:scale-[0.98] transition"
          style={{ background: 'rgb(var(--color-primary))' }}>
          <div className="flex items-center gap-2 font-display font-extrabold text-lg">
            <PlayIcon size={18} fill="#fff" /> {career.pending ? 'Continuar partida' : 'Jogar partida valendo rating'}
          </div>
          <div className="text-xs opacity-90 mt-1">
            Adversário ~{opp} · você de {nextColor === 'w' ? 'Brancas' : 'Pretas'}
            {!career.pending && <> · vitória +{winGain} / derrota {lossCost}</>}
          </div>
        </button>

        <div className="mt-4 surface rounded-2xl border brd">
          <div className="px-4 pt-3 pb-2 text-sm font-semibold">Últimas partidas</div>
          {career.games.length === 0 ? (
            <div className="px-4 pb-4 text-xs text-dim">Nenhuma partida ainda. As primeiras {PROVISIONAL_GAMES} valem mais pontos para achar o seu nível rápido.</div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'rgb(var(--border))' }}>
              {career.games.slice(-15).reverse().map((g) => (
                <div key={g.date} className="px-4 py-2 flex items-center gap-3 text-xs">
                  <span className="w-6 h-6 rounded-md flex items-center justify-center font-bold text-white shrink-0"
                    style={{ background: g.score === 1 ? '#22c55e' : g.score === 0 ? '#ef4444' : '#64748b' }}>
                    {g.score === 1 ? 'V' : g.score === 0 ? 'D' : 'E'}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium">vs computador ~{g.opp} · {g.color === 'w' ? 'Brancas' : 'Pretas'}</div>
                    <div className="text-dim">{REASON[g.reason] || ''} · {Math.ceil(g.plies / 2)} lances · {new Date(g.date).toLocaleDateString('pt-BR')}</div>
                  </div>
                  <span className="font-semibold tabular-nums" style={{ color: g.delta > 0 ? '#4ade80' : g.delta < 0 ? '#ef4444' : undefined }}>
                    {g.delta > 0 ? '+' : ''}{g.delta}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <p className="text-[11px] text-dim mt-4 leading-relaxed">
          Como funciona: o adversário sempre tem o seu rating atual (de {600} a {2400}), e o resultado
          ajusta os pontos pelo sistema Elo. Nas partidas valendo não dá para voltar lance nem ver sugestões;
          se sair no meio, a partida fica salva para continuar. Este rating é do app: serve para acompanhar a sua
          evolução aqui, não equivale ao rating do Chess.com, Lichess ou FIDE.
        </p>

        <div className="mt-4">
          {confirmReset ? (
            <div className="surface rounded-xl p-3 border brd text-xs">
              <div className="mb-2">Apagar o rating e todas as partidas deste modo? Não dá para desfazer.</div>
              <div className="flex gap-2">
                <button onClick={() => { saveCareer(null); setCareer(null); setConfirmReset(false); }}
                  className="flex-1 h-8 rounded-lg font-semibold text-white" style={{ background: '#ef4444' }}>Apagar e recomeçar</button>
                <button onClick={() => setConfirmReset(false)} className="flex-1 h-8 rounded-lg surface-2 font-semibold">Cancelar</button>
              </div>
            </div>
          ) : (
            <button onClick={() => setConfirmReset(true)} className="text-xs text-dim flex items-center gap-1.5">
              <RotateCcw size={12} /> Recomeçar do zero
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

const REASON = {
  mate: 'Xeque-mate', resign: 'Desistência', agreed: 'Empate combinado', repetition: 'Repetição',
  stalemate: 'Afogamento', fifty: 'Regra dos 50 lances', insufficient: 'Material insuficiente',
};

function Setup({ onBack, onPick }) {
  return (
    <div className="h-full overflow-y-auto pt-[env(safe-area-inset-top)]">
      <div className="max-w-md mx-auto px-4 pb-10">
        <div className="flex items-center gap-3 py-4">
          <button onClick={onBack} className="w-9 h-9 rounded-lg surface-2 flex items-center justify-center active:scale-95 transition">
            <ArrowLeft size={18} />
          </button>
          <h1 className="font-display text-xl font-extrabold flex items-center gap-2">
            <Trophy size={19} color="#f5b400" /> Evolução de rating
          </h1>
        </div>
        <p className="text-sm text-dim mb-4 leading-relaxed">
          Jogue partidas valendo pontos contra um computador do seu nível. Ganhou, o rating sobe e o
          adversário fica mais forte; perdeu, desce. Para começar, qual é o seu nível hoje?
        </p>
        <div className="space-y-2">
          {START_LEVELS.map((l) => (
            <button key={l.rating} onClick={() => onPick(l.rating)}
              className="w-full surface rounded-2xl p-4 border brd flex items-center justify-between text-left active:scale-[0.98] transition">
              <div>
                <div className="font-semibold">{l.label}</div>
                <div className="text-xs text-dim mt-0.5">{l.desc}</div>
              </div>
              <div className="font-display font-extrabold text-xl tabular-nums">{l.rating}</div>
            </button>
          ))}
        </div>
        <p className="text-[11px] text-dim mt-4">
          Não precisa acertar: as primeiras {PROVISIONAL_GAMES} partidas valem mais pontos e ajustam o rating rápido.
        </p>
      </div>
    </div>
  );
}

function RatingChart({ career }) {
  const pts = useMemo(() => [career.start, ...career.games.map((g) => g.after)], [career]);
  if (pts.length < 2) return null;
  const W = 300, H = 70, pad = 4;
  const min = Math.min(...pts), max = Math.max(...pts);
  const span = Math.max(40, max - min);
  const x = (i) => pad + (i * (W - 2 * pad)) / (pts.length - 1);
  const y = (v) => H - pad - ((v - min) * (H - 2 * pad)) / span;
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full mt-3" style={{ height: 70 }} preserveAspectRatio="none">
      <path d={d} fill="none" stroke="rgb(var(--color-primary))" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <circle cx={x(pts.length - 1)} cy={y(pts[pts.length - 1])} r="3" fill="rgb(var(--color-primary))" />
    </svg>
  );
}
