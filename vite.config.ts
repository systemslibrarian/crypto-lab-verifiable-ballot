import { defineConfig, configDefaults } from 'vitest/config';
import pyodideAssets from 'crypto-lab-hidden-bit/vite-pyodide';
import pythonKit from 'crypto-lab-hidden-bit/vite-python-kit';

// base must match the GitHub Pages project subpath: https://<user>.github.io/crypto-lab-verifiable-ballot/
export default defineConfig({
  base: '/crypto-lab-verifiable-ballot/',
  worker: { format: 'es' as const },
  plugins: [
    pyodideAssets(),
    pythonKit({ directory: 'python', fileName: 'verifiable-ballot-python-kit.zip', prefix: 'verifiable-ballot-python-kit' }),
  ],
  test: {
    // Colocated unit tests only; keep Playwright specs in e2e/ out of the Vitest run.
    include: ['src/**/*.test.ts'],
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});
