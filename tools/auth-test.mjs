import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = process.env.BASE || 'http://localhost:4173';
const port = 9990 + Math.floor(Math.random() * 60);
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'auth-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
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
await cmd('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
const ev = async (expression) => {
  const r = await cmd('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return r.result.value;
};
const go = async (u) => { await cmd('Page.navigate', { url: BASE + u }); await wait(2200); };

const out = {};
const EMAIL = 'demo' + Date.now() + '@example.com';
const PASS = 'secret123';

await go('/register');
out.registerFormVisible = await ev(`(() => {
  const f = document.querySelector('form[action="/register"]');
  if (!f) return 'no form';
  const vis = el => !!(el && (el.offsetWidth || el.offsetHeight));
  return {
    formVisible: vis(f),
    phone: !!f.querySelector('input[name=phone]'),
    otp: !!f.querySelector('input[name=otp]'),
    sendOtp: !!document.querySelector('#send-otp'),
    password: !!f.querySelector('input[name=password]')
  };
})()`);

await ev(`(() => {
  const f = document.querySelector('form[action="/register"]');
  const set = (name, val) => {
    const el = f.querySelector('[name="' + name + '"]');
    if (!el) return;
    const d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
    d.set.call(el, val);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  set('name', 'Demo Photographer');
  set('email', ${JSON.stringify(EMAIL)});
  set('pin_code', '110001');
  set('city', 'Delhi');
  set('billing_address', '1 Demo Street, New Delhi');
  set('password', ${JSON.stringify(PASS)});
  set('password_confirmation', ${JSON.stringify(PASS)});
  const radio = f.querySelector('input[name=profession][value=photographer]');
  if (radio) radio.checked = true;
  f.querySelector('button[type=submit]').click();
})()`);
await wait(2500);
out.registerSwal = await ev(`document.querySelector('.swal2-title')?.innerText || document.querySelector('.swal2-html-container')?.innerText || ''`);
out.afterRegisterPath = await ev('location.pathname');
await ev(`document.querySelector('.swal2-confirm')?.click()`);
await wait(2500);
out.afterSwalPath = await ev('location.pathname');
out.loginPrefilled = await ev(`document.querySelector('form input[name=email]')?.value || ''`);

// login with correct password
await ev(`(() => {
  const f = document.querySelector('form[action="/login"]');
  const set = (name, val) => {
    const el = f.querySelector('[name="' + name + '"]');
    const d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
    d.set.call(el, val);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  set('email', ${JSON.stringify(EMAIL)});
  set('password', ${JSON.stringify(PASS)});
  f.querySelector('button[type=submit]').click();
})()`);
await wait(3000);
out.afterLoginPath = await ev('location.pathname');
out.session = await ev(`localStorage.getItem('photon_session_v1')`);
out.navAfterLogin = await ev(`(() => {
  const a = [...document.querySelectorAll('a')].find(x => (x.textContent||'').trim() === 'Logout');
  return a ? a.getAttribute('href') : 'no logout link';
})()`);

// logout
await go('/logout');
out.afterLogoutPath = await ev('location.pathname');
out.sessionAfterLogout = await ev(`localStorage.getItem('photon_session_v1')`);

// wrong password
await go('/login');
await ev(`(() => {
  const f = document.querySelector('form[action="/login"]');
  const set = (name, val) => {
    const el = f.querySelector('[name="' + name + '"]');
    const d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
    d.set.call(el, val);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  set('email', ${JSON.stringify(EMAIL)});
  set('password', 'wrongpass1');
  f.querySelector('button[type=submit]').click();
})()`);
await wait(2200);
out.wrongPasswordAlert = await ev(`document.querySelector('.swal2-html-container')?.innerText || document.querySelector('.swal2-title')?.innerText || ''`);
out.pathAfterWrong = await ev('location.pathname');

console.log(JSON.stringify(out, null, 2));
ws.close(); chrome.kill('SIGKILL');
await fs.rm(profile, { recursive: true, force: true }).catch(() => {});
process.exit(0);
