import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Settings as SettingsIcon, RotateCcw, Undo2, ChevronDown, Loader2, FlipVertical2, BarChart3, X, Lightbulb, Volume2 } from 'lucide-react';
import Board from '../components/Board';
import { useSettings } from '../store';
import {
  parseFEN, toFEN, makeMove, toSAN, toUci, uciToMove, gameStatus, START_FEN,
} from '../chess/engine';
import { getEngine, depthForElo } from '../chess/stockfish';
import { depthForProfile, timeoutForProfile } from '../chess/profiles';
import { computePlies, buildReport, winPercent } from '../chess/report';
// Transforma a notação (ex.: "Nxe5+") em algo que a voz lê bem em português.
function sanToSpeech(san) {
  if (san.startsWith('O-O-O')) return 'roque grande';
  if (san.startsWith('O-O')) return 'roque pequeno';
  const names = { N: 'cavalo ', B: 'bispo ', R: 'torre ', Q: 'dama ', K: 'rei ' };
  return san
    .replace(/^([NBRQK])/, (m) => names[m])
    .replace(/=([NBRQ])/, (_, p) => ' promove a ' + names[p])
    .replace('x', ' captura ')
    .replace('#', ', xeque-mate')
    .replace('+', ', xeque')
    .replace(/\s+/g, ' ')
    .trim();
}

const RATINGS = [800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400];

export default function Analyze() {
  const nav = useNavigate();
  const { settings, update } = useSettings();
  const engine = useMemo(() => getEngine(), []);
  const rating = settings.rating;
  const profile = settings.profile || 'padrao';
  const depth = depthForProfile(depthForElo(rating), profile);

  const [history, setHistory] = useState(() => [parseFEN(START_FEN)]);
  const [moves, setMoves] = useState([]);          // { uci, san, mover } por lance
  const [evals, setEvals] = useState(() => [null]); // paralelo a history
  const [lastMove, setLastMove] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [engineFailed, setEngineFailed] = useState(false);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const reqId = useRef(0);
  const pos = history[history.length - 1];
  const status = useMemo(() => gameStatus(pos), [pos]);
  const playAs = settings.playAs || 'both';
  const orientation = playAs === 'both' ? (settings.invert ? 'b' : 'w') : playAs;
  const suggestOn = !!settings.suggestOn;
  const sideMatches = playAs === 'both' || pos.turn === playAs;
  const showSuggestions = suggestOn && sideMatches;

  useEffect(() => {
    engine.onReady(() => { if (engine.failed) setEngineFailed(true); });
  }, [engine]);

  // Recalcula a cada nova posição (para o lado que está na vez).
  useEffect(() => {
    if (status.over) { setAnalysis(null); setAnalyzing(false); return; }
    const fen = toFEN(pos);
    const id = ++reqId.current;
    setAnalysis(null);
    setAnalyzing(true);
    const idx = history.length - 1;
    engine.analyze(fen, { elo: rating, depth, multipv: 3, timeout: timeoutForProfile(profile) })
      .then((res) => {
        if (id !== reqId.current) return;
        setAnalysis({ fen, ...res, turn: pos.turn });
        setAnalyzing(false);
        const l0 = res.lines?.[0];
        setEvals((ev) => {
          const copy = ev.slice();
          copy[idx] = l0
            ? { cp: l0.cp, mate: l0.mate, bestUci: l0.uci, secondUci: res.lines[1]?.uci || null }
            : null;
          return copy;
        });
      })
      .catch(() => {
        if (id !== reqId.current) return;
        setEngineFailed(true);
        setAnalyzing(false);
      });
  }, [pos, status.over, rating, depth, profile, engine]);

  const suggestions = useMemo(() => {
    if (!analysis || status.over || !showSuggestions) return [];
    const lines = analysis.lines || [];
    const top = lines[0];
    const topCp = top ? signedCp(top, pos.turn) : 0;
    return lines.slice(0, 3).map((line, i) => {
      const mv = uciToMove(pos, line.uci);
      if (!mv) return null;
      const cp = signedCp(line, pos.turn);
      return {
        line,
        move: mv,
        san: toSAN(pos, mv),
        piece: PIECE_NAMES[pos.board[mv.from].toUpperCase()],
        delta: i === 0 ? 0 : cp - topCp,
        winPct: winPercent(cp),
        rank: i,
      };
    }).filter(Boolean);
  }, [analysis, pos, status.over, showSuggestions]);

  const RANK_COLORS = ['#14b8a6', '#f5b400', '#3ddc6f']; // 1º teal, 2º dourado, 3º verde
  const suggestionCount = settings.suggestionCount ?? 3;
  const detailLevel = settings.detailLevel || 'full';

  // Resposta mais provável do adversário ao melhor lance (vem da própria linha
  // principal calculada pelo motor — sem nenhuma análise extra).
  const reply = useMemo(() => {
    if (!settings.showReply || !showSuggestions || status.over) return null;
    const top = suggestions[0];
    const pv = top?.line?.pv;
    if (!top || !pv || pv.length < 2) return null;
    try {
      const afterPos = makeMove(pos, top.move);
      const move = uciToMove(afterPos, pv[1]);
      if (!move) return null;
      return { move, san: toSAN(afterPos, move) };
    } catch (_) { return null; }
  }, [settings.showReply, showSuggestions, status.over, suggestions, pos]);

  const highlights = useMemo(() => {
    const hl = {};
    if (lastMove) { hl[lastMove.from] = { color: 'last' }; hl[lastMove.to] = { color: 'last' }; }
    if (reply) {
      hl[reply.move.from] = { color: '#ef4444', opacity: 0.22 };
      hl[reply.move.to] = { color: '#ef4444', opacity: 0.22 };
    }
    if (!status.over) {
      // desenha do 3º para o 1º, assim o melhor lance fica visualmente por cima
      suggestions.slice(0, suggestionCount).forEach((s, i) => {
        if (!s.move) return;
        const color = RANK_COLORS[i];
        hl[s.move.from] = { color, opacity: i === 0 ? 0.55 : 0.4 };
        if (detailLevel === 'full') hl[s.move.to] = { color, opacity: i === 0 ? 0.55 : 0.4 };
      });
    }
    return hl;
  }, [lastMove, suggestions, status.over, suggestionCount, detailLevel, reply]);

  function handleMove(move) {
    if (status.over) return;
    const entry = { uci: toUci(move), san: toSAN(pos, move), mover: pos.turn };
    setLastMove({ from: move.from, to: move.to });
    setMoves((m) => [...m, entry]);
    setEvals((ev) => [...ev, null]);
    setHistory((h) => [...h, makeMove(h[h.length - 1], move)]);
  }

  function reset() {
    reqId.current++;
    setHistory([parseFEN(START_FEN)]);
    setMoves([]);
    setEvals([null]);
    setLastMove(null);
    setAnalysis(null);
  }

  function undo() {
    if (history.length <= 1) return;
    setHistory((h) => h.slice(0, -1));
    setMoves((m) => m.slice(0, -1));
    setEvals((ev) => ev.slice(0, -1));
    setLastMove(null);
    setAnalysis(null);
  }

  // Modo de voz — lê o lance em voz alta sob demanda (nunca automático).
  // Usa a síntese de voz do próprio navegador: grátis e sem servidor.
  const [speakingRank, setSpeakingRank] = useState(null);
  function speakSuggestion(sug, rank) {
    if (speakingRank != null) return;
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    if (!synth) return;
    const utter = new SpeechSynthesisUtterance(`${sug.piece}. Lance ${sanToSpeech(sug.san)}.`);
    utter.lang = 'pt-BR';
    const ptVoice = synth.getVoices().find((v) => v.lang?.toLowerCase().startsWith('pt'));
    if (ptVoice) utter.voice = ptVoice;
    utter.onend = () => setSpeakingRank(null);
    utter.onerror = () => setSpeakingRank(null);
    setSpeakingRank(rank);
    synth.cancel();
    synth.speak(utter);
  }

  // Avaliação do ponto de vista das brancas.
  const evalText = useMemo(() => {
    if (status.over) return null;
    const line = analysis?.lines?.[0];
    if (!line) return null;
    if (line.mate != null) {
      const m = analysis.turn === 'w' ? line.mate : -line.mate;
      return (m > 0 ? '+M' : '-M') + Math.abs(m);
    }
    const cp = (analysis.turn === 'w' ? line.cp : -line.cp) || 0;
    const v = cp / 100;
    return (v > 0 ? '+' : '') + v.toFixed(1);
  }, [analysis, status.over]);

  // posição da barra de avaliação (0..1, fração de vantagem das brancas)
  const evalFrac = useMemo(() => {
    const line = analysis?.lines?.[0];
    if (status.over || !line) return 0.5;
    let cp;
    if (line.mate != null) cp = (analysis.turn === 'w' ? line.mate : -line.mate) > 0 ? 2000 : -2000;
    else cp = (analysis.turn === 'w' ? line.cp : -line.cp) || 0;
    return 1 / (1 + Math.exp(-cp / 380));
  }, [analysis, status.over]);

  const turnLabel = pos.turn === 'w' ? 'Brancas' : 'Pretas';

  return (
    <div className="h-full flex flex-col pt-[env(safe-area-inset-top)]">
      {/* Top bar */}
      <header className="shrink-0 px-3 pt-2 pb-2">
        <div className="flex items-center gap-2">
          {/* Rating */}
          <button onClick={() => setRatingOpen((v) => !v)}
            className="flex items-center gap-1 px-2.5 h-9 rounded-xl surface border brd active:scale-95 transition shrink-0 min-w-0">
            <span className="text-[10px] text-dim font-medium hidden xs:inline">Rating</span>
            <span className="font-display font-bold text-sm whitespace-nowrap">{rating}</span>
            <ChevronDown size={13} className="text-dim shrink-0" />
          </button>

          {/* Eval */}
          <div className="flex-1 flex items-center justify-center gap-1.5 min-w-0 overflow-hidden">
            <span className="font-display font-extrabold text-base tabular-nums whitespace-nowrap"
              style={{ color: 'rgb(var(--text))' }}>
              {status.over ? '—' : (evalText ?? (analyzing ? '…' : '—'))}
            </span>
            <span className="flex items-center gap-1 text-[11px] text-dim whitespace-nowrap shrink-0">
              <span className="w-2 h-2 rounded-full border brd shrink-0"
                style={{ background: pos.turn === 'w' ? '#f1f5f9' : '#0b1220' }} />
              {turnLabel}
            </span>
          </div>

          <button onClick={() => nav('/settings')}
            className="w-9 h-9 rounded-xl surface border brd flex items-center justify-center active:scale-95 transition shrink-0">
            <SettingsIcon size={17} />
          </button>
        </div>

        {/* Toolbar row */}
        <div className="mt-1.5 flex items-center gap-2">
          <button onClick={() => update({ suggestOn: !suggestOn })}
            title={suggestOn ? 'Desligar sugestões' : 'Ligar sugestões'}
            className="flex-1 h-9 rounded-xl border flex items-center justify-center gap-1.5 active:scale-95 transition min-w-0"
            style={{
              background: suggestOn ? 'rgb(var(--color-primary))' : 'rgb(var(--surface))',
              borderColor: suggestOn ? 'rgb(var(--color-primary))' : 'rgb(var(--border))',
            }}>
            <Lightbulb size={16} color={suggestOn ? '#fff' : undefined} fill={suggestOn ? '#fff' : 'none'} className="shrink-0" />
            <span className="text-[11px] font-semibold truncate" style={{ color: suggestOn ? '#fff' : undefined }}>
              Sugestões
            </span>
          </button>
          <button onClick={() => update({ invert: !settings.invert })}
            disabled={playAs !== 'both'}
            title="Inverter visão"
            className="w-9 h-9 rounded-xl surface border brd flex items-center justify-center active:scale-95 transition disabled:opacity-35 shrink-0">
            <FlipVertical2 size={16} />
          </button>
          <button onClick={undo} disabled={history.length <= 1}
            className="w-9 h-9 rounded-xl surface border brd flex items-center justify-center active:scale-95 transition disabled:opacity-35 shrink-0">
            <Undo2 size={16} />
          </button>
          <button onClick={reset}
            className="w-9 h-9 rounded-xl surface border brd flex items-center justify-center active:scale-95 transition shrink-0">
            <RotateCcw size={16} />
          </button>
          <button onClick={() => setReportOpen(true)}
            title="Relatório da partida"
            className="w-9 h-9 rounded-xl surface border brd flex items-center justify-center active:scale-95 transition shrink-0">
            <BarChart3 size={16} />
          </button>
        </div>

        {ratingOpen && (
          <div className="mt-2 grid grid-cols-3 gap-1.5 surface border brd rounded-xl p-2 rise">
            {RATINGS.map((r) => (
              <button key={r}
                onClick={() => { update({ rating: r }); setRatingOpen(false); }}
                className="h-9 rounded-lg text-sm font-medium transition active:scale-95"
                style={{
                  background: r === rating ? 'rgb(var(--color-primary))' : 'rgb(var(--surface-2))',
                  color: r === rating ? '#fff' : undefined,
                }}>
                {r}
              </button>
            ))}
          </div>
        )}

        {/* Eval bar */}
        <div className="mt-2 h-1.5 rounded-full overflow-hidden surface-2">
          <div className="h-full transition-all duration-300"
            style={{ width: `${(evalFrac * 100).toFixed(1)}%`, background: 'rgb(var(--best))' }} />
        </div>
      </header>

      {/* Board */}
      <div className="flex-1 min-h-0 px-3 flex items-center justify-center">
        <Board
          position={pos}
          orientation={orientation}
          showCoords={settings.showCoords}
          highlights={highlights}
          interactive={!status.over}
          onMove={handleMove}
        />
      </div>

      {/* Engine status pill */}
      <div className="shrink-0 flex justify-center items-center gap-1.5 pb-1.5">
        <div className="flex items-center gap-1.5 px-3 h-6 rounded-full surface-2">
          <span className="w-1.5 h-1.5 rounded-full"
            style={{ background: engineFailed ? '#ef4444' : (analyzing ? '#f5b400' : '#14b8a6') }} />
          <span className="text-[10px] font-medium text-dim tracking-wide">
            Stockfish · {engineFailed ? 'indisponível' : (analyzing ? 'analisando' : 'pronto')}
          </span>
        </div>
        {playAs !== 'both' && (
          <div className="flex items-center gap-1.5 px-3 h-6 rounded-full surface-2">
            <span className="text-[10px] font-medium text-dim tracking-wide">
              Sugestões só para {playAs === 'w' ? 'Brancas' : 'Pretas'}
            </span>
          </div>
        )}
        {!suggestOn && (
          <button onClick={() => update({ suggestOn: true })}
            className="flex items-center gap-1.5 px-3 h-6 rounded-full surface-2 active:scale-95 transition">
            <Lightbulb size={11} className="text-dim" />
            <span className="text-[10px] font-medium text-dim tracking-wide">Sugestões desligadas</span>
          </button>
        )}
      </div>

      {/* Bottom: best moves */}
      <footer className="shrink-0 px-3 pt-2 pb-[calc(env(safe-area-inset-bottom,0px)+2.75rem)] overflow-y-auto max-h-[46vh]">
        {status.over ? (
          <div className="space-y-2">
            <div className="surface rounded-2xl p-3.5 border brd text-sm font-medium text-center"
              style={{ color: 'rgb(var(--color-primary))' }}>
              {statusText(status)}
            </div>
            <button onClick={() => setReportOpen(true)}
              className="w-full h-11 rounded-2xl font-semibold text-sm text-white flex items-center justify-center gap-2 active:scale-95 transition"
              style={{ background: 'rgb(var(--color-primary))' }}>
              <BarChart3 size={16} /> Ver relatório da partida
            </button>
          </div>
        ) : engineFailed ? (
          <div className="surface rounded-2xl p-3.5 border brd text-sm text-dim text-center">
            Motor indisponível — o tabuleiro continua jogável, mas sem análise.
          </div>
        ) : !suggestOn ? (
          <button onClick={() => update({ suggestOn: true })}
            className="w-full h-12 rounded-2xl border brd surface flex items-center justify-center gap-2 text-sm font-semibold text-dim active:scale-95 transition">
            <Lightbulb size={16} /> Toque para ver as sugestões
          </button>
        ) : !sideMatches ? (
          <div className="surface rounded-2xl p-3.5 border brd text-sm text-dim text-center">
            Sugestões ativas apenas para {playAs === 'w' ? 'Brancas' : 'Pretas'} — jogue este lance e aguarde a vez.
          </div>
        ) : (
          <div className="space-y-1.5">
            {Array.from({ length: suggestionCount }, (_, i) => i).map((i) => (
              <MoveRow key={i} rank={i} sug={suggestions[i]} analyzing={analyzing}
                voiceOn={!!settings.voiceOn}
                speaking={speakingRank === i}
                onSpeak={() => suggestions[i] && speakSuggestion(suggestions[i], i)} />
            ))}
            {reply && (
              <div className="surface rounded-2xl px-3.5 py-2.5 border brd flex items-center gap-2 text-xs text-dim">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#ef4444', opacity: 0.55 }} />
                Resposta provável do adversário: <span className="font-semibold" style={{ color: 'rgb(var(--text))' }}>{reply.san}</span>
              </div>
            )}
          </div>
        )}
      </footer>

      {reportOpen && (
        <ReportModal moves={moves} evals={evals} onClose={() => setReportOpen(false)} />
      )}
    </div>
  );
}

const CAT_META = {
  best: { label: 'Melhores', color: 'rgb(var(--best))' },
  second: { label: '2ª melhores', color: 'rgb(var(--second))' },
  good: { label: 'Boas', color: '#0ea5e9' },
  inaccuracy: { label: 'Imprecisões', color: '#f59e0b' },
  mistake: { label: 'Erros', color: '#f97316' },
  blunder: { label: 'Erros graves', color: '#ef4444' },
};
const CAT_ORDER = ['best', 'second', 'good', 'inaccuracy', 'mistake', 'blunder'];

function ReportModal({ moves, evals, onClose }) {
  const report = useMemo(() => buildReport(computePlies(moves, evals)), [moves, evals]);
  const scored = report.w.count + report.b.count;

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50"
      style={{ height: 'var(--visual-height, 100dvh)' }}
      onClick={onClose}>
      <div className="w-full max-w-md surface rounded-t-3xl border-t brd overflow-y-auto"
        style={{ maxHeight: 'calc(var(--visual-height, 100dvh) - 2rem)' }}
        onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 surface px-5 pt-4 pb-3 flex items-center justify-between border-b brd">
          <h2 className="font-display text-lg font-extrabold">Relatório da partida</h2>
          <button onClick={onClose}
            className="w-8 h-8 rounded-lg surface-2 flex items-center justify-center active:scale-95 transition">
            <X size={17} />
          </button>
        </div>

        <div className="px-5 py-4 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)]">
          {scored < 2 ? (
            <p className="text-sm text-dim text-center py-8">
              Reproduza alguns lances (com a análise concluída a cada posição) para gerar o relatório.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <SideCard title="Brancas" dot="#f1f5f9" side={report.w} />
                <SideCard title="Pretas" dot="#0b1220" side={report.b} />
              </div>
              <p className="text-[11px] text-dim mt-4 leading-relaxed">
                Precisão e rating estimado são aproximações calculadas a partir da análise do nível
                escolhido — servem como referência de estudo, não como medida oficial.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function SideCard({ title, dot, side }) {
  const acc = side.accuracy;
  return (
    <div className="surface-2 rounded-2xl p-3.5 border brd">
      <div className="flex items-center gap-1.5 mb-2">
        <span className="w-2.5 h-2.5 rounded-full border brd" style={{ background: dot }} />
        <span className="text-sm font-semibold">{title}</span>
      </div>

      {side.count === 0 ? (
        <p className="text-xs text-dim py-3">Sem lances pontuados.</p>
      ) : (
        <>
          <div className="mb-1">
            <div className="text-[11px] text-dim uppercase tracking-wide">Precisão</div>
            <div className="font-display font-extrabold text-2xl tabular-nums"
              style={{ color: 'rgb(var(--best))' }}>
              {acc.toFixed(1)}<span className="text-base">%</span>
            </div>
          </div>
          <div className="flex items-baseline gap-1.5 mb-3">
            <span className="text-[11px] text-dim">Rating estimado</span>
            <span className="font-display font-bold text-base tabular-nums">~{side.estRating}</span>
          </div>

          <div className="space-y-1">
            {CAT_ORDER.map((c) => (
              <div key={c} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-dim">
                  <i className="w-2 h-2 rounded-full inline-block" style={{ background: CAT_META[c].color }} />
                  {CAT_META[c].label}
                </span>
                <span className="font-semibold tabular-nums">{side.cats[c]}</span>
              </div>
            ))}
          </div>

          <div className="mt-3 pt-2 border-t brd flex items-center justify-between text-[11px] text-dim">
            <span>Perda média</span>
            <span className="font-medium tabular-nums">{Math.round(side.avgCpLoss)} cp</span>
          </div>
        </>
      )}
    </div>
  );
}

const RANK_META = [
  { label: '1º — melhor', color: '#14b8a6' },
  { label: '2º melhor', color: '#f5b400' },
  { label: '3º melhor', color: '#3ddc6f' },
];
const PIECE_NAMES = { P: 'Peão', N: 'Cavalo', B: 'Bispo', R: 'Torre', Q: 'Dama', K: 'Rei' };

function signedCp(line, turn) {
  if (line.mate != null) return line.mate > 0 ? 100000 - line.mate : -100000 - line.mate;
  return line.cp || 0;
}

function fmtDelta(sug) {
  if (sug.rank === 0) return sug.line.mate != null ? `M${Math.abs(sug.line.mate)}` : '0.00';
  if (sug.line.mate != null) return `M${Math.abs(sug.line.mate)}`;
  const v = sug.delta / 100;
  return (v > 0 ? '+' : '') + v.toFixed(2);
}

function MoveRow({ rank, sug, analyzing, voiceOn, speaking, onSpeak }) {
  const meta = RANK_META[rank];
  if (!sug) {
    return rank === 0 ? (
      <div className="surface rounded-2xl p-3.5 border brd flex items-center gap-2 text-sm text-dim">
        {analyzing ? <><Loader2 size={14} className="spin" /> Calculando…</> : '—'}
      </div>
    ) : null;
  }
  const bad = rank > 0 && sug.delta < 0;
  return (
    <div className="surface rounded-2xl px-3.5 py-2.5 border brd flex items-center gap-3"
      style={{ borderColor: meta.color }}>
      <span className="w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-[11px] font-bold text-white"
        style={{ background: meta.color }}>{rank + 1}</span>
      <div className="min-w-0 flex-1">
        <div className="text-[10px] uppercase tracking-wide text-dim">{sug.piece}</div>
        <div className="font-display font-extrabold text-base truncate">{sug.san}</div>
      </div>
      {voiceOn && (
        <button onClick={onSpeak} disabled={speaking}
          className="w-8 h-8 shrink-0 rounded-full surface-2 flex items-center justify-center active:scale-95 transition disabled:opacity-60">
          {speaking ? <Loader2 size={14} className="spin" /> : <Volume2 size={14} />}
        </button>
      )}
      <div className="text-right shrink-0">
        <div className="text-[10px] text-dim uppercase tracking-wide">Posição</div>
        <div className="font-semibold text-sm tabular-nums" style={{ color: meta.color }}>
          {sug.winPct.toFixed(0)}%
        </div>
        <div className="text-[10px] tabular-nums" style={{ color: bad ? '#ef4444' : 'rgb(var(--text-dim))' }}>
          {fmtDelta(sug)}
        </div>
      </div>
    </div>
  );
}

function statusText(status) {
  if (status.type === 'checkmate') return `Xeque-mate — ${status.winner === 'w' ? 'Brancas' : 'Pretas'} vencem`;
  if (status.type === 'stalemate') return 'Empate por afogamento (stalemate)';
  if (status.type === 'fifty') return 'Empate pela regra dos 50 lances';
  return 'Empate por material insuficiente';
}

function fmtEval(line) {
  if (line.mate != null) return `M${Math.abs(line.mate)}`;
  const v = (line.cp || 0) / 100;
  return (v > 0 ? '+' : '') + v.toFixed(1);
}
