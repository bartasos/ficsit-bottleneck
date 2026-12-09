import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [svelte()],
  // shared plans and the default game data come from the Worker: `pnpm dev:relay` runs it locally
  server: {
    proxy: {
      '/sync': { target: 'ws://127.0.0.1:8787', ws: true },
      '/default-data': 'http://127.0.0.1:8787',
    },
  },
})
