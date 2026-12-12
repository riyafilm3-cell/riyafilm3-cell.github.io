import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
const PORT = Number(process.env.PORT || 4173);

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const MOCKS = {
  '/login': 'Login successfully',
  '/register': 'Registered Successfully',
};

function send(res, code, body, type = 'text/plain; charset=utf-8', extra = {}) {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', ...extra });
  res.end(body);
}

function resolveFile(urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel === '/') rel = '/index.html';
  let file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT)) return null;
  try { if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html'); } catch {}
  if (!fs.existsSync(file) && !path.extname(file)) {
    const alt = path.join(ROOT, rel, 'index.html');
    if (fs.existsSync(alt)) file = alt;
  }
  return fs.existsSync(file) && fs.statSync(file).isFile() ? file : null;
}

http.createServer((req, res) => {
  const url = req.url || '/';
  const p = url.split('?')[0];

  if (req.method === 'POST') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      if (p === '/otp/send') return send(res, 200, JSON.stringify({ success: true, message: 'OTP sent' }), TYPES['.json']);
      if (p === '/selection/auth') {
        return send(res, 200, `<!doctype html><html><head><meta charset="utf-8"><title>Static clone</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#fafbfc;font-family:-apple-system,Segoe UI,sans-serif;color:#0f172a}
.card{max-width:460px;padding:34px 30px;border:1px solid #e6e9ef;border-radius:16px;background:#fff;text-align:center}
h1{font-size:20px;margin:0 0 10px}p{color:#475569;line-height:1.6;font-size:14px;margin:0 0 18px}
a{display:inline-block;padding:11px 20px;border-radius:10px;background:#e23751;color:#fff;text-decoration:none;font-weight:600;font-size:14px}</style></head>
<body><div class="card"><h1>Access-code check nahi ho sakti</h1>
<p>Yeh ek static clone hai. Client access-code verify karna, gallery dikhana aur photo selection chalana live Laravel backend + database par depend karta hai — wo is copy me nahi hai.</p>
<a href="/">Back to home</a></div></body></html>`, TYPES['.html']);
      }
      if (p.startsWith('/forgot-password')) return send(res, 200, JSON.stringify({ success: true, message: 'OTP verified. You can set a new password.' }), TYPES['.json']);
      if (MOCKS[p]) return send(res, 200, MOCKS[p], 'text/plain; charset=utf-8', { 'set-cookie': 'clone_auth=1; Path=/; SameSite=Lax' });
      return send(res, 200, 'OK');
    });
    return;
  }

  if (p === '/logout') {
    res.writeHead(302, { location: '/', 'set-cookie': 'clone_auth=; Path=/; Max-Age=0' });
    return res.end();
  }
  if (p === '/login' && /clone_auth=1/.test(req.headers.cookie || '')) {
    res.writeHead(302, { location: '/' });
    return res.end();
  }

  const file = resolveFile(p);
  if (!file) return send(res, 404, 'Not Found');
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`Photon clone: http://localhost:${PORT}`));
