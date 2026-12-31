import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

function getEngineBundleHash(): string {
  try {
    const buf = readFileSync(resolve(__dirname, '../../apps/web/public/stage/maquinario-engine.js'));
    return createHash('sha256').update(buf).digest('hex').slice(0, 12);
  } catch {
    return String(Date.now());
  }
}

function getAppVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(resolve(__dirname, '../../package.json'), 'utf8'));
    return String(pkg.version || '2.1');
  } catch {
    return '2.1';
  }
}

export default defineConfig({
  plugins: [svelte()],
  base: './',
  define: {
    __MAQUINARIO_ENGINE_HASH__: JSON.stringify(getEngineBundleHash()),
    __MAQUINARIO_VERSION__: JSON.stringify(getAppVersion()),
  },
  resolve: {
    alias: {
      $lib: resolve(__dirname, 'src/lib'),
    },
  },
  build: {
    outDir: '../../apps/web/public/console',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        projector: resolve(__dirname, 'projector.html'),
      },
    },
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
