import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const PDFJS_ASSET_DIRS = ['cmaps', 'standard_fonts', 'wasm', 'iccs'] as const;

function getPdfJsMime(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.wasm')) return 'application/wasm';
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) {
    return 'application/javascript; charset=utf-8';
  }
  if (lower.endsWith('.icc')) return 'application/vnd.iccprofile';
  return 'application/octet-stream';
}

function pdfJsAssetsPlugin(): Plugin {
  const pdfjsRoot = path.resolve(
    import.meta.dirname,
    'node_modules',
    'pdfjs-dist',
  );

  return {
    name: 'folio-pdfjs-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const reqPath = decodeURIComponent((req.url ?? '').split('?')[0]);
        const relPath = reqPath.replace(/^\/+/, '');
        const topDir = relPath.split('/')[0];
        if (!PDFJS_ASSET_DIRS.includes(topDir as (typeof PDFJS_ASSET_DIRS)[number])) {
          next();
          return;
        }
        const resolved = path.resolve(pdfjsRoot, relPath);
        if (!resolved.startsWith(pdfjsRoot + path.sep)) {
          next();
          return;
        }
        if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
          next();
          return;
        }
        res.setHeader('Content-Type', getPdfJsMime(resolved));
        fs.createReadStream(resolved).pipe(res);
      });
    },
    closeBundle() {
      const outDir = path.resolve(import.meta.dirname, 'dist', 'pdfjs');
      for (const dirName of PDFJS_ASSET_DIRS) {
        const srcDir = path.join(pdfjsRoot, dirName);
        if (fs.existsSync(srcDir)) {
          fs.cpSync(srcDir, path.join(outDir, dirName), { recursive: true });
        }
      }
    },
  };
}

function collectRelativeFiles(dir: string, rootDir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      if (rel === 'pdfjs') continue;
      results.push(...collectRelativeFiles(fullPath, rootDir));
    } else if (entry.name !== 'sw.js') {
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
  plugins: [react(), tailwindcss(), pdfJsAssetsPlugin(), pwaPrecachePlugin()],
  test: {
    environment: 'jsdom',
    globals: true,
  },
});
