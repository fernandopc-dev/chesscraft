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

## Publicação

Cada `git push` na branch `main` gera o build e publica em
https://fernandopc-dev.github.io/chesscraft/ (workflow em `.github/workflows/pages.yml`).

## Licença

O Stockfish (`src/vendor/stockfish.js`) é distribuído sob a GNU GPL v3.
