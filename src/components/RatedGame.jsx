import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BarChart3, Flag, Handshake, Loader2, Trophy } from 'lucide-react';
import Board from './Board';
import ReportModal from './ReportModal';
import { useSettings } from '../store';
import { parseFEN, toFEN, makeMove, toSAN, toUci, uciToMove, gameStatus, START_FEN } from '../chess/engine';
import { getEngine } from '../chess/stockfish';
import { botParams, pickBotMove, thinkTime } from '../chess/bot';

// Partida valendo rating: sem voltar lance, sem dicas e sem avaliação na tela.
// Pode sair e continuar depois (a partida fica salva), mas só termina com
// mate, empate ou desistência.
export default function RatedGame({ opp, color: userColor, initialUci = [], onProgress, onFinish, onExit }) {
  const { settings } = useSettings();
  const engine = useMemo(() => getEngine(), []);
  const botColor = userColor === 'w' ? 'b' : 'w';

  const [init] = useState(() => rebuild(initialUci));
  const [history, setHistory] = useState(init.history);
  const [moves, setMoves] = useState(init.moves);
  const [evals, setEvals] = useState(() => init.history.map(() => null));
  const [lastMove, setLastMove] = useState(init.last);
  const [thinking, setThinking] = useState(false);
  const [engineFailed, setEngineFailed] = useState(false);
  const [ended, setEnded] = useState(null);       // { score, reason, text }
  const [delta, setDelta] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [confirm, setConfirm] = useState(null);   // 'resign' | null
  const [drawMsg, setDrawMsg] = useState(null);

  const pos = history[history.length - 1];
  const status = useMemo(() => gameStatus(pos), [pos]);

  // repetição tripla (mesma posição 3 vezes) = empate
  const repetition = useMemo(() => {
    const key = (p) => toFEN(p).split(' ').slice(0, 4).join(' ');
    const k = key(pos);
    return history.filter((p) => key(p) === k).length >= 3;
  }, [history, pos]);

  // fim de partida por regra
  useEffect(() => {
    if (ended) return;
    if (status.over) {
      if (status.type === 'checkmate') {
        const win = status.winner === userColor;
        finish(win ? 1 : 0, 'mate', win ? 'Xeque-mate — você venceu!' : 'Xeque-mate — o computador venceu');
      } else {
        const why = { stalemate: 'afogamento', fifty: 'regra dos 50 lances', insufficient: 'material insuficiente' }[status.type];
        finish(0.5, status.type, `Empate por ${why}`);
      }
    } else if (repetition) {
      finish(0.5, 'repetition', 'Empate por repetição de posição');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, repetition]);

  const finishedRef = useRef(false);
  function finish(score, reason, text) {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setEnded({ score, reason, text });
    setThinking(false);
    const d = onFinish?.({ score, reason, plies: moves.length, uci: moves.map((m) => m.uci) });
    if (typeof d === 'number') setDelta(d);
  }

  useEffect(() => {
    engine.onReady(() => { if (engine.failed) setEngineFailed(true); });
  }, [engine]);

  // salva o andamento para poder continuar depois
  useEffect(() => {
    if (!ended) onProgress?.(moves.map((m) => m.uci));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moves]);

  // vez do computador: pensa e joga; sua vez: só avalia (para o relatório)
  useEffect(() => {
    if (ended || status.over || repetition) { setThinking(false); return; }
    let alive = true;
    let timer = null;
    const idx = history.length - 1;
    const fen = toFEN(pos);
    const saveEval = (res) => {
      const l0 = res.lines?.[0];
      setEvals((ev) => {
        if (ev.length <= idx) return ev;
        const copy = ev.slice();
        copy[idx] = l0 ? { cp: l0.cp, mate: l0.mate, bestUci: l0.uci, pv: l0.pv } : null;
        return copy;
      });
    };
    if (pos.turn === botColor) {
      setThinking(true);
      const p = botParams(opp);
      const started = Date.now();
      engine.analyze(fen, { full: true, depth: p.depth, multipv: p.multipv, timeout: 8000 })
        .then((res) => {
          if (!alive) return;
          saveEval(res);
          const pick = pickBotMove(pos, res.lines, opp);
          if (!pick) { setThinking(false); return; }
          const wait = thinkTime(pos, res.lines, opp, idx) - (Date.now() - started);
          timer = setTimeout(() => {
            if (!alive) return;
            playMove(pick.move, pos);
            setThinking(false);
          }, Math.max(0, wait));
        })
        .catch(() => { if (alive) { setEngineFailed(true); setThinking(false); } });
    } else {
      setThinking(false);
      engine.analyze(fen, { full: true, depth: 10, multipv: 1, timeout: 6000 })
        .then((res) => { if (alive) saveEval(res); })
        .catch(() => {});
    }
    return () => { alive = false; if (timer) clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, ended]);

  function playMove(move, cur = pos) {
    const entry = { uci: toUci(move), san: toSAN(cur, move), mover: cur.turn };
    setMoves((m) => [...m, entry]);
    setEvals((ev) => [...ev, null]);
    setHistory((h) => [...h, makeMove(cur, move)]);
    setLastMove({ from: move.from, to: move.to });
    setDrawMsg(null);
  }

  function handleMove(move) {
    if (ended || pos.turn !== userColor) return;
    playMove(move);
  }

  // Proposta de empate: o computador aceita se a posição estiver equilibrada
  // e a partida já tiver andado um pouco.
  function offerDraw() {
    const ev = [...evals].reverse().find(Boolean);
    let cp = null;
    if (ev && ev.mate == null) {
      // a avaliação guardada é do ponto de vista de quem estava na vez
      const idx = evals.lastIndexOf(ev);
      const turn = history[idx]?.turn;
      cp = turn === botColor ? ev.cp : -ev.cp;
    }
    if (moves.length >= 30 && cp != null && Math.abs(cp) <= 60) {
      finish(0.5, 'agreed', 'Empate por acordo');
    } else {
      setDrawMsg(moves.length < 30 ? 'O computador recusou: ainda é cedo para empatar.' : 'O computador recusou o empate e quer continuar.');
    }
  }

  const moveList = useMemo(() => {
    const out = [];
    for (let i = 0; i < moves.length; i += 2) {
      out.push(`${i / 2 + 1}. ${moves[i].san}${moves[i + 1] ? ' ' + moves[i + 1].san : ''}`);
    }
    return out;
  }, [moves]);
  const listRef = useRef(null);
  useEffect(() => { if (listRef.current) listRef.current.scrollLeft = listRef.current.scrollWidth; }, [moveList]);

  const highlights = useMemo(() => {
    const hl = {};
    if (lastMove) { hl[lastMove.from] = { color: 'last' }; hl[lastMove.to] = { color: 'last' }; }
    return hl;
  }, [lastMove]);

  return (
    <div className="h-full flex flex-col pt-[env(safe-area-inset-top)]">
      <header className="shrink-0 px-3 pt-2 pb-2">
        <div className="flex items-center gap-2">
          <button onClick={onExit} title={ended ? 'Voltar ao painel' : 'Sair (a partida fica salva)'}
            className="w-9 h-9 rounded-xl surface border brd flex items-center justify-center active:scale-95 transition shrink-0">
            <ArrowLeft size={17} />
          </button>
          <div className="flex-1 min-w-0">
            <div className="font-display font-extrabold text-base leading-tight truncate flex items-center gap-1.5">
              <Trophy size={15} color="#f5b400" /> Partida valendo rating
            </div>
            <div className="text-[11px] text-dim leading-tight">
              Adversário ~{opp} · você de {userColor === 'w' ? 'Brancas' : 'Pretas'}
            </div>
          </div>
        </div>
        {!ended && (
          <div className="mt-1.5 flex items-center gap-2">
            <button onClick={offerDraw} disabled={pos.turn !== userColor}
              className="flex-1 h-9 rounded-xl surface border brd flex items-center justify-center gap-1.5 text-[11px] font-semibold active:scale-95 transition disabled:opacity-40">
              <Handshake size={15} /> Propor empate
            </button>
            <button onClick={() => setConfirm('resign')} disabled={moves.length < 2}
              className="flex-1 h-9 rounded-xl surface border brd flex items-center justify-center gap-1.5 text-[11px] font-semibold active:scale-95 transition disabled:opacity-40">
              <Flag size={15} /> Desistir
            </button>
          </div>
        )}
        {confirm === 'resign' && (
          <div className="mt-2 surface border brd rounded-xl p-2.5 rise text-xs">
            <div className="mb-2">Desistir conta como derrota. Tem certeza?</div>
            <div className="flex gap-2">
              <button onClick={() => { setConfirm(null); finish(0, 'resign', 'Você desistiu — o computador venceu'); }}
                className="flex-1 h-8 rounded-lg font-semibold text-white" style={{ background: '#ef4444' }}>Desistir</button>
              <button onClick={() => setConfirm(null)} className="flex-1 h-8 rounded-lg surface-2 font-semibold">Continuar jogando</button>
            </div>
          </div>
        )}
      </header>

      <div className="flex-1 min-h-0 px-3 flex items-center justify-center">
        <Board position={pos} orientation={userColor} showCoords={settings.showCoords}
          highlights={highlights} interactive={!ended && pos.turn === userColor} onMove={handleMove} />
      </div>

      <div className="shrink-0 flex justify-center items-center gap-1.5 pb-1.5">
        <div className="flex items-center gap-1.5 px-3 h-6 rounded-full surface-2">
          {thinking
            ? <Loader2 size={11} className="spin text-dim" />
            : <span className="w-1.5 h-1.5 rounded-full"
                style={{ background: engineFailed ? '#ef4444' : ended ? '#94a3b8' : '#14b8a6' }} />}
          <span className="text-[10px] font-medium text-dim tracking-wide">
            {engineFailed ? 'Motor indisponível' : ended ? 'Fim de partida' : thinking ? 'Computador pensando…' : 'Sua vez'}
          </span>
        </div>
      </div>

      <footer className="shrink-0 px-3 pt-1 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] space-y-2">
        {drawMsg && !ended && (
          <div className="surface rounded-xl px-3 py-2 border brd text-xs text-dim">{drawMsg}</div>
        )}
        {ended && (
          <>
            <div className="surface rounded-2xl p-3 border brd text-center">
              <div className="text-sm font-semibold" style={{ color: 'rgb(var(--color-primary))' }}>{ended.text}</div>
              {delta != null && (
                <div className="mt-1 font-display font-extrabold text-xl tabular-nums"
                  style={{ color: delta > 0 ? '#4ade80' : delta < 0 ? '#ef4444' : undefined }}>
                  {delta > 0 ? '+' : ''}{delta} pontos
                </div>
              )}
            </div>
            <div className="flex gap-2">
              <button onClick={() => setReportOpen(true)}
                className="flex-1 h-11 rounded-2xl font-semibold text-sm surface border brd flex items-center justify-center gap-2 active:scale-95 transition">
                <BarChart3 size={16} /> Relatório
              </button>
              <button onClick={onExit}
                className="flex-1 h-11 rounded-2xl font-semibold text-sm text-white flex items-center justify-center gap-2 active:scale-95 transition"
                style={{ background: 'rgb(var(--color-primary))' }}>
                <Trophy size={16} /> Ver meu rating
              </button>
            </div>
          </>
        )}
        <div ref={listRef}
          className="surface rounded-xl px-3 h-9 border brd flex items-center gap-3 overflow-x-auto whitespace-nowrap text-xs text-dim">
          {moveList.length ? moveList.map((m, i) => (
            <span key={i} className={i === moveList.length - 1 ? 'font-semibold' : ''}
              style={i === moveList.length - 1 ? { color: 'rgb(var(--text))' } : undefined}>{m}</span>
          )) : <span>{userColor === 'w' ? 'Faça o primeiro lance.' : 'O computador abre a partida.'}</span>}
        </div>
      </footer>

      {reportOpen && (
        <ReportModal moves={moves} evals={evals} history={history} onClose={() => setReportOpen(false)} />
      )}
    </div>
  );
}

// Reconstrói a partida salva a partir dos lances em UCI.
function rebuild(ucis) {
  const history = [parseFEN(START_FEN)];
  const moves = [];
  let last = null;
  for (const u of ucis) {
    const cur = history[history.length - 1];
    const mv = uciToMove(cur, u);
    if (!mv) break;
    moves.push({ uci: u, san: toSAN(cur, mv), mover: cur.turn });
    history.push(makeMove(cur, mv));
    last = { from: mv.from, to: mv.to };
  }
  return { history, moves, last };
}
