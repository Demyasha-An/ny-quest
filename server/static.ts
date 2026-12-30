import { readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import type { ServerResponse } from 'node:http';

// dist also contains server.js: only publish explicitly listed browser assets.
const files = new Map<string, [string, string]>([
  ['/', ['index.html', 'text/html']],
  ['/game.css', ['game.css', 'text/css']],
  ['/game.js', ['game.js', 'text/javascript']],
  ['/medeo.woff2', ['medeo.woff2', 'font/woff2']],
  ['/Medeo-OFL.txt', ['Medeo-OFL.txt', 'text/plain']],
]);

export async function serveStatic(root: string, path: string, res: ServerResponse) {
  const file = files.get(path);
  if (file) {
    try {
      const target = join(await realpath(root), file[0]);
      if (await realpath(target) === target) {
        const data = await readFile(target);
        const mime = file[1];
        res.writeHead(200, { 'Content-Type': mime.startsWith('text/') ? `${mime}; charset=utf-8` : mime }).end(data);
        return;
      }
    } catch { /* Missing build or inaccessible file. */ }
  }
  res.writeHead(404).end();
}
