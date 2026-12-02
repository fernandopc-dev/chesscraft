// Perfis de análise: ajustam quanto tempo/profundidade extra o motor usa para
// calcular as sugestões, além da força (rating) já escolhida pelo usuário.
// Não têm nenhuma relação com jogar automaticamente — só controlam a qualidade
// e o tempo da análise mostrada na tela.

export const PROFILES = {
  rapido: { key: 'rapido', label: 'Rápido', depthDelta: -3, timeout: 6000 },
  padrao: { key: 'padrao', label: 'Padrão', depthDelta: 0, timeout: 15000 },
  profundo: { key: 'profundo', label: 'Profundo', depthDelta: 4, timeout: 26000 },
};

export function depthForProfile(baseDepth, profileKey) {
  const p = PROFILES[profileKey] || PROFILES.padrao;
  return Math.max(4, baseDepth + p.depthDelta);
}

export function timeoutForProfile(profileKey) {
  return (PROFILES[profileKey] || PROFILES.padrao).timeout;
}
