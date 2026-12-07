import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

function collectRelativeFiles(dir: string, rootDir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectRelativeFiles(fullPath, rootDir));
    } else if (entry.name !== 'sw.js') {
      const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      results.push(`./${rel}`);
    }
  }
  return results;
}

function pwaPrecachePlugin(): Plugin {
  return {
    name: 'folio-pwa-precache',
    apply: 'build',
    closeBundle() {
      const outDir = path.resolve(import.meta.dirname, 'dist');
      const swPath = path.join(outDir, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const files = ['./', ...collectRelativeFiles(outDir, outDir)];
      const versionTag = `folio-offline-${Date.now().toString(36)}`;
      let swSource = fs.readFileSync(swPath, 'utf-8');
      swSource = swSource.replace(
        "const CACHE_NAME = 'folio-offline-dev';",
        `const CACHE_NAME = '${versionTag}';`,
      );
      swSource = swSource.replace(
        /const PRECACHE_URLS = \[[\s\S]*?\];/,
        `const PRECACHE_URLS = ${JSON.stringify(files, null, 2)};`,
      );
      fs.writeFileSync(swPath, swSource, 'utf-8');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), pwaPrecachePlugin()],
  test: {
    environment: 'jsdom',
    globals: true,
  },
});
