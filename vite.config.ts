/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import pyodideAssets from 'crypto-lab-hidden-bit/vite-pyodide';
import pythonKit from 'crypto-lab-hidden-bit/vite-python-kit';

export default defineConfig({
  worker: { format: 'es' as const },
  plugins: [
    pyodideAssets(),
    pythonKit({ directory: 'python', fileName: 'vss-gate-python-kit.zip', prefix: 'vss-gate-python-kit' }),
  ],
  base: '/crypto-lab-vss-gate/',
  build: { target: 'es2022' },
  // Keep Vitest scoped to unit tests; the Playwright e2e specs live in e2e/.
  test: {
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
  },
});
