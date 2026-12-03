import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [svelte()],
  // shared plans sync through the relay Worker: `pnpm dev:relay` runs it locally
  server: { proxy: { '/sync': { target: 'ws://127.0.0.1:8787', ws: true } } },
})
