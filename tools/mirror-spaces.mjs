import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(process.argv[2] || '.');
const HOST = 'https://gvn-photon-weddifly.sgp1.digitaloceanspaces.com';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const fails = [];

async function walk(dir, out = []) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (['public', 'vendor', 'media', 'tools', 'shots', 'node_modules'].includes(e.name) && dir === ROOT) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p, out);
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}

const files = await walk(ROOT);
const urls = new Set();
for (const f of files) {
  const s = await fs.readFile(f, 'utf8');
  for (const m of s.matchAll(/https:\/\/gvn-photon-weddifly\.sgp1\.digitaloceanspaces\.com[^"'\s)<>]+/g)) urls.add(m[0]);
}
const list = [...urls];
console.log('html files:', files.length, 'unique spaces urls:', list.length);

const map = new Map();
let i = 0, ok = 0;
async function worker() {
  while (i < list.length) {
    const u = list[i++];
    const name = decodeURIComponent(new URL(u).pathname.split('/').pop());
    const rel = `media/spaces/${name}`;
    try {
      const res = await fetch(u, { headers: { 'user-agent': UA }, redirect: 'follow' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      const dest = path.join(ROOT, rel);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, buf);
      map.set(u, '/' + rel);
      ok++;
    } catch (e) { fails.push({ url: u, error: String(e) }); }
    if ((ok + fails.length) % 50 === 0) console.log('done', ok + fails.length, '/', list.length);
  }
}
await Promise.all(Array.from({ length: 10 }, worker));

let changed = 0;
for (const f of files) {
  let s = await fs.readFile(f, 'utf8');
  const orig = s;
  for (const [u, rel] of map) s = s.split(u).join(rel);
  s = s.split('https://photon.weddifly.com').join('http://localhost:4173');
  if (s !== orig) { await fs.writeFile(f, s); changed++; }
}
await fs.writeFile(path.join(ROOT, 'tools/spaces-failures.json'), JSON.stringify(fails, null, 2));
console.log('downloaded:', ok, 'failed:', fails.length, 'html updated:', changed);
