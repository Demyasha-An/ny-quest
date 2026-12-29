import { build } from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';

const dev = process.argv.includes('--dev');

await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });

// Клиент: src/main.ts + стили из src/ui/styles.css → dist/game.js и dist/game.css
// __DEV__ включает локальные режимы (?dev=1, ?dev=server); в боевой сборке они вырезаются.
await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  minify: !dev,
  sourcemap: dev ? 'inline' : false,
  define: { __DEV__: String(dev) },
  outfile: 'dist/game.js',
  logLevel: 'info',
});

// Сервер: dist/server.js, встроенные модули Node остаются внешними
await build({
  entryPoints: ['server/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node26',
  format: 'esm',
  minify: !dev,
  sourcemap: dev ? 'inline' : false,
  outfile: 'dist/server.js',
  logLevel: 'info',
});

await cp('public', 'dist', { recursive: true });
