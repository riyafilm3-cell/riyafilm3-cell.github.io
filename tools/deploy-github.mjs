import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const TOKEN = process.env.GITHUB_TOKEN || process.argv[2];
if (!TOKEN) {
  console.error('usage: GITHUB_TOKEN=xxx node tools/deploy-github.mjs [repo-name]');
  process.exit(1);
}

const API = 'https://api.github.com';
const headers = {
  authorization: `Bearer ${TOKEN}`,
  accept: 'application/vnd.github+json',
  'user-agent': 'photon-clone-deploy',
  'x-github-api-version': '2022-11-28',
};

const api = async (path, opts = {}) => {
  const res = await fetch(API + path, { ...opts, headers: { ...headers, ...(opts.headers || {}) } });
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  return body;
};

const me = await api('/user');
const login = me.login;
const repoName = process.argv[3] || `${login}.github.io`;
const full = `${login}/${repoName}`;
console.log(`user: ${login}`);
console.log(`repo: ${full}`);

try {
  await api(`/repos/${full}`);
  console.log('repo exists');
} catch (e) {
  if (!/-> 404/.test(e.message)) throw e;
  await api('/user/repos', {
    method: 'POST',
    body: JSON.stringify({
      name: repoName,
      description: 'Static clone — demo',
      homepage: `https://${login}.github.io`,
      private: false,
      auto_init: false,
    }),
  });
  console.log('repo created');
}

const remote = `https://x-access-token:${TOKEN}@github.com/${full}.git`;
const run = (args, opts = {}) => execFileSync('git', args, { stdio: 'inherit', ...opts });
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 'deploy-bot',
  GIT_AUTHOR_EMAIL: 'deploy-bot@users.noreply.github.com',
  GIT_COMMITTER_NAME: 'deploy-bot',
  GIT_COMMITTER_EMAIL: 'deploy-bot@users.noreply.github.com',
};

try { await fs.access('.git'); } catch { run(['init', '-b', 'main']); }
try { run(['remote', 'get-url', 'origin'], { stdio: 'ignore' }); run(['remote', 'set-url', 'origin', remote]); }
catch { run(['remote', 'add', 'origin', remote]); }
run(['add', '.'], { env });
run(['commit', '-m', 'Photon public site clone (static demo)'], { env });
run(['push', '-u', 'origin', 'main'], { env });
run(['remote', 'set-url', 'origin', `https://github.com/${full}.git`]);

try {
  await api(`/repos/${full}/pages`);
} catch {
  await api(`/repos/${full}/pages`, { method: 'POST', body: JSON.stringify({ source: { branch: 'main', path: '/' } }) });
}
console.log(`pages: https://${login}.github.io`);
for (let i = 0; i < 30; i++) {
  await new Promise((r) => setTimeout(r, 10000));
  const p = await api(`/repos/${full}/pages/builds/latest`).catch(() => null);
  if (p && p.status === 'built') break;
  console.log('build:', p ? p.status : 'pending');
}
