import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import os from 'node:os';

const ROOT = path.resolve(process.argv[2] || '.');
const BASE = 'http://localhost:4173';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const sm = await fs.readFile(path.join(ROOT, 'sitemap.xml'), 'utf8');
const pageUrls = [...new Set([...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname))];
for (const p of ['/awards', '/login', '/register', '/forgot-password', '/selection', '/selection/auth']) if (!pageUrls.includes(p)) pageUrls.push(p);

const results = { pages: pageUrls.length, ok: 0, bad: [], tiny: [] };
await Promise.all(pageUrls.map(async (p) => {
  try {
    const r = await fetch(BASE + p, { headers: { 'user-agent': UA } });
    const buf = Buffer.from(await r.arrayBuffer());
    if (r.status !== 200) results.bad.push({ path: p, status: r.status });
    else {
      results.ok++;
      if (buf.length < 2000) results.tiny.push({ path: p, bytes: buf.length });
    }
  } catch (e) {
    results.bad.push({ path: p, error: String(e) });
  }
}));

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9880 + Math.floor(Math.random() * 90);
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'verify-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
async function targetWs() {
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/json/list`); const t = (await r.json()).find((x) => x.type === 'page'); if (t) return t.webSocketDebuggerUrl; } catch {}
    await wait(200);
  }
  throw new Error('no target');
}
const ws = new WebSocket(await targetWs());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map();
const events = { jsErrors: [], failed: [] };
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') events.jsErrors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  if (m.method === 'Network.loadingFailed' && !m.params.canceled) events.failed.push(m.params.errorText);
};
const cmd = (method, params = {}) => new Promise((res, rej) => {
  const mid = ++id; pend.set(mid, (m) => (m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result)));
  ws.send(JSON.stringify({ id: mid, method, params }));
});
await cmd('Page.enable');
await cmd('Runtime.enable');
await cmd('Network.enable');
await cmd('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

const checks = {};
for (const p of ['/', '/plans', '/about', '/blog', '/login', '/register', '/selection', '/selection/auth']) {
  events.jsErrors.length = 0; events.failed.length = 0;
  await cmd('Page.navigate', { url: BASE + p });
  await wait(2600);
  const r = await cmd('Runtime.evaluate', {
    expression: `JSON.stringify({
      title: document.title,
      h: document.documentElement.scrollHeight,
      imgs: [...document.images].filter(i => !i.complete || !i.naturalWidth).length,
      forms: document.querySelectorAll('form').length,
      jq: typeof window.jQuery !== 'undefined',
    })`, returnByValue: true,
  });
  checks[p] = { ...JSON.parse(r.result.value), errors: [...new Set(events.jsErrors)].slice(0, 5), failed: events.failed.length };
}
console.log(JSON.stringify({ pages: results, checks }, null, 2));
ws.close(); chrome.kill('SIGKILL');
await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
process.exit(0);
