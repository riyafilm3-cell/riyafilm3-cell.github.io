# Photon by Weddifly — Full Public Site Clone

A local, self-contained mirror of the public website `https://photonweddifly.com/`
(AI photo selection / face recognition / flipbook SaaS for wedding photographers).

Built by capturing the live site (HTTP mirror + headless-Chrome runtime evidence)
and rebuilding it as a static, runnable copy.

## Run it

```bash
cd "/Users/tma/Pictures/new aap"
node server.mjs
# open http://localhost:4173
```

Any static file server works too, but `server.mjs` also provides the mock form
endpoints (`/login`, `/register`, `/otp/send`, `/forgot-password*`) so the UI
flows complete without the real backend.

## What is included

| Item | Count / result |
|---|---|
| HTML pages (all sitemap URLs + login/register/awards/selection + selection auth) | **435** |
| Downloaded assets (images, CSS, JS, fonts, icons) | **1,144 files** |
| Blog posts (full text + cover images) | all sitemap posts |
| CDN dependencies (Google Fonts, Font Awesome, AOS, Bootstrap, SweetAlert) | localized under `vendor/` |
| Remote or broken asset references left | 0 (except assets already 404 on the live site) |
| Form flows | mocked locally (no calls to the real backend) |

Structure: clean URLs (`/about` → `about/index.html`), assets under `public/`,
external libraries under `vendor/`, blog media under `media/spaces/`.

## Fidelity check (live vs local, same headless Chrome)

Full-page screenshots were captured on both sides with animations frozen and
compared pixel-by-pixel (`tools/shot.mjs`, `tools/diffrun.mjs`):

| Page | Differing pixels |
|---|---|
| Home — desktop 1440px | 0.257 % |
| Home — mobile 390px | 0.387 % |
| Plans | 0.258 % |
| Blog post | 0.289 % |
| Selection access-code screen (`/selection`) | 0.000 % |
| Login | 0.000 % |
| Selection app login (`/selection/auth`) | 0.000 % |

Baseline noise: the **live site against itself** differs by ~2.3 % between two
captures (timed offer popup, auto-scrolling marquees, lazy images). The clone is
therefore closer to the live page than the live page is to itself.

DOM audit: identical scroll heights, identical section/text/image geometry
(42/42 sections, 26/26 images on the home page).

## Not copied (impossible from outside the server)

- Laravel/PHP backend code, database, admin panel, dashboards.
- Real authentication, OTP/SMS, payments, uploads, AI face-recognition and
  flipbook generation services.
- Third-party integrations (WhatsApp, Razorpay, etc.).

Forms and OTP buttons are wired to local mock endpoints so the interface behaves
as expected, but no real account or data is created.

Demo auth (`public/mock-api.js`, client-side): sign-up stores accounts in
`localStorage` (SHA-256 password hash) with email uniqueness and password
confirmation; login validates those credentials and keeps a local session.
Wrong credentials show an error, the header switches to **Logout** sitewide, and
`/logout` clears the session. OTP and forgot-password are removed on purpose.
This is browser-local demo auth — not a real server authentication system.
`POST /selection/auth` shows a page explaining that access-code verification
needs the live backend — the photo-selection gallery itself is not part of any
public mirror.

### Photo selection app — important

The product (studio dashboard, upload, client gallery, photo selection, AI face
recognition, flipbook) is a login/access-code gated Laravel application. Only
its two public entry screens (`/selection`, `/selection/auth`) are mirrored and
they are pixel-identical (0.000 %). The working app cannot be copied from the
public web without the server code, database, storage and AI services.

## Rebuild / re-verify tooling (`tools/`)

- `mirror.mjs` — crawl sitemap, download pages + assets, localize CSS/fonts.
- `mirror-spaces.mjs` — mirror blog images from the DigitalOcean Spaces bucket.
- `postprocess.mjs` — rewrite origin URLs, report missing local references.
- `fix-fonts.mjs` — repair entity-escaped Google Fonts URLs.
- `shot.mjs` — CDP full-page screenshot (`stable`/`hideimg` modes).
- `diffrun.mjs` — pixel diff with band report.
- `audit.mjs`, `stack.mjs` — DOM geometry and element-stack comparison.

Open `compare.html` for side-by-side screenshots.

## Free hosting

Static build, no server needed. See `DEPLOY.md` for GitHub Pages (1 GB free),
Netlify Drop (no token) and Cloudflare Pages. Forms work on any static host via
`public/mock-api.js`; run `node tools/set-origin.mjs . https://your-domain`
before the final deploy so canonical/OG/share URLs point at the live domain.

> Content, branding and imagery belong to Photon Weddifly / Bhagat Photo Art.
> This mirror is for study/reference use.
