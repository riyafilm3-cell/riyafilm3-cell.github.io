import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(process.argv[2] || '.');
const NEW_ORIGIN = (process.argv[3] || '').replace(/\/+$/, '');
if (!/^https?:\/\//.test(NEW_ORIGIN)) {
  console.error('usage: node tools/set-origin.mjs <site-root> https://your-site-domain');
  process.exit(1);
}

async function walk(dir, out = []) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (['shots', 'tools', '.git', 'node_modules'].includes(e.name) && dir === ROOT) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p, out);
    else if (/\.(html|js|css|xml|txt)$/.test(e.name)) out.push(p);
  }
  return out;
}

const files = await walk(ROOT);
let changed = 0, total = 0;
for (const f of files) {
  let s = await fs.readFile(f, 'utf8');
  if (!s.includes('http://localhost:4173')) continue;
  total += (s.match(/http:\/\/localhost:4173/g) || []).length;
  s = s.split('http://localhost:4173').join(NEW_ORIGIN);
  await fs.writeFile(f, s);
  changed++;
}
console.log(`origin -> ${NEW_ORIGIN}`);
console.log(`files: ${changed}, occurrences: ${total}`);
