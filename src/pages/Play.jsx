import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, RotateCcw, Undo2, ChevronDown, BarChart3, Bot, Loader2 } from 'lucide-react';
import Board from '../components/Board';
import ReportModal from '../components/ReportModal';
import { useSettings } from '../store';
import { parseFEN, toFEN, makeMove, toSAN, toUci, gameStatus, START_FEN } from '../chess/engine';
import { getEngine } from '../chess/stockfish';
import { BOT_RATINGS, botParams, pickBotMove, thinkTime } from '../chess/bot';

// Modo "Jogar contra o computador": o motor joga as próprias peças, com estilo
// humano (tempo de pensar variável, imprecisões de acordo com o rating).
export default function Play() {
  const nav = useNavigate();
  const { settings, update } = useSettings();
  const engine = useMemo(() => getEngine(), []);
  const botRating = settings.botRating ?? 1200;
  const userColor = settings.botUserColor === 'b' ? 'b' : 'w';
  const botColor = userColor === 'w' ? 'b' : 'w';

  const [history, setHistory] = useState(() => [parseFEN(START_FEN)]);
  const [moves, setMoves] = useState([]);
  const [evals, setEvals] = useState(() => [null]);
  const [lastMove, setLastMove] = useState(null);
  const [thinking, setThinking] = useState(false);
  const [engineFailed, setEngineFailed] = useState(false);
  const [panel, setPanel] = useState(null); // 'rating' | 'new' | null
  const [reportOpen, setReportOpen] = useState(false);
  const [resigned, setResigned] = useState(false);

  const pos = history[history.length - 1];
  const status = useMemo(() => gameStatus(pos), [pos]);
  const over = status.over || resigned;
  const botTurn = !over && pos.turn === botColor;

  useEffect(() => {
    engine.onReady(() => { if (engine.failed) setEngineFailed(true); });
  }, [engine]);

  // A cada posição: se é a vez do computador, ele pensa e joga; se é a sua vez,
  // o motor só avalia a posição em segundo plano (para o relatório no final).
  useEffect(() => {
    if (status.over || resigned) { setThinking(false); return; }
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
      const p = botParams(botRating);
      const started = Date.now();
      engine.analyze(fen, { full: true, depth: p.depth, multipv: p.multipv, timeout: 8000 })
        .then((res) => {
          if (!alive) return;
          saveEval(res);
          const pick = pickBotMove(pos, res.lines, botRating);
          if (!pick) { setThinking(false); return; }
          const wait = thinkTime(pos, res.lines, botRating, idx) - (Date.now() - started);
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
  }, [pos, botColor, botRating, resigned]);

  // `cur` é sempre a posição atual: quem chama só joga enquanto ela é válida.
  function playMove(move, cur = pos) {
    const entry = { uci: toUci(move), san: toSAN(cur, move), mover: cur.turn };
    const next = makeMove(cur, move);
    setMoves((m) => [...m, entry]);
    setEvals((ev) => [...ev, null]);
    setHistory((h) => [...h, next]);
    setLastMove({ from: move.from, to: move.to });
  }

  function handleMove(move) {
    if (over || pos.turn !== userColor) return;
    playMove(move);
  }

  function newGame(color) {
    const c = color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
    update({ botUserColor: c });
    setHistory([parseFEN(START_FEN)]);
    setMoves([]);
    setEvals([null]);
    setLastMove(null);
    setResigned(false);
    setPanel(null);
  }

  // Volta até a última vez em que era a sua vez de jogar.
  function undo() {
    let n = pos.turn === userColor ? 2 : 1;
    if (over && pos.turn !== userColor) n = 1;
    if (history.length - n < 1) return;
    // não deixa voltar para antes do 1º lance do computador quando você joga de pretas
    if (history.length - n === 1 && userColor === 'b') return;
    setHistory((h) => h.slice(0, -n));
    setMoves((m) => m.slice(0, -n));
    setEvals((ev) => ev.slice(0, -n));
    setLastMove(null);
    setResigned(false);
  }
  const canUndo = history.length - (pos.turn === userColor ? 2 : 1) >= (userColor === 'b' ? 2 : 1);

  const highlights = useMemo(() => {
    const hl = {};
    if (lastMove) { hl[lastMove.from] = { color: 'last' }; hl[lastMove.to] = { color: 'last' }; }
    return hl;
  }, [lastMove]);

  const resultText = resigned
    ? `Você desistiu — ${botColor === 'w' ? 'Brancas' : 'Pretas'} vencem`
    : status.over ? statusText(status, userColor) : null;

  // últimos lances em notação, numerados
  const moveList = useMemo(() => {
    const out = [];
    for (let i = 0; i < moves.length; i += 2) {
      out.push(`${i / 2 + 1}. ${moves[i].san}${moves[i + 1] ? ' ' + moves[i + 1].san : ''}`);
    }
    return out;
  }, [moves]);
  const listRef = useRef(null);
  useEffect(() => { if (listRef.current) listRef.current.scrollLeft = listRef.current.scrollWidth; }, [moveList]);

  return (
    <div className="h-full flex flex-col pt-[env(safe-area-inset-top)]">
      <header className="shrink-0 px-3 pt-2 pb-2">
        <div className="flex items-center gap-2">
          <button onClick={() => nav('/')} title="Voltar à análise"
            className="w-9 h-9 rounded-xl surface border brd flex items-center justify-center active:scale-95 transition shrink-0">
            <ArrowLeft size={17} />
          </button>
          <div className="flex-1 min-w-0">
            <div className="font-display font-extrabold text-base leading-tight truncate">Contra o computador</div>
            <div className="text-[11px] text-dim leading-tight">
              Você joga de {userColor === 'w' ? 'Brancas' : 'Pretas'}
            </div>
          </div>
          <button onClick={() => setPanel(panel === 'rating' ? null : 'rating')}
            className="flex items-center gap-1 px-2.5 h-9 rounded-xl surface border brd active:scale-95 transition shrink-0">
            <Bot size={14} className="text-dim" />
            <span className="font-display font-bold text-sm">{botRating}</span>
            <ChevronDown size={13} className="text-dim" />
          </button>
        </div>

        <div className="mt-1.5 flex items-center gap-2">
          <button onClick={() => setPanel(panel === 'new' ? null : 'new')}
            className="flex-1 h-9 rounded-xl border flex items-center justify-center gap-1.5 active:scale-95 transition text-[11px] font-semibold text-white"
            style={{ background: 'rgb(var(--color-primary))', borderColor: 'rgb(var(--color-primary))' }}>
            <RotateCcw size={15} /> Nova partida
          </button>
          <button onClick={undo} disabled={!canUndo} title="Voltar lance"
            className="w-9 h-9 rounded-xl surface border brd flex items-center justify-center active:scale-95 transition disabled:opacity-35 shrink-0">
            <Undo2 size={16} />
          </button>
          <button onClick={() => setResigned(true)} disabled={over || moves.length < 2}
            className="px-3 h-9 rounded-xl surface border brd text-[11px] font-semibold active:scale-95 transition disabled:opacity-35 shrink-0">
            Desistir
          </button>
          <button onClick={() => setReportOpen(true)} title="Relatório da partida"
            className="w-9 h-9 rounded-xl surface border brd flex items-center justify-center active:scale-95 transition shrink-0">
            <BarChart3 size={16} />
          </button>
        </div>

        {panel === 'rating' && (
          <div className="mt-2 surface border brd rounded-xl p-2 rise">
            <div className="text-[11px] text-dim px-1 pb-1.5">Força do adversário (vale a partir do próximo lance dele)</div>
            <div className="grid grid-cols-3 gap-1.5">
              {BOT_RATINGS.map((r) => (
                <button key={r}
                  onClick={() => { update({ botRating: r }); setPanel(null); }}
                  className="h-9 rounded-lg text-sm font-medium transition active:scale-95"
                  style={{
                    background: r === botRating ? 'rgb(var(--color-primary))' : 'rgb(var(--surface-2))',
                    color: r === botRating ? '#fff' : undefined,
                  }}>
                  {r}
                </button>
              ))}
            </div>
          </div>
        )}

        {panel === 'new' && (
          <div className="mt-2 surface border brd rounded-xl p-2 rise">
            <div className="text-[11px] text-dim px-1 pb-1.5">Jogar com</div>
            <div className="grid grid-cols-3 gap-1.5">
              {[['w', 'Brancas'], ['b', 'Pretas'], ['random', 'Sortear']].map(([c, label]) => (
                <button key={c} onClick={() => newGame(c)}
                  className="h-9 rounded-lg text-sm font-medium surface-2 transition active:scale-95">
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      <div className="flex-1 min-h-0 px-3 flex items-center justify-center">
        <Board
          position={pos}
          orientation={userColor}
          showCoords={settings.showCoords}
          highlights={highlights}
          interactive={!over && pos.turn === userColor}
          onMove={handleMove}
        />
      </div>

      <div className="shrink-0 flex justify-center items-center gap-1.5 pb-1.5">
        <div className="flex items-center gap-1.5 px-3 h-6 rounded-full surface-2">
          {thinking
            ? <Loader2 size={11} className="spin text-dim" />
            : <span className="w-1.5 h-1.5 rounded-full"
                style={{ background: engineFailed ? '#ef4444' : over ? '#94a3b8' : '#14b8a6' }} />}
          <span className="text-[10px] font-medium text-dim tracking-wide">
            {engineFailed ? 'Motor indisponível'
              : over ? 'Fim de partida'
              : thinking ? 'Computador pensando…'
              : 'Sua vez'}
          </span>
        </div>
      </div>

      <footer className="shrink-0 px-3 pt-1 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] space-y-2">
        {resultText && (
          <>
            <div className="surface rounded-2xl p-3 border brd text-sm font-medium text-center"
              style={{ color: 'rgb(var(--color-primary))' }}>
              {resultText}
            </div>
            <button onClick={() => setReportOpen(true)}
              className="w-full h-11 rounded-2xl font-semibold text-sm text-white flex items-center justify-center gap-2 active:scale-95 transition"
              style={{ background: 'rgb(var(--color-primary))' }}>
              <BarChart3 size={16} /> Ver relatório da partida
            </button>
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

function statusText(status, userColor) {
  if (status.type === 'checkmate') {
    return status.winner === userColor ? 'Xeque-mate — você venceu!' : 'Xeque-mate — o computador venceu';
  }
  if (status.type === 'stalemate') return 'Empate por afogamento';
  if (status.type === 'fifty') return 'Empate pela regra dos 50 lances';
  return 'Empate por material insuficiente';
}
