# Free hosting — Photon clone

Site is 100% static (no build step). ~1,600 files, ~270 MB (mostly blog images).

Before deploying to a real domain, point the absolute URLs at it:

```bash
node tools/set-origin.mjs . https://YOUR-DOMAIN
```

(Until then they point to `http://localhost:4173`.)

## Option A — GitHub Pages (recommended, token ready)

1. Repo name **must be `<github-username>.github.io`**, otherwise the site lives
   under `/<repo>/` and the root-relative links break.
2. Push this folder to that repo, branch `main`.
3. Settings → Pages → Source: *Deploy from a branch* → `main` / root → Save.
4. Site: `https://<github-username>.github.io`

Commands (run only when the repo/token is ready):

```bash
cd "/Users/tma/Pictures/new aap"
node tools/set-origin.mjs . https://<github-username>.github.io
git init -b main
git add .
git commit -m "Photon public site clone"
git remote add origin https://github.com/<github-username>/<github-username>.github.io.git
git push -u origin main
```

Token needed: fine-grained PAT with **Contents: Read and write** (plus repo
creation permission if the repo does not exist yet), or classic token with
`repo` scope. Revoke it after the push.

Free tier: 1 GB site, 100 GB/month bandwidth, HTTPS included.

## Option B — Netlify Drop (no token, fastest)

1. `zip -rX photon-clone.zip . -x "shots/*" "tools/*" "netlify.toml" ".git/*" "*.zip"`
2. Drag the zip to https://app.netlify.com/drop
3. Site settings → Change site name → get `https://<name>.netlify.app`
4. `node tools/set-origin.mjs . https://<name>.netlify.app` and drop the new zip.

Free tier: 100 GB/month bandwidth, HTTPS, pretty URLs (`/about` works).

## Option C — Cloudflare Pages

```bash
npx wrangler pages deploy . --project-name photon-clone
```

Browser login (no token), free unlimited bandwidth, `https://photon-clone.pages.dev`.
Check total upload limit if the dashboard complains (repo is ~270 MB).

## What works after deploy

- All 435 pages, blog posts, images, fonts, animations, pricing tabs, FAQ.
- Forms work in **demo mode** via `public/mock-api.js` (no backend calls):
  login/register/OTP show success. Logged-in login page redirects to `/`;
  `/logout` resets.
- `robots.txt` blocks search engines so the copy does not compete with the
  original site in search results.

## What does not exist (server-side product)

Dashboard, uploads, client galleries, photo selection, AI face recognition,
flipbook generation, real auth/OTP/payments. Those need the original Laravel
backend; a static host cannot run them.

> Content, images and branding belong to Photon Weddifly / Bhagat Photo Art.
> Host publicly only with permission; keep it unlisted/demo-only otherwise.
