import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const port = 9750 + Math.floor(Math.random() * 150);
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'it-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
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
await cmd('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await cmd('Page.navigate', { url: 'http://localhost:4173/' });
await wait(3000);

const evalJs = async (expression) => {
  try {
    const r = await cmd('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return r.result.value;
  } catch (e) { return 'ERROR: ' + e.message; }
};

const out = {};

out.pricingTabs = await evalJs(`(async () => {
  const tabs = [...document.querySelectorAll('.lp-tab')];
  const res = [];
  for (const t of tabs.slice(0, 4)) {
    t.click();
    await new Promise(r => setTimeout(r, 350));
    res.push({ tab: t.innerText.trim().slice(0, 20), active: document.querySelector('.lp-pane.active')?.id });
  }
  return res;
})()`);

out.faq = await evalJs(`(async () => {
  const q = document.querySelector('.faq-q');
  if (!q) return 'no faq q';
  const before = q.parentElement.classList.contains('open');
  q.click();
  await new Promise(r => setTimeout(r, 400));
  const after = q.parentElement.classList.contains('open');
  q.click();
  await new Promise(r => setTimeout(r, 200));
  return { before, after, togglesBack: q.parentElement.classList.contains('open') };
})()`);

out.reviews = await evalJs(`document.querySelectorAll('#reviews .review-card').length`);
out.counters = await evalJs(`(async () => { const c = document.querySelector('.counter'); if (!c) return 'none'; const r = c.getBoundingClientRect(); window.scrollTo(0, Math.max(0, r.top + scrollY - 300)); await new Promise(x => setTimeout(x, 2200)); return c.textContent; })()`);

out.stickyHeader = await evalJs(`(async () => {
  window.scrollTo(0, 2500);
  await new Promise(r => setTimeout(r, 600));
  const h = document.querySelector('#siteHeader') || document.querySelector('header');
  return { position: getComputedStyle(h).position, top: Math.round(h.getBoundingClientRect().top) };
})()`);

out.autoModal = await evalJs(`(async () => {
  window.scrollTo(0, 0);
  await new Promise(r => setTimeout(r, 6500));
  const m = document.querySelector('#loginModal');
  return { open: !!m && m.classList.contains('open'), hasEmail: !!m?.querySelector('input[name=email]') };
})()`);

console.log(JSON.stringify(out, null, 2));
ws.close(); chrome.kill('SIGKILL');
await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
process.exit(0);
