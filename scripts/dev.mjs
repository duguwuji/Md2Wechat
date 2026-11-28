import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(root, 'dist');
const distPrefix = distDir.endsWith(sep) ? distDir : distDir + sep;

if (!existsSync(join(distDir, 'index.html'))) {
  console.log('dist/ not found, running initial build...');
  execFileSync(process.execPath, [join(root, 'scripts/build.mjs')], { stdio: 'inherit' });
}

const portArgIdx = process.argv.indexOf('--port');
const port = portArgIdx !== -1 ? Number(process.argv[portArgIdx + 1]) || 4173 : Number(process.env.PORT || 4173);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.ico': 'image/x-icon'
};

function parseHeadersFile() {
  const p = join(distDir, '_headers');
  if (!existsSync(p)) return { global: {}, assets: {} };
  const lines = readFileSync(p, 'utf8').split(/\r?\n/);
  const rules = { global: {}, assets: {} };
  let bucket = null;
  for (const line of lines) {
    if (!line.trim()) continue;
    if (!/^\s/.test(line)) {
      const rule = line.trim();
      bucket = rule === '/assets/*' ? rules.assets : (rule === '/*' ? rules.global : null);
      continue;
    }
    if (!bucket) continue;
    const idx = line.indexOf(':');
    if (idx > 0) bucket[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return rules;
}

const headerRules = parseHeadersFile();

const server = createServer((req, res) => {
  let urlPath;
  try {
    const rawPath = (req.url || '/').split('?')[0];
    urlPath = decodeURIComponent(rawPath);
    if (urlPath.includes('\0')) throw new URIError('Null byte in path');
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const safePath = resolve(distDir, rel);

  if (safePath !== distDir && !safePath.startsWith(distPrefix)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  if (!existsSync(safePath) || statSync(safePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = extname(safePath).toLowerCase();
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    ...headerRules.global,
    ...(urlPath.startsWith('/assets/') ? headerRules.assets : {})
  };
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(readFileSync(safePath));
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Md2Wechat dev server listening on http://127.0.0.1:${port}`);
});
