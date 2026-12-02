import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Sun, Moon } from 'lucide-react';
import { useSettings } from '../store';
import { PROFILES } from '../chess/profiles';

function Toggle({ value, onChange }) {
  return (
    <button onClick={() => onChange(!value)}
      className="w-12 h-7 rounded-full transition relative shrink-0"
      style={{ background: value ? 'rgb(var(--color-primary))' : 'rgb(var(--surface-2))' }}>
      <span className="absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all"
        style={{ left: value ? '22px' : '2px' }} />
    </button>
  );
}

function Row({ title, desc, children }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div>
        <div className="text-[15px] font-medium">{title}</div>
        {desc && <div className="text-xs text-dim mt-0.5">{desc}</div>}
      </div>
      {children}
    </div>
  );
}

export default function Settings() {
  const nav = useNavigate();
  const { settings, update } = useSettings();

  return (
    <div className="h-full overflow-y-auto pt-[env(safe-area-inset-top)]">
      <div className="max-w-md mx-auto px-5 pb-10">
        <div className="flex items-center gap-3 py-4">
          <button onClick={() => nav(-1)} className="w-9 h-9 rounded-lg surface-2 flex items-center justify-center active:scale-95 transition">
            <ArrowLeft size={18} />
          </button>
          <h1 className="font-display text-xl font-extrabold">Configurações</h1>
        </div>

        <div className="surface rounded-2xl px-4 border brd divide-y" style={{ borderColor: 'rgb(var(--border))' }}>
          <Row title="Tema" desc="Modo claro ou escuro">
            <div className="flex gap-1 surface-2 rounded-xl p-1">
              <button onClick={() => update({ theme: 'light' })}
                className="w-9 h-8 rounded-lg flex items-center justify-center transition"
                style={{ background: settings.theme === 'light' ? 'rgb(var(--color-primary))' : 'transparent' }}>
                <Sun size={16} color={settings.theme === 'light' ? '#fff' : undefined} />
              </button>
              <button onClick={() => update({ theme: 'dark' })}
                className="w-9 h-8 rounded-lg flex items-center justify-center transition"
                style={{ background: settings.theme === 'dark' ? 'rgb(var(--color-primary))' : 'transparent' }}>
                <Moon size={16} color={settings.theme === 'dark' ? '#fff' : undefined} />
              </button>
            </div>
          </Row>

          <Row title="Coordenadas" desc="Mostrar o nome em cada casa (a1, e4…)">
            <Toggle value={settings.showCoords} onChange={(v) => update({ showCoords: v })} />
          </Row>

          <Row title="Perfil de análise" desc="Quanto tempo/profundidade extra o motor usa para calcular as sugestões">
            <div className="flex gap-1 surface-2 rounded-xl p-1">
              {Object.values(PROFILES).map((p) => (
                <button key={p.key} onClick={() => update({ profile: p.key })}
                  className="px-2.5 h-8 rounded-lg text-xs font-semibold transition"
                  style={{
                    background: (settings.profile ?? 'padrao') === p.key ? 'rgb(var(--color-primary))' : 'transparent',
                    color: (settings.profile ?? 'padrao') === p.key ? '#fff' : undefined,
                  }}>
                  {p.label}
                </button>
              ))}
            </div>
          </Row>

          <Row title="Sugestões exibidas" desc="Quantas das 3 opções calculadas aparecem na tela">
            <div className="flex gap-1 surface-2 rounded-xl p-1">
              {[1, 2, 3].map((n) => (
                <button key={n} onClick={() => update({ suggestionCount: n })}
                  className="w-9 h-8 rounded-lg text-xs font-semibold transition"
                  style={{
                    background: (settings.suggestionCount ?? 3) === n ? 'rgb(var(--color-primary))' : 'transparent',
                    color: (settings.suggestionCount ?? 3) === n ? '#fff' : undefined,
                  }}>
                  {n}
                </button>
              ))}
            </div>
          </Row>

          <Row title="Nível de detalhe" desc="Só a casa de origem, ou origem e destino da jogada">
            <div className="flex gap-1 surface-2 rounded-xl p-1">
              <button onClick={() => update({ detailLevel: 'piece' })}
                className="px-2.5 h-8 rounded-lg text-xs font-semibold transition"
                style={{
                  background: (settings.detailLevel ?? 'full') === 'piece' ? 'rgb(var(--color-primary))' : 'transparent',
                  color: (settings.detailLevel ?? 'full') === 'piece' ? '#fff' : undefined,
                }}>
                Só a peça
              </button>
              <button onClick={() => update({ detailLevel: 'full' })}
                className="px-2.5 h-8 rounded-lg text-xs font-semibold transition"
                style={{
                  background: (settings.detailLevel ?? 'full') === 'full' ? 'rgb(var(--color-primary))' : 'transparent',
                  color: (settings.detailLevel ?? 'full') === 'full' ? '#fff' : undefined,
                }}>
                Origem e destino
              </button>
            </div>
          </Row>

          <Row title="Prever resposta do adversário" desc="Mostra em vermelho translúcido a resposta mais provável ao seu melhor lance">
            <Toggle value={settings.showReply} onChange={(v) => update({ showReply: v })} />
          </Row>

          <Row title="Modo de voz" desc="Adiciona um botão para ouvir o melhor lance em voz alta">
            <Toggle value={settings.voiceOn} onChange={(v) => update({ voiceOn: v })} />
          </Row>

          <Row title="Ver sugestões de" desc="Você move as duas cores — escolha de qual lado mostrar as jogadas do motor">
            <div className="flex gap-1 surface-2 rounded-xl p-1">
              <button onClick={() => update({ playAs: 'both' })}
                className="px-2.5 h-8 rounded-lg text-xs font-semibold transition"
                style={{
                  background: (settings.playAs ?? 'both') === 'both' ? 'rgb(var(--color-primary))' : 'transparent',
                  color: (settings.playAs ?? 'both') === 'both' ? '#fff' : undefined,
                }}>
                Ambos
              </button>
              <button onClick={() => update({ playAs: 'w' })}
                className="px-2.5 h-8 rounded-lg text-xs font-semibold transition"
                style={{
                  background: settings.playAs === 'w' ? 'rgb(var(--color-primary))' : 'transparent',
                  color: settings.playAs === 'w' ? '#fff' : undefined,
                }}>
                Brancas
              </button>
              <button onClick={() => update({ playAs: 'b' })}
                className="px-2.5 h-8 rounded-lg text-xs font-semibold transition"
                style={{
                  background: settings.playAs === 'b' ? 'rgb(var(--color-primary))' : 'transparent',
                  color: settings.playAs === 'b' ? '#fff' : undefined,
                }}>
                Pretas
              </button>
            </div>
          </Row>

          <Row title="Inverter tabuleiro" desc={(settings.playAs ?? 'both') !== 'both' ? 'Automático conforme o lado escolhido acima' : 'Pretas embaixo em vez de brancas'}>
            <div className={(settings.playAs ?? 'both') !== 'both' ? 'opacity-40 pointer-events-none' : ''}>
              <Toggle value={settings.invert} onChange={(v) => update({ invert: v })} />
            </div>
          </Row>

          <Row title="Sugestões" desc="Mostrar as jogadas do motor no tabuleiro (também dá pra ligar/desligar direto na tela de análise)">
            <Toggle value={settings.suggestOn} onChange={(v) => update({ suggestOn: v })} />
          </Row>
        </div>

        <div className="mt-5 surface rounded-2xl p-4 border brd">
          <div className="flex items-center gap-3 text-xs">
            <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded-full inline-block" style={{ background: 'rgb(var(--best))' }} /> Melhor resposta</span>
            <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded-full inline-block" style={{ background: 'rgb(var(--second))' }} /> 2ª melhor</span>
          </div>
        </div>
      </div>
    </div>
  );
}
