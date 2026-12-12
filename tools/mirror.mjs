import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const ORIGIN = 'https://photonweddifly.com';
const ROOT = path.resolve(process.argv[2] || '.');
const CONC = Number(process.env.CONC || 6);
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const fails = [];
const assets = new Map();

const abs = (u, base = ORIGIN) => { try { return new URL(u, base).toString(); } catch { return null; } };
const isFile = (p) => /\.[a-z0-9]{2,5}$/i.test(p);

async function grab(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, redirect: 'follow' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { buf: Buffer.from(await res.arrayBuffer()), type: res.headers.get('content-type') || '' };
    } catch (e) {
      if (i === tries - 1) throw e;
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
}

async function pool(items, fn, limit = CONC) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const n = i++; await fn(items[n], n); }
  }));
}

async function put(rel, buf) {
  const d = path.join(ROOT, rel);
  await fs.mkdir(path.dirname(d), { recursive: true });
  await fs.writeFile(d, buf);
}

function localPath(url) {
  const u = new URL(url);
  if (u.hostname === 'photonweddifly.com') return u.pathname.replace(/^\/+/, '');
  if (u.hostname === 'images.unsplash.com') {
    return `media/unsplash/${crypto.createHash('sha1').update(u.pathname).digest('hex').slice(0, 12)}${path.extname(u.pathname) || '.jpg'}`;
  }
  return `vendor/${u.hostname}/${crypto.createHash('sha1').update(u.toString()).digest('hex').slice(0, 10)}${path.extname(u.pathname) || '.bin'}`;
}

async function getAsset(url) {
  if (assets.has(url)) return assets.get(url);
  const job = (async () => {
    const { buf, type } = await grab(url);
    let rel = localPath(url);
    if (/text\/css/i.test(type) && !rel.endsWith('.css')) rel = rel.replace(/\.[a-z0-9]+$/i, '.css');
    await put(rel, buf);
    if (/text\/css/i.test(type) || /\.css($|\?)/i.test(url)) {
      const txt = buf.toString('utf8');
      const refs = [...new Set([...txt.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((m) => m[1]))];
      for (const raw of refs) {
        if (raw.startsWith('data:') || raw.startsWith('#')) continue;
        const t = abs(raw, url);
        if (t) await getAsset(t).catch((e) => fails.push({ url: t, error: String(e) }));
      }
    }
    return rel;
  })();
  assets.set(url, job);
  return job;
}

const pagePath = (url) => {
  const p = decodeURIComponent(new URL(url).pathname).replace(/^\/+|\/+$/g, '');
  if (!p) return 'index.html';
  if (p.endsWith('.html') || isFile(p)) return p;
  return `${p}/index.html`;
};

async function main() {
  const sm = await fs.readFile(path.join(ROOT, 'sitemap.xml'), 'utf8');
  const urls = [...new Set([...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()))];
  for (const x of ['/awards', '/login', '/register', '/forgot-password']) urls.push(ORIGIN + x);
  console.log('pages:', urls.length);

  const html = new Map();
  const pageAssets = new Map();
  let n = 0;
  await pool(urls, async (url) => {
    try {
      const { buf, type } = await grab(url);
      if (!/text\/html/i.test(type)) { await put(pagePath(url), buf); return; }
      const t = buf.toString('utf8');
      html.set(url, t);
      const refs = new Set();
      for (const m of t.matchAll(/(?:href|src|action|data-callback|data-src|poster)\s*=\s*["']([^"']+)["']/gi)) refs.add(m[1]);
      for (const m of t.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) refs.add(m[1]);
      const list = [];
      for (const raw of refs) {
        if (!raw || raw.startsWith('data:') || raw.startsWith('#') || /^(mailto|tel|javascript):/i.test(raw)) continue;
        const a = abs(raw, url);
        if (!a) continue;
        const au = new URL(a);
        if (au.hostname === 'photonweddifly.com') { if (isFile(au.pathname)) list.push(a); continue; }
        const assetCdn = /(^|\.)(cdnjs\.cloudflare\.com|unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|images\.unsplash\.com)$/.test(au.hostname);
        const fontCss = au.hostname === 'fonts.googleapis.com';
        if (assetCdn && (isFile(au.pathname) || au.hostname === 'images.unsplash.com' || fontCss)) list.push(a);
      }
      pageAssets.set(url, list);
      if (++n % 25 === 0) console.log('fetched', n, '/', urls.length);
    } catch (e) { fails.push({ url, error: String(e) }); }
  });

  const all = [...new Set([...pageAssets.values()].flat())];
  console.log('assets:', all.length);
  let k = 0;
  await pool(all, async (a) => {
    try { await getAsset(a); } catch (e) { fails.push({ url: a, error: String(e) }); }
    if (++k % 40 === 0) console.log('assets', k, '/', all.length);
  }, 10);

  const map = new Map();
  for (const [u, job] of assets) { const rel = await job.catch(() => null); if (rel) map.set(u, rel); }

  const rewrite = (s, pageUrl) => {
    let out = s.replace(/(href|src|action|data-callback|data-src|poster)\s*=\s*(["'])([^"']+)\2/gi, (m, attr, q, raw) => {
      const v = mapUrl(raw, pageUrl);
      return `${attr}=${q}${v}${q}`;
    });
    out = out.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, raw) => `url(${q}${mapUrl(raw, pageUrl)}${q})`);
    return out;
  };
  const mapUrl = (raw, pageUrl) => {
    if (!raw || raw.startsWith('data:') || raw.startsWith('#') || /^(mailto|tel|javascript):/i.test(raw)) return raw;
    const a = abs(raw, pageUrl);
    if (!a) return raw;
    const u = new URL(a);
    if (u.hostname === 'photonweddifly.com') {
      if (isFile(u.pathname)) return '/' + (map.get(a) || u.pathname.replace(/^\/+/, ''));
      return u.pathname + u.search + u.hash;
    }
    if (map.has(a)) return '/' + map.get(a);
    return raw;
  };

  // rewrite local CSS url() to mirrored files
  for (const [orig, rel] of map) {
    if (!rel.endsWith('.css')) continue;
    const file = path.join(ROOT, rel);
    let css = await fs.readFile(file, 'utf8');
    css = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, raw) => {
      if (raw.startsWith('data:') || raw.startsWith('#')) return m;
      const a = abs(raw, orig);
      if (!a) return m;
      const hit = map.get(a);
      return hit ? `url(${q}/${hit}${q})` : m;
    });
    await fs.writeFile(file, css);
  }
  await fs.writeFile(path.join(ROOT, 'tools/asset-map.json'), JSON.stringify([...map], null, 2));

  for (const [url, s] of html) {
    await put(pagePath(url), Buffer.from(rewrite(s, url), 'utf8'));
  }
  await fs.writeFile(path.join(ROOT, 'tools/failures.json'), JSON.stringify(fails, null, 2));
  console.log('done. pages:', html.size, 'assets:', map.size, 'failures:', fails.length);
}

main().catch((e) => { console.error(e); process.exit(1); });
