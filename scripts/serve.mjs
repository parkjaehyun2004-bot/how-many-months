// Local preview of dist/.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.xml': 'application/xml', '.txt': 'text/plain' };

export function serve(port = Number(process.env.PORT ?? 4173)) {
  const server = createServer(async (req, res) => {
    let file = '';
    try {
      file = join(DIST, normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
      if (file !== DIST && !file.startsWith(DIST + sep)) throw new Error('outside');
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': `${MIME[extname(file)] ?? 'application/octet-stream'}; charset=utf-8` }).end(body);
    } catch {
      const body = await readFile(join(DIST, '404.html')).catch(() => 'Not found');
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }).end(body);
    }
  });
  return server.listen(port, () => console.log(`http://localhost:${port}`));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) serve();
