import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Each side of the shop is its own small site, so a buyer's browser never even downloads the owner's code.
const site = process.env.SITE ?? 'shop';

export default defineConfig({
  root: `sites/${site}`,
  base: site === 'demo' ? './' : '/',
  publicDir: '../../public',
  plugins: [react()],
  // Nothing is inlined: the content policy allows files from this address only.
  build: { target: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'], outDir: `../../dist/${site}`, emptyOutDir: true, assetsInlineLimit: 0, modulePreload: { polyfill: false }, sourcemap: false },
  server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:8787', '/pictures': 'http://127.0.0.1:8787' } },
  test: { root: '.', include: ['tests/**/*.test.{ts,tsx}'], environment: 'node' },
});
