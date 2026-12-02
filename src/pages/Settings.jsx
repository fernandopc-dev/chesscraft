import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Sun, Moon, Download, Share, CheckCircle2 } from 'lucide-react';
import { installState, onInstallChange, promptInstall } from '../install';
import { useSettings } from '../store';
import { PROFILES } from '../chess/profiles';
import { QUALITY, QUALITY_ORDER } from '../chess/quality';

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

function InstallCard() {
  const [st, setSt] = useState(installState);
  useEffect(() => onInstallChange(() => setSt(installState())), []);

  if (st.installed) {
    return (
      <div className="mb-4 surface rounded-2xl p-4 border brd flex items-center gap-3 text-sm">
        <CheckCircle2 size={18} style={{ color: '#4ade80' }} /> App instalado neste aparelho.
      </div>
    );
  }
  return (
    <div className="mb-4 surface rounded-2xl p-4 border brd">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-[15px] font-medium">Instalar como app</div>
          <div className="text-xs text-dim mt-0.5">Ícone na tela inicial, abre em tela cheia e funciona sem internet</div>
        </div>
        {st.canPrompt && (
          <button onClick={promptInstall}
            className="h-9 px-3 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 active:scale-95 transition shrink-0"
            style={{ background: 'rgb(var(--color-primary))' }}>
            <Download size={14} /> Instalar
          </button>
        )}
      </div>
      {!st.canPrompt && (
        <div className="mt-3 text-xs text-dim leading-relaxed surface-2 rounded-xl p-3">
          {st.local ? (
            <>Você abriu o arquivo direto do computador. Para instalar, abra o site
              <b style={{ color: 'rgb(var(--text))' }}> fernandopc-dev.github.io/chesscraft</b> no navegador.</>
          ) : st.ios ? (
            <>No Safari, toque em <Share size={12} className="inline -mt-0.5" /> <b style={{ color: 'rgb(var(--text))' }}>Compartilhar</b> e
              depois em <b style={{ color: 'rgb(var(--text))' }}>Adicionar à Tela de Início</b>.</>
          ) : (
            <>No menu do navegador (⋮), toque em <b style={{ color: 'rgb(var(--text))' }}>Instalar app</b> ou
              <b style={{ color: 'rgb(var(--text))' }}> Adicionar à tela inicial</b>. No computador, use o ícone de instalar na barra de endereço.</>
          )}
        </div>
      )}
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

        <InstallCard />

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

          <Row title="Setas nas sugestões" desc="Desenha uma seta da peça até a casa de destino de cada sugestão, na cor da qualidade do lance">
            <Toggle value={!!settings.arrows} onChange={(v) => update({ arrows: v })} />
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
          <div className="text-sm font-medium mb-2">Cores das sugestões</div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            {QUALITY_ORDER.map((k) => (
              <span key={k} className="flex items-center gap-1.5">
                <i className="w-3 h-3 rounded-full inline-block shrink-0" style={{ background: QUALITY[k].color }} />
                {QUALITY[k].label}
              </span>
            ))}
          </div>
          <p className="text-[11px] text-dim mt-2.5 leading-relaxed">
            Brilhante: o melhor lance envolve sacrificar material. Melhor: o lance do motor (ou praticamente igual a ele). Boa: até 5% de chance de vitória abaixo dele.
            Imprecisa: perde 5–10%. Erro: 10–20%. Erro grave: mais de 20%.
          </p>
        </div>
      </div>
    </div>
  );
}
