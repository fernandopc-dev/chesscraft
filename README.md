# ChessCraft

Analisador de partidas de xadrez com Stockfish, migrado do Whacka (descontinuado em 16/12/2026).
Roda 100% no navegador: sem servidor, sem conta, sem banco de dados.

## Usar

- **Sem instalar nada:** abra `dist/index.html` com dois cliques. Funciona offline.
- **No celular / compartilhar:** suba a pasta `dist/` em qualquer hospedagem estática grátis
  (GitHub Pages, Netlify Drop, Cloudflare Pages). É só um arquivo HTML.

## Desenvolver

```
npm install
npm run dev      # servidor de desenvolvimento
npm run build    # gera dist/index.html (arquivo único, ~1,8 MB)
```

## O que mudou em relação ao Whacka

- Removida toda a plataforma Whacka (login, gate, branding, SDK em `src/lib/`): o app não usava nada disso.
- Stockfish 10 (GPLv3) embutido em `src/vendor/stockfish.js` em vez de baixado do CDN → funciona offline.
- "Modo de voz" usa a voz do próprio navegador (`speechSynthesis`) em vez do servidor de áudio pago do Whacka.
- Configurações continuam salvas no `localStorage` do navegador.

## Jogar contra o computador

Botão com as espadas na tela de análise (`#/play`). O Stockfish sempre calcula na força máxima e `src/chess/bot.js` escolhe o lance como uma pessoa do rating escolhido (800–2400): sorteia entre os candidatos com peso que cai conforme o lance piora, ratings baixos às vezes jogam um lance qualquer, fica mais preciso e prefere xeques/capturas quando está perdendo, e demora tempos diferentes para responder.

## Publicação

Cada `git push` na branch `main` gera o build e publica em
https://fernandopc-dev.github.io/chesscraft/ (workflow em `.github/workflows/pages.yml`).

## Licença

O Stockfish (`src/vendor/stockfish.js`) é distribuído sob a GNU GPL v3.

## Treino de ameaças

Botão com o escudo na tela de análise (`#/treino`). Você escolhe o seu lado (botão de inverter) e move as peças dos dois lados; só nas suas vezes o app mostra as ameaças contra você. Em vez de sugerir o seu lance, mostra em vermelho o que o adversário ameaça (o motor analisa a posição como se você passasse a vez) e em laranja as suas peças atacadas sem defesa. A sugestão só aparece quando você toca em "Ver sugestão", e vale só para aquela jogada. A tela de análise normal não muda.

## Evolução de rating

Botão do troféu na tela de análise (`#/rating`). Modo separado com um rating próprio do app: você escolhe o nível inicial, joga partidas valendo pontos contra o computador com o seu rating (600–2400) e o resultado ajusta os pontos pelo sistema Elo (K=40 nas 10 primeiras partidas, depois 20). Sem voltar lance nem sugestões; a partida em andamento fica salva para continuar. Rating, histórico e gráfico ficam no `localStorage` (`chesscraft-career`). Não equivale a rating do Chess.com, Lichess ou FIDE.
