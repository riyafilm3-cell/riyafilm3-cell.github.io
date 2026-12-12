import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(process.argv[2] || '.');
const ORIGIN = 'https://photonweddifly.com';
const LOCAL = 'http://localhost:4173';

const files = [];
async function walk(dir) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (['public', 'vendor', 'media', 'tools', 'node_modules'].includes(e.name) && dir === ROOT) {
      files.push(...(e.isDirectory() ? [] : []));
      continue;
    }
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p);
    else if (e.name.endsWith('.html')) files.push(p);
  }
}
await walk(ROOT);

let changed = 0;
for (const f of files) {
  let s = await fs.readFile(f, 'utf8');
  if (!s.includes(ORIGIN)) continue;
  s = s.split(ORIGIN).join(LOCAL);
  await fs.writeFile(f, s);
  changed++;
}
console.log(`rewrote ${changed}/${files.length} html files`);

const missing = new Map();
for (const f of files) {
  const s = await fs.readFile(f, 'utf8');
  for (const m of s.matchAll(/(?:href|src|action|data-callback|data-src|poster)="(\/[^"#?]+)"/g)) {
    const rel = decodeURIComponent(m[1]).replace(/^\/+/, '');
    if (!rel || /\.[a-z0-9]{2,5}$/i.test(rel) === false) continue;
    const p = path.join(ROOT, rel);
    try { await fs.access(p); } catch { missing.set(m[1], (missing.get(m[1]) || 0) + 1); }
  }
}
const top = [...missing.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40);
console.log('missing refs:', missing.size);
for (const [u, c] of top) console.log(c, u);
await fs.writeFile(path.join(ROOT, 'tools/missing.json'), JSON.stringify([...missing], null, 2));
