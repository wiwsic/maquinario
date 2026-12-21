import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  plugins: [svelte()],
  base: './',
  build: {
    outDir: '../../apps/web/public/console',
    emptyOutDir: true,
    target: 'es2022',
  },
  server: {
    port: 5174,
    proxy: {
      '/api': 'http://127.0.0.1:8124',
      '/presets': 'http://127.0.0.1:8124',
      '/stage': 'http://127.0.0.1:8124',
      '/userdata': 'http://127.0.0.1:8124',
    },
  },
});
