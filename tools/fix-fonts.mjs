import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(process.argv[2] || '.');
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function walk(dir, out = []) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (['public', 'vendor', 'media', 'tools', 'shots', 'node_modules'].includes(e.name) && dir === ROOT) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p, out);
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#0?38;/g, '&').replace(/&quot;/g, '"');
const files = await walk(ROOT);
const assetMap = new Map();
let replaced = 0;

for (const f of files) {
  let html = await fs.readFile(f, 'utf8');
  const orig = html;
  const refs = [...new Set([...html.matchAll(/(?:src|href)="((?:https?:)?\/\/[^"]*&(?:amp|#0?38);[^"]*)"/g)].map((m) => m[1]))];
  for (const raw of refs) {
    const url = decode(raw);
    if (assetMap.has(url)) {
      html = html.split(raw).join(assetMap.get(url));
      continue;
    }
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      const type = res.headers.get('content-type') || '';
      if (!/text\/css/i.test(type)) throw new Error('not css: ' + type);
      const hash = crypto.createHash('sha1').update(url).digest('hex').slice(0, 10);
      const rel = `vendor/fonts.googleapis.com/${hash}.css`;
      await fs.mkdir(path.join(ROOT, path.dirname(rel)), { recursive: true });
      await fs.writeFile(path.join(ROOT, rel), buf);
      // localize inner urls
      let css = buf.toString('utf8');
      const inner = [...new Set([...css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((m) => m[1]))];
      for (const iu of inner) {
        if (iu.startsWith('data:') || iu.startsWith('#')) continue;
        const abs = new URL(iu, url).toString();
        const ext = path.extname(new URL(abs).pathname) || '.bin';
        const irel = `vendor/${new URL(abs).hostname}/${crypto.createHash('sha1').update(abs).digest('hex').slice(0, 10)}${ext}`;
        try {
          const r2 = await fetch(abs, { headers: { 'user-agent': UA } });
          if (!r2.ok) throw new Error('HTTP ' + r2.status);
          await fs.mkdir(path.join(ROOT, path.dirname(irel)), { recursive: true });
          await fs.writeFile(path.join(ROOT, irel), Buffer.from(await r2.arrayBuffer()));
          css = css.split(iu).join('/' + irel);
        } catch (e) { console.log('  inner fail', abs, e.message); }
      }
      await fs.writeFile(path.join(ROOT, rel), css);
      assetMap.set(url, '/' + rel);
      html = html.split(raw).join('/' + rel);
      console.log('mapped', url.slice(0, 90), '->', rel, 'fonts:', inner.length);
    } catch (e) {
      console.log('FAIL', url.slice(0, 100), e.message);
    }
  }
  if (html !== orig) { await fs.writeFile(f, html); replaced++; }
}
console.log('html files updated:', replaced, 'unique urls:', assetMap.size);
