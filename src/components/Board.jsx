import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { generateMoves, squareName, colorOf } from '../chess/engine';

const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };

function Piece({ p, size }) {
  const white = colorOf(p) === 'w';
  return (
    <span
      className="select-none leading-none pointer-events-none"
      style={{
        fontSize: size * 0.8,
        lineHeight: 1,
        color: white ? '#f8fafc' : '#0b1220',
        textShadow: white
          ? '0 1px 2px rgba(0,0,0,.45), 0 0 1px rgba(15,23,42,.9)'
          : '0 1px 2px rgba(0,0,0,.35), 0 0 1px rgba(255,255,255,.35)',
      }}
    >
      {GLYPH[p.toLowerCase()]}
    </span>
  );
}

// highlights: { [idx]: { color: 'best'|'second'|'last' } }
// arrows: [{ from, to, color }]  — desenhadas por cima do tabuleiro
export default function Board({
  position,
  orientation = 'w',
  showCoords = false,
  highlights = {},
  interactive = false,
  disabled = false,
  arrows = [],
  onMove,
}) {
  const [selected, setSelected] = useState(null);
  const [promo, setPromo] = useState(null); // { from, to, options:[move] }
  const wrapRef = useRef(null);
  const [size, setSize] = useState(0);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize(Math.max(0, Math.floor(Math.min(r.width, r.height))));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // limpa seleção quando a posição muda externamente
  useEffect(() => { setSelected(null); setPromo(null); }, [position]);

  const legal = useMemo(
    () => (interactive ? generateMoves(position) : []),
    [interactive, position]
  );

  const targets = useMemo(() => {
    if (selected == null) return {};
    const map = {};
    legal.filter((m) => m.from === selected).forEach((m) => { map[m.to] = true; });
    return map;
  }, [selected, legal]);

  const order = [];
  if (orientation === 'w') {
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) order.push(r * 8 + c);
  } else {
    for (let r = 7; r >= 0; r--) for (let c = 7; c >= 0; c--) order.push(r * 8 + c);
  }

  const HL = {
    best: 'rgb(var(--best))',
    second: 'rgb(var(--second))',
    last: 'rgb(var(--text-dim))',
  };

  const cell = size / 8;

  function tap(idx) {
    if (!interactive || disabled || promo) return;
    const piece = position.board[idx];
    if (selected == null) {
      if (piece && colorOf(piece) === position.turn) setSelected(idx);
      return;
    }
    if (idx === selected) { setSelected(null); return; }
    const ms = legal.filter((m) => m.from === selected && m.to === idx);
    if (ms.length) {
      if (ms.length > 1 && ms.some((m) => m.promo)) {
        setPromo({ from: selected, to: idx, options: ms });
      } else {
        setSelected(null);
        onMove && onMove(ms[0]);
      }
      return;
    }
    if (piece && colorOf(piece) === position.turn) setSelected(idx);
    else setSelected(null);
  }

  function choosePromo(m) {
    setPromo(null);
    setSelected(null);
    onMove && onMove(m);
  }

  return (
    <div ref={wrapRef} className="w-full h-full min-w-0 min-h-0 overflow-hidden flex items-center justify-center">
      <div
        className="relative rounded-xl overflow-hidden shadow-lg brd border"
        style={{ width: size || '100%', height: size || 'auto' }}
      >
        <div
          className="grid"
          style={{
            gridTemplateColumns: `repeat(8, ${cell}px)`,
            gridTemplateRows: `repeat(8, ${cell}px)`,
          }}
        >
          {order.map((idx) => {
            const r = Math.floor(idx / 8), c = idx % 8;
            const light = (r + c) % 2 === 0;
            const p = position.board[idx];
            const hl = highlights[idx];
            const isSel = selected === idx;
            const isTarget = targets[idx];
            return (
              <div
                key={idx}
                onClick={() => tap(idx)}
                className="relative flex items-center justify-center no-tap"
                style={{
                  width: cell, height: cell,
                  background: light ? 'rgb(var(--sq-light))' : 'rgb(var(--sq-dark))',
                }}
              >
                {hl && (
                  <div
                    className="absolute inset-0"
                    style={{
                      background: hl.color[0] === '#' || hl.color.startsWith('rgb') ? hl.color : HL[hl.color],
                      opacity: hl.opacity ?? (hl.color === 'last' ? 0.28 : 0.5),
                    }}
                  />
                )}
                {isSel && (
                  <div className="absolute inset-0" style={{ backgroundColor: 'rgba(59,130,246,.34)' }} />
                )}
                {showCoords && (
                  <span
                    className="absolute bottom-0 right-0.5 font-medium pointer-events-none"
                    style={{
                      fontSize: Math.max(7, cell * 0.18),
                      lineHeight: 1,
                      color: light ? 'rgba(15,23,42,.5)' : 'rgba(248,250,252,.6)',
                    }}
                  >
                    {squareName(idx)}
                  </span>
                )}
                {isTarget && !p && (
                  <div className="absolute rounded-full pointer-events-none"
                    style={{ width: cell * 0.28, height: cell * 0.28, background: 'rgba(59,130,246,.55)' }} />
                )}
                {isTarget && p && (
                  <div className="absolute rounded-full pointer-events-none"
                    style={{ inset: cell * 0.06, border: '3px solid rgba(59,130,246,.6)' }} />
                )}
                {p && <Piece p={p} size={cell} />}
              </div>
            );
          })}
        </div>

        {arrows.length > 0 && size > 0 && (
          <Arrows arrows={arrows} cell={cell} orientation={orientation} />
        )}

        {promo && (
          <div className="absolute inset-0 z-10 flex items-center justify-center"
            style={{ background: 'rgba(0,0,0,.55)' }}
            onClick={() => { setPromo(null); setSelected(null); }}>
            <div className="surface rounded-2xl p-3 flex gap-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              {promo.options.filter((m) => m.promo).map((m) => (
                <button key={m.promo} onClick={() => choosePromo(m)}
                  className="w-14 h-14 rounded-xl surface-2 flex items-center justify-center active:scale-95 transition">
                  <span style={{ fontSize: 34, color: position.turn === 'w' ? '#f8fafc' : '#0b1220',
                    textShadow: '0 1px 2px rgba(0,0,0,.4),0 0 1px rgba(120,120,120,.8)' }}>
                    {GLYPH[m.promo]}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// Setas desenhadas por cima do tabuleiro (não bloqueiam o toque nas casas).
// arrows: [{ from, to, color, opacity?, width? }] — from/to são índices 0..63.
function Arrows({ arrows, cell, orientation }) {
  const center = (idx) => {
    let r = Math.floor(idx / 8), c = idx % 8;
    if (orientation !== 'w') { r = 7 - r; c = 7 - c; }
    return [c * cell + cell / 2, r * cell + cell / 2];
  };
  const total = cell * 8;
  return (
    <svg className="absolute inset-0 pointer-events-none" width={total} height={total}
      viewBox={`0 0 ${total} ${total}`}>
      {arrows.map((a, i) => {
        const [x1, y1] = center(a.from);
        const [x2, y2] = center(a.to);
        const dx = x2 - x1, dy = y2 - y1;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len, uy = dy / len;
        const w = (a.width ?? 0.17) * cell;
        const head = w * 2.3;
        const sx = x1 + ux * cell * 0.18, sy = y1 + uy * cell * 0.18;
        const bx = x2 - ux * head, by = y2 - uy * head;
        const px = -uy, py = ux;
        return (
          <g key={i} opacity={a.opacity ?? 0.8}>
            <line x1={sx} y1={sy} x2={bx} y2={by} stroke={a.color} strokeWidth={w} strokeLinecap="round" />
            <polygon fill={a.color}
              points={`${x2},${y2} ${bx + px * head * 0.75},${by + py * head * 0.75} ${bx - px * head * 0.75},${by - py * head * 0.75}`} />
          </g>
        );
      })}
    </svg>
  );
}
