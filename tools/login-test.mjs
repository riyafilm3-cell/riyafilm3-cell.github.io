import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const url = process.argv[2] || 'http://localhost:4173/login';
const out = process.argv[3] || 'shots/login-success.png';
const port = 9720 + Math.floor(Math.random() * 200);
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'login-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--force-device-scale-factor=2', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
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
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const cmd = (method, params = {}) => new Promise((res, rej) => {
  const mid = ++id; pend.set(mid, (m) => (m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result)));
  ws.send(JSON.stringify({ id: mid, method, params }));
});
await cmd('Page.enable');
await cmd('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
await cmd('Page.navigate', { url });
await wait(2500);
await cmd('Runtime.evaluate', {
  expression: `(() => {
    const e = document.querySelector('form input[name=email]');
    const p = document.querySelector('form input[name=password]');
    const set = (el, v) => {
      const proto = Object.getPrototypeOf(el);
      const desc = Object.getOwnPropertyDescriptor(proto, 'value');
      desc.set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    set(e, 'test@example.com');
    set(p, 'Password1');
    document.querySelector('form.ajax-submit button[type=submit]').click();
    return 'submitted';
  })()`, returnByValue: true,
});
await wait(3500);
const r = await cmd('Runtime.evaluate', {
  expression: `JSON.stringify({
    path: location.pathname,
    swal: document.querySelector('.swal2-title')?.innerText || document.querySelector('.swal2-html-container')?.innerText || '',
    error: document.querySelector('.swal2-icon-error') ? 'error' : '',
    success: document.querySelector('.swal2-icon-success') ? 'success' : '',
  })`, returnByValue: true,
});
console.log(r.result.value);
const shot = await cmd('Page.captureScreenshot', { format: 'png' });
await fs.mkdir(path.dirname(out), { recursive: true });
await fs.writeFile(out, Buffer.from(shot.data, 'base64'));
console.log('saved', out);
ws.close(); chrome.kill('SIGKILL');
await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
process.exit(0);
