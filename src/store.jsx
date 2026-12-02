import { createContext, useContext, useEffect, useState } from 'react';

const SettingsContext = createContext(null);

const DEFAULTS = {
  theme: 'dark',     // 'light' | 'dark'
  showCoords: false,
  invert: false,     // false = brancas embaixo, true = pretas embaixo (só usado quando playAs = 'both')
  rating: 1200,
  playAs: 'both',    // 'both' = sugestões para o lado na vez | 'w'/'b' = sugestões só para esse lado
  suggestOn: false,  // sugestões visíveis (o usuário liga quando tem dúvida)
  profile: 'padrao',      // 'rapido' | 'padrao' | 'profundo' — qualidade/tempo da análise
  suggestionCount: 3,     // quantas das 3 opções mostrar (1, 2 ou 3)
  detailLevel: 'full',    // 'piece' = só destaca a peça de origem | 'full' = origem + destino
  showReply: false,       // prever a resposta mais provável do adversário ao melhor lance
  voiceOn: false,         // botão para ouvir o melhor lance em voz alta
  arrows: false,          // sugestões também como setas no tabuleiro
  trainColor: 'w',        // lado que você joga no treino de ameaças
  botRating: 1200,        // força do adversário no modo "Jogar contra o computador"
  botUserColor: 'w',      // cor com que você joga contra o computador
};

function load() {
  try {
    const raw = localStorage.getItem('chess-analyzer-settings');
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch (_) {}
  return { ...DEFAULTS };
}

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(load);

  useEffect(() => {
    try { localStorage.setItem('chess-analyzer-settings', JSON.stringify(settings)); } catch (_) {}
    const root = document.documentElement;
    if (settings.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [settings]);

  const update = (patch) => setSettings((s) => ({ ...s, ...patch }));

  return (
    <SettingsContext.Provider value={{ settings, update }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}
