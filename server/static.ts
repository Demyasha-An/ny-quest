import { readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import type { ServerResponse } from 'node:http';

// dist also contains server.js: only publish the three browser assets.
const files = new Map<string, [string, string]>([
  ['/', ['index.html', 'text/html']],
  ['/game.css', ['game.css', 'text/css']],
  ['/game.js', ['game.js', 'text/javascript']],
]);

export async function serveStatic(root: string, path: string, res: ServerResponse) {
  const file = files.get(path);
  if (file) {
    try {
      const target = join(await realpath(root), file[0]);
      if (await realpath(target) === target) {
        const data = await readFile(target);
        res.writeHead(200, { 'Content-Type': `${file[1]}; charset=utf-8` }).end(data);
        return;
      }
    } catch { /* Missing build or inaccessible file. */ }
  }
  res.writeHead(404).end();
}
