#!/usr/bin/env node
// Serves demos/out locally with the same redirects and rewrites as vercel.json,
// so the assembled site can be checked before pushing. Usage: npm run preview [-- --port 4300]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'out');
const portArg = process.argv.indexOf('--port');
const port = Number(portArg > -1 ? process.argv[portArg + 1] : 4300);
const config = JSON.parse(fs.readFileSync(path.join(root, '..', 'vercel.json'), 'utf8'));

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain', '.mp4': 'video/mp4',
};

function fileFor(urlPath) {
  const p = path.normalize(path.join(root, decodeURIComponent(urlPath)));
  if (!p.startsWith(root)) return null;
  if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  const index = path.join(p, 'index.html');
  return fs.existsSync(index) ? index : null;
}

http
  .createServer((req, res) => {
    const urlPath = new URL(req.url ?? '/', 'http://localhost').pathname;
    const redirect = config.redirects.find((r) => r.source === urlPath);
    if (redirect) {
      res.writeHead(308, { Location: redirect.destination }).end();
      return;
    }
    let file = fileFor(urlPath);
    if (!file) {
      const rewrite = config.rewrites.find((r) => urlPath.startsWith(r.source.replace('/:path*', '/')));
      if (rewrite) file = fileFor(rewrite.destination);
    }
    if (!file) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    const headers = Object.fromEntries(config.headers[0].headers.map((h) => [h.key, h.value]));
    res.writeHead(200, { ...headers, 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  })
  .listen(port, () => console.log(`Demo site: http://localhost:${port}/`));
