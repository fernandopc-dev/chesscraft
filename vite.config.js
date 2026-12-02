import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Gera um único dist/index.html com tudo embutido (código, estilos e o Stockfish):
// abre com dois cliques, funciona offline e também pode ser publicado como site estático.
export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile()],
  build: { chunkSizeWarningLimit: 4000 },
})
