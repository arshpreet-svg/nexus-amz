import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPlatform } from './src/core/platform.mjs';
import { createMemoryStore, createSharedMemory } from './src/core/store-memory.mjs';
import { loadDatasets } from './src/load-datasets.mjs';
import { route } from './src/core/router.mjs';

const PORT = Number(process.env.PORT || 8080);
const ROOT = resolve(fileURLToPath(new URL('../frontend/', import.meta.url)));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon' };

const shared = createSharedMemory();
const svc = createPlatform({ storeFor: () => createMemoryStore(shared), datasets: loadDatasets(), mode: 'local' });

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 8_000_000) { res.writeHead(413).end(); return; } }
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { res.writeHead(400, { 'content-type': 'application/json' }).end('{"error":"Request body must be JSON"}'); return; }
    const m = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ''));
    const out = await route(svc, req.method, url.pathname, Object.fromEntries(url.searchParams), body, { token: m ? m[1].trim() : null, workspace: req.headers['x-workspace'] || null });
    res.writeHead(out.status, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(out.body));
    return;
  }
  let decoded;
  try { decoded = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end('Bad request'); return; }
  const rel = normalize(decoded).replace(/^([/\\])+/, '') || 'index.html';
  const file = resolve(join(ROOT, rel));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(data);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(PORT, () => console.log(`Aushadh Radar running at http://localhost:${PORT}`));
