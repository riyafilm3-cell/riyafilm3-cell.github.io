import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [a, b] = process.argv.slice(2);
if (!a || !b) { console.error('usage: node diffrun.mjs A.png B.png'); process.exit(1); }
const port = 9800 + Math.floor(Math.random() * 100);
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'diff-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--allow-file-access-from-files', `--user-data-dir=${profile}`,
  `--remote-debugging-port=${port}`, 'about:blank',
], { stdio: 'ignore' });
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
const dir = path.resolve(import.meta.dirname);
const u = `file://${dir}/diff.html?a=${encodeURIComponent('file://' + path.resolve(a))}&b=${encodeURIComponent('file://' + path.resolve(b))}`;
await cmd('Page.navigate', { url: u });
await wait(6000);
const r = await cmd('Runtime.evaluate', { expression: "document.getElementById('out').textContent", returnByValue: true });
console.log(r.result.value);
ws.close(); chrome.kill('SIGKILL');
await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
process.exit(0);
