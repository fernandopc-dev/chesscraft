import { useMemo } from 'react';
import { X } from 'lucide-react';
import { computePlies, buildReport } from '../chess/report';
import { QUALITY, QUALITY_ORDER } from '../chess/quality';

const CAT_LABELS = {
  brilliant: 'Brilhantes', best: 'Melhores', good: 'Boas',
  inaccuracy: 'Imprecisões', mistake: 'Erros', blunder: 'Erros graves',
};
const CAT_META = Object.fromEntries(QUALITY_ORDER.map((k) => [k, { label: CAT_LABELS[k], color: QUALITY[k].color }]));
const CAT_ORDER = QUALITY_ORDER;

export default function ReportModal({ moves, evals, history, onClose }) {
  const report = useMemo(() => buildReport(computePlies(moves, evals, history)), [moves, evals, history]);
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
