import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Settings as SettingsIcon, RotateCcw, Undo2, ChevronDown, Loader2, FlipVertical2, BarChart3, Lightbulb, Volume2, Swords, ShieldAlert, EyeOff, Trophy } from 'lucide-react';
import Board from '../components/Board';
import { useSettings } from '../store';
import {
  parseFEN, toFEN, makeMove, toSAN, toUci, uciToMove, gameStatus, inCheck, START_FEN,
} from '../chess/engine';
import { nullMovePos, piecesInDanger, describeThreat, PIECE_PT } from '../chess/threats';
import { getEngine, depthForElo } from '../chess/stockfish';
import { depthForProfile, timeoutForProfile } from '../chess/profiles';
import { winPercent } from '../chess/report';
import ReportModal from '../components/ReportModal';
import { QUALITY, QUALITY_ORDER, classifyMove } from '../chess/quality';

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

// Nível de análise: quanto o motor calcula antes de sugerir. Internamente
// continua salvo como "rating" (mesmos valores de antes, mesma profundidade).
const LEVELS = [
  { rating: 800, label: 'Rápida' },
  { rating: 1000, label: 'Leve' },
  { rating: 1200, label: 'Normal' },
  { rating: 1600, label: 'Boa' },
  { rating: 2000, label: 'Forte' },
  { rating: 2400, label: 'Máxima' },
];
function levelFor(rating) {
  const d = depthForElo(rating);
  return LEVELS.find((l) => depthForElo(l.rating) === d) || LEVELS[2];
}

// mode: undefined = análise normal (sugestões) | 'threats' = treino de ameaças,
// em que o app mostra o que o adversário ameaça e a sugestão só aparece quando
// você pede, naquela jogada.
export default function Analyze({ mode }) {
  const training = mode === 'threats';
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
  // No treino você tem um lado fixo: as ameaças são sempre contra as SUAS peças.
  const myColor = settings.trainColor === 'b' ? 'b' : 'w';
  const playAs = training ? myColor : (settings.playAs || 'both');
  const orientation = playAs === 'both' ? (settings.invert ? 'b' : 'w') : playAs;
  const suggestOn = !!settings.suggestOn;
  const sideMatches = playAs === 'both' || pos.turn === playAs;
  const [revealedAt, setRevealedAt] = useState(-1); // treino: posição em que você pediu a sugestão
  const revealed = training && revealedAt === history.length - 1;
  const showSuggestions = training ? (sideMatches && revealed) : (suggestOn && sideMatches);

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
    // Sempre força máxima: no Stockfish 10 o "Skill Level" distorce as próprias
    // avaliações. O rating escolhido só controla a profundidade (depth).
    engine.analyze(fen, { full: true, depth, multipv: 3, timeout: timeoutForProfile(profile) })
      .then((res) => {
        if (id !== reqId.current) return;
        setAnalysis({ fen, ...res, turn: pos.turn });
        setAnalyzing(false);
        const l0 = res.lines?.[0];
        setEvals((ev) => {
          const copy = ev.slice();
          copy[idx] = l0
            ? { cp: l0.cp, mate: l0.mate, bestUci: l0.uci, pv: l0.pv }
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

  // Treino: analisa a posição como se você passasse a vez -> ameaça do adversário.
  const [threatRes, setThreatRes] = useState(null);
  const inCheckNow = useMemo(() => inCheck(pos, pos.turn), [pos]);
  useEffect(() => {
    setThreatRes(null);
    if (!training || status.over || !sideMatches || inCheckNow) return;
    const fen = toFEN(pos);
    let alive = true;
    engine.analyze(toFEN(nullMovePos(pos)), { full: true, depth: Math.min(depth, 12), multipv: 1, timeout: 8000 })
      .then((res) => { if (alive) setThreatRes({ fen, line: res.lines?.[0] || null }); })
      .catch(() => {});
    return () => { alive = false; };
  }, [training, pos, status.over, sideMatches, inCheckNow, depth, engine]);

  const danger = useMemo(
    () => (training && sideMatches && !status.over ? piecesInDanger(pos) : []),
    [training, sideMatches, status.over, pos],
  );
  const threat = useMemo(() => {
    if (!threatRes || !analysis || threatRes.fen !== analysis.fen) return null;
    return describeThreat(pos, threatRes.line, analysis.lines?.[0]);
  }, [threatRes, analysis, pos]);
  const threatPending = training && sideMatches && !status.over && !inCheckNow
    && (!threatRes || !analysis || threatRes.fen !== analysis.fen);

  const suggestions = useMemo(() => {
    if (!analysis || status.over || !showSuggestions) return [];
    const lines = analysis.lines || [];
    const top = lines[0];
    const topCp = top ? signedCp(top, pos.turn) : 0;
    const topWin = winPercent(topCp);
    return lines.slice(0, 3).map((line, i) => {
      const mv = uciToMove(pos, line.uci);
      if (!mv) return null;
      const cp = signedCp(line, pos.turn);
      const winPct = winPercent(cp);
      return {
        line,
        move: mv,
        san: toSAN(pos, mv),
        piece: PIECE_NAMES[pos.board[mv.from].toUpperCase()],
        delta: i === 0 ? 0 : cp - topCp,
        winPct,
        quality: classifyMove({
          drop: i === 0 ? 0 : Math.max(0, topWin - winPct),
          winBefore: topWin,
          winAfter: winPct,
          pos,
          pv: line.pv,
          isTop: i === 0,
        }),
        rank: i,
      };
    }).filter(Boolean);
  }, [analysis, pos, status.over, showSuggestions]);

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
    if (training && !status.over) {
      danger.forEach((d) => { hl[d.idx] = { color: '#f97316', opacity: 0.5 }; });
      if (threat) {
        hl[threat.move.from] = { color: '#ef4444', opacity: 0.35 };
        hl[threat.move.to] = { color: '#ef4444', opacity: 0.45 };
      }
    }
    if (!status.over) {
      // desenha do 3º para o 1º, assim o melhor lance fica por cima nas casas em comum
      suggestions.slice(0, suggestionCount).reverse().forEach((s) => {
        if (!s.move) return;
        const color = QUALITY[s.quality].color;
        const opacity = s.rank === 0 ? 0.6 : 0.42;
        hl[s.move.from] = { color, opacity };
        if (detailLevel === 'full') hl[s.move.to] = { color, opacity };
      });
    }
    return hl;
  }, [lastMove, suggestions, status.over, suggestionCount, detailLevel, reply, training, danger, threat]);

  // Setas opcionais (Configurações → Setas nas sugestões).
  const arrows = useMemo(() => {
    if (status.over) return [];
    const out = [];
    if (training && threat) out.push({ from: threat.move.from, to: threat.move.to, color: '#ef4444', opacity: 0.85, width: 0.17 });
    if (!settings.arrows) return out;
    if (reply) out.push({ from: reply.move.from, to: reply.move.to, color: '#ef4444', opacity: 0.5, width: 0.12 });
    suggestions.slice(0, suggestionCount).reverse().forEach((s) => {
      out.push({
        from: s.move.from, to: s.move.to, color: QUALITY[s.quality].color,
        opacity: s.rank === 0 ? 0.9 : 0.7, width: s.rank === 0 ? 0.19 : 0.14,
      });
    });
    return out;
  }, [settings.arrows, status.over, suggestions, suggestionCount, reply, training, threat]);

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
            <span className="text-[10px] text-dim font-medium hidden xs:inline">Análise</span>
            <span className="font-display font-bold text-sm whitespace-nowrap">{levelFor(rating).label}</span>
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

          <button onClick={() => nav('/rating')} title="Evolução de rating"
            className="w-9 h-9 rounded-xl surface border brd flex items-center justify-center active:scale-95 transition shrink-0">
            <Trophy size={17} color="#f5b400" />
          </button>
          <button onClick={() => nav(training ? '/' : '/treino')}
            title={training ? 'Voltar à análise com sugestões' : 'Treino de ameaças'}
            className="w-9 h-9 rounded-xl border flex items-center justify-center active:scale-95 transition shrink-0"
            style={{
              background: training ? '#ef4444' : 'rgb(var(--surface))',
              borderColor: training ? '#ef4444' : 'rgb(var(--border))',
            }}>
            <ShieldAlert size={17} color={training ? '#fff' : undefined} />
          </button>
          <button onClick={() => nav('/settings')}
            className="w-9 h-9 rounded-xl surface border brd flex items-center justify-center active:scale-95 transition shrink-0">
            <SettingsIcon size={17} />
          </button>
        </div>

        {/* Toolbar row */}
        <div className="mt-1.5 flex items-center gap-2">
          {training ? (
          <button onClick={() => setRevealedAt(revealed ? -1 : history.length - 1)}
            disabled={status.over || !sideMatches}
            className="flex-1 h-9 rounded-xl border flex items-center justify-center gap-1.5 active:scale-95 transition min-w-0 disabled:opacity-40"
            style={{
              background: revealed ? 'rgb(var(--surface))' : 'rgb(var(--color-primary))',
              borderColor: revealed ? 'rgb(var(--border))' : 'rgb(var(--color-primary))',
            }}>
            {revealed ? <EyeOff size={16} className="shrink-0" /> : <Lightbulb size={16} color="#fff" className="shrink-0" />}
            <span className="text-[11px] font-semibold truncate" style={{ color: revealed ? undefined : '#fff' }}>
              {revealed ? 'Ocultar sugestão' : 'Ver sugestão'}
            </span>
          </button>
          ) : (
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
          )}
          <button onClick={() => (training
              ? update({ trainColor: myColor === 'w' ? 'b' : 'w' })
              : update({ invert: !settings.invert }))}
            disabled={!training && playAs !== 'both'}
            title={training ? 'Trocar o lado que você joga' : 'Inverter visão'}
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
          <button onClick={() => nav('/play')}
            title="Jogar contra o computador"
            className="w-9 h-9 rounded-xl surface border brd flex items-center justify-center active:scale-95 transition shrink-0">
            <Swords size={16} />
          </button>
          <button onClick={() => setReportOpen(true)}
            title="Relatório da partida"
            className="w-9 h-9 rounded-xl surface border brd flex items-center justify-center active:scale-95 transition shrink-0">
            <BarChart3 size={16} />
          </button>
        </div>

        {ratingOpen && (
          <div className="mt-2 surface border brd rounded-xl p-2 rise">
            <div className="text-[11px] text-dim px-1 pb-1.5">
              Quanto o motor calcula antes de sugerir. Mais forte = sugestões mais confiáveis, porém mais lentas.
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {LEVELS.map((l) => {
                const on = levelFor(rating).rating === l.rating;
                return (
                  <button key={l.rating}
                    onClick={() => { update({ rating: l.rating }); setRatingOpen(false); }}
                    className="h-11 rounded-lg transition active:scale-95 flex flex-col items-center justify-center leading-tight"
                    style={{
                      background: on ? 'rgb(var(--color-primary))' : 'rgb(var(--surface-2))',
                      color: on ? '#fff' : undefined,
                    }}>
                    <span className="text-sm font-semibold">{l.label}</span>
                    <span className="text-[10px] opacity-70">profundidade {depthForProfile(depthForElo(l.rating), profile)}</span>
                  </button>
                );
              })}
            </div>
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
          arrows={arrows}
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
        {!training && playAs !== 'both' && (
          <div className="flex items-center gap-1.5 px-3 h-6 rounded-full surface-2">
            <span className="text-[10px] font-medium text-dim tracking-wide">
              Sugestões só para {playAs === 'w' ? 'Brancas' : 'Pretas'}
            </span>
          </div>
        )}
        {training && (
          <div className="flex items-center gap-1.5 px-3 h-6 rounded-full" style={{ background: 'rgba(239,68,68,.15)' }}>
            <ShieldAlert size={11} color="#ef4444" />
            <span className="text-[10px] font-semibold tracking-wide" style={{ color: '#ef4444' }}>
              Treino · você joga de {myColor === 'w' ? 'Brancas' : 'Pretas'}
            </span>
          </div>
        )}
        {!training && !suggestOn && (
          <button onClick={() => update({ suggestOn: true })}
            className="flex items-center gap-1.5 px-3 h-6 rounded-full surface-2 active:scale-95 transition">
            <Lightbulb size={11} className="text-dim" />
            <span className="text-[10px] font-medium text-dim tracking-wide">Sugestões desligadas</span>
          </button>
        )}
      </div>

      {/* Bottom: best moves */}
      <footer className="shrink-0 px-3 pt-1 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] overflow-y-auto max-h-[40vh]">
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
        ) : training ? (
          !sideMatches ? (
            <div className="surface rounded-2xl p-3.5 border brd text-sm text-dim text-center">
              Vez do adversário: faça o lance das {myColor === 'w' ? 'Pretas' : 'Brancas'} no tabuleiro.
              Depois eu mostro o que esse lance ameaça contra você.
            </div>
          ) : (
            <div className="space-y-1.5">
              <ThreatCard threat={threat} danger={danger} pending={threatPending} inCheck={inCheckNow} />
              {revealed && (
                !suggestions.length ? (
                  <div className="surface rounded-xl px-3 h-12 border brd flex items-center gap-2 text-xs text-dim">
                    {analyzing ? <><Loader2 size={13} className="spin" /> Calculando…</> : '—'}
                  </div>
                ) : (
                  <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${suggestionCount}, minmax(0, 1fr))` }}>
                    {suggestions.slice(0, suggestionCount).map((s, i) => (
                      <MoveChip key={i} sug={s}
                        voiceOn={!!settings.voiceOn}
                        speaking={speakingRank === i}
                        onSpeak={() => speakSuggestion(s, i)} />
                    ))}
                  </div>
                )
              )}
            </div>
          )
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
            {!suggestions.length ? (
              <div className="surface rounded-xl px-3 h-12 border brd flex items-center gap-2 text-xs text-dim">
                {analyzing ? <><Loader2 size={13} className="spin" /> Calculando…</> : '—'}
              </div>
            ) : (
              <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${suggestionCount}, minmax(0, 1fr))` }}>
                {suggestions.slice(0, suggestionCount).map((s, i) => (
                  <MoveChip key={i} sug={s}
                    voiceOn={!!settings.voiceOn}
                    speaking={speakingRank === i}
                    onSpeak={() => speakSuggestion(s, i)} />
                ))}
              </div>
            )}
            {reply && (
              <div className="surface rounded-xl px-3 py-1.5 border brd flex items-center gap-2 text-[11px] text-dim">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: '#ef4444', opacity: 0.55 }} />
                Resposta provável do adversário: <span className="font-semibold" style={{ color: 'rgb(var(--text))' }}>{reply.san}</span>
              </div>
            )}
          </div>
        )}
      </footer>

      {reportOpen && (
        <ReportModal moves={moves} evals={evals} history={history} onClose={() => setReportOpen(false)} />
      )}
    </div>
  );
}

function ThreatCard({ threat, danger, pending, inCheck }) {
  const items = [];
  if (inCheck) items.push({ color: '#ef4444', text: 'Você está em xeque — resolva o xeque primeiro.' });
  if (threat) items.push({ color: '#ef4444', text: `Adversário ${threat.text}`, sub: threat.detail });
  danger.forEach((d) => {
    if (threat && threat.move.to === d.idx) return; // já citada na ameaça principal
    items.push({
      color: '#f97316',
      text: `Seu ${PIECE_PT[d.piece]} em ${d.square} está ${d.defended ? 'atacado por uma peça de menor valor' : 'atacado e sem defesa'}`,
    });
  });
  return (
    <div className="surface rounded-xl px-3 py-2 border brd text-xs space-y-1">
      {items.length ? items.map((it, i) => (
        <div key={i} className="flex items-start gap-2">
          <span className="w-2.5 h-2.5 rounded-full shrink-0 mt-0.5" style={{ background: it.color }} />
          <span>
            <span className="font-semibold">{it.text}</span>
            {it.sub && <span className="text-dim"> · {it.sub}</span>}
          </span>
        </div>
      )) : pending ? (
        <div className="flex items-center gap-2 text-dim"><Loader2 size={13} className="spin" /> Procurando ameaças…</div>
      ) : (
        <div className="text-dim">Nenhuma ameaça imediata. Qual é o seu plano?</div>
      )}
      {items.length > 0 && pending && (
        <div className="flex items-center gap-2 text-dim"><Loader2 size={12} className="spin" /> Procurando mais ameaças…</div>
      )}
    </div>
  );
}

const PIECE_NAMES = { P: 'Peão', N: 'Cavalo', B: 'Bispo', R: 'Torre', Q: 'Dama', K: 'Rei' };

function signedCp(line, turn) {
  if (line.mate != null) return line.mate > 0 ? 100000 - line.mate : -100000 - line.mate;
  return line.cp || 0;
}

function MoveChip({ sug, voiceOn, speaking, onSpeak }) {
  const q = QUALITY[sug.quality];
  const Tag = voiceOn ? 'button' : 'div';
  return (
    <Tag onClick={voiceOn ? onSpeak : undefined} disabled={voiceOn ? speaking : undefined}
      className="surface rounded-xl px-2 py-1.5 border-2 min-w-0 text-left active:scale-95 transition"
      style={{ borderColor: q.color }}>
      <div className="flex items-center gap-1 min-w-0">
        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: q.color }} />
        <span className="text-[10px] font-semibold uppercase tracking-wide truncate" style={{ color: q.color }}>{q.label}</span>
        {voiceOn && (speaking
          ? <Loader2 size={11} className="spin ml-auto shrink-0 text-dim" />
          : <Volume2 size={11} className="ml-auto shrink-0 text-dim" />)}
      </div>
      <div className="flex items-baseline justify-between gap-1 mt-0.5">
        <span className="font-display font-extrabold text-[15px] truncate">{sug.san}</span>
        <span className="text-[11px] font-semibold tabular-nums shrink-0 text-dim">{sug.winPct.toFixed(0)}%</span>
      </div>
    </Tag>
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
