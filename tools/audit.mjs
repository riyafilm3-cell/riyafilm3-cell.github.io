import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const url = process.argv[2];
const width = Number(process.argv[3] || 1440);
const port = 9400 + Math.floor(Math.random() * 400);
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'audit-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function targetWs() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      const t = (await r.json()).find((x) => x.type === 'page');
      if (t) return t.webSocketDebuggerUrl;
    } catch {}
    await wait(200);
  }
  throw new Error('no target');
}
const ws = new WebSocket(await targetWs());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
const cmd = (method, params = {}) => new Promise((res, rej) => {
  const mid = ++id; pending.set(mid, (m) => (m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result)));
  ws.send(JSON.stringify({ id: mid, method, params }));
});
await cmd('Page.enable');
await cmd('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
await cmd('Page.navigate', { url });
for (let i = 0; i < 40; i++) {
  const r = await cmd('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true });
  if (r.result.value === 'complete') break;
  await wait(250);
}
await wait(3500);
const expr = `(() => {
  const out = { title: document.title, scrollHeight: document.documentElement.scrollHeight, count: 0, items: [], imgs: [] };
  const sel = 'section, header, footer, h1, h2, h3, .hero, .h-hero, .lp-pane, .product-card, .rev-card, .ft, .stats, form';
  document.querySelectorAll(sel).forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    out.count++;
    out.items.push({
      tag: el.tagName.toLowerCase(), id: el.id || '', cls: (el.className || '').toString().slice(0, 60),
      top: Math.round(r.top + scrollY), h: Math.round(r.height), w: Math.round(r.width),
      text: (el.innerText || '').replace(/\\s+/g, ' ').slice(0, 60),
    });
  });
  document.querySelectorAll('img').forEach(img => {
    const r = img.getBoundingClientRect();
    out.imgs.push({ src: (img.currentSrc || img.src || '').slice(0, 160), top: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height), ok: img.complete && img.naturalWidth > 0, nat: [img.naturalWidth, img.naturalHeight] });
  });
  return JSON.stringify(out);
})()`;
const r = await cmd('Runtime.evaluate', { expression: expr, returnByValue: true });
console.log(r.result.value);
ws.close(); chrome.kill('SIGKILL');
await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
process.exit(0);
