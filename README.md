# ListCraft AI

Marketplace-ready titles, tags, descriptions and pricing for global sellers — **Etsy, BOOTH (Japan), Gumroad and Amazon KDP**.

ListCraft AI is a zero-build static web app (pure HTML / CSS / JS) with an optional Vercel serverless function (`api/generate.js`) for live AI generation through any OpenAI-compatible API.

- **Free plan:** 3 listing generations (no sign-up, stored in the browser).
- **Pro plan:** $9/month, unlimited generations, billed through **Polar** (Merchant of Record).
- **Works out of the box:** the built-in *Smart Template* engine runs entirely in the browser — no API key needed.
- **Optional AI mode:** deploy with an LLM API key to replace templates with AI-written copy, still validated against the same marketplace limits.

---

## Features

| | |
|---|---|
| **Etsy** | Title with live 140-character counter · 13 SEO tags (20-char limit, character validation, duplicate check) · SEO description + Google snippet preview · USD price guide |
| **BOOTH** | Japanese title (191 hard / 100 recommended) · 20 Japanese tags (BOOTH allows up to 100 since Oct 2026) · Japanese description with ▼ sections · JPY price guide |
| **Gumroad** | Headline (80-char recommended) · benefit bullets · sales description · USD pricing guide |
| **Amazon KDP** | Book title + subtitle (combined 200-char limit) · 7 backend keywords (50 chars each, banned-term detection) · description (4,000-char limit, link/email detection) · 3 category suggestions · eBook + paperback pricing |
| **All marketplaces** | Editable outputs, live counters & rule checklist, one-click copy for every section / tag / keyword and "Copy full listing" |
| **Monetization** | 3-free-tries counter with Pro ($9/mo) upgrade modal, ready for a Polar checkout link, `?checkout=success` Pro activation, pricing section, FAQ |
| **Legal** | Dedicated `terms.html`, `privacy.html`, `refund.html` (14-day money-back guarantee) linked from the footer — required for Polar review |
| **Design** | Modern, responsive (mobile-first), keyboard-accessible tabs, modal and native `<details>` FAQ, reduced-motion support, no tracking cookies |

---

## File structure

```
listcraft-ai/
├── index.html            Landing page + interactive generator + pricing + FAQ + modal
├── terms.html            Terms of Service
├── privacy.html          Privacy Policy
├── refund.html           Refund Policy (14-day money-back guarantee)
├── assets/
│   ├── styles.css        All styles (landing, generator, legal pages, responsive)
│   ├── config.js         ★ EDIT THIS: Polar checkout URL, AI mode toggle, free tries, price label
│   └── app.js            Generator engine, validators, copy buttons, tries counter, modal
├── api/
│   └── generate.js       Optional Vercel serverless function (OpenAI-compatible Chat Completions)
├── package.json          Minimal metadata (no dependencies, no build step)
├── robots.txt
└── README.md
```

No frameworks, no bundler, no `npm install`. Every path is relative so the site also works from a GitHub Pages sub-path (`https://<user>.github.io/<repo>/`).

---

## Run locally

```bash
cd projects/listcraft-ai
python3 -m http.server 8080
# open http://localhost:8080
```

or simply open `index.html` in a browser (Smart Template mode works from `file://`).

Quick manual checks:

1. Pick a marketplace tab → "Fill with an example" → **Generate listing**.
2. Edit the title / tags and watch counters, validation badges and the rule checklist update.
3. Use the copy buttons (each section, each tag, "Copy full listing").
4. Generate 3 times → the **Pro upgrade modal** appears (a 4th click re-opens it).
5. Footer links → Terms / Privacy / Refund pages.
6. Reset the trial locally in DevTools: `localStorage.removeItem('listcraft.v1.tries')` (and `listcraft.v1.pro` for Pro status).

---

## Deploy

### Option A — GitHub Pages (static, smart templates only)

1. Create a GitHub repository (for example `listcraft-ai`).
2. Push the contents of this folder to the `main` branch (root of the repo).
3. Repository **Settings → Pages → Build and deployment**: Source = *Deploy from a branch*, Branch = `main`, Folder = `/ (root)` → Save.
4. Your site is live at `https://<username>.github.io/<repo>/` within a few minutes.
5. Keep `aiEnabled: false` in `assets/config.js` (GitHub Pages cannot run `api/generate.js`). Everything else — including the Polar checkout link — works.

> If ListCraft AI lives inside a larger repository, either copy this folder into a dedicated repo for GitHub Pages, or use Vercel with **Root Directory** set to `projects/listcraft-ai`.

### Option B — Vercel (recommended: static site + AI function)

1. In Vercel: **Add New → Project → Import** the GitHub repository.
2. Set **Root Directory** to this folder (for example `projects/listcraft-ai`). Framework preset: **Other**. Build command: none. Output directory: leave default (root).
3. Deploy — `index.html` and the other static pages are served directly, and `api/generate.js` automatically becomes `POST https://<project>.vercel.app/api/generate`.
4. Enable AI mode (optional):
   - Vercel → Project → **Settings → Environment Variables**:
     | Variable | Required | Example |
     |---|---|---|
     | `OPENAI_API_KEY` | yes (for AI mode) | `sk-...` |
     | `OPENAI_MODEL` | no (default `gpt-4o-mini`) | `gpt-4o-mini` |
     | `OPENAI_BASE_URL` | no (default `https://api.openai.com/v1`) | `https://openrouter.ai/api/v1` |
   - Edit `assets/config.js` → `aiEnabled: true`, commit and push (Vercel redeploys automatically).
   - Without `OPENAI_API_KEY`, the endpoint returns `503 AI_NOT_CONFIGURED` and the front-end silently uses the Smart Template engine.
5. Use the resulting `https://<project>.vercel.app` URL (or your custom domain) as the public HTTPS site for Polar.

> **Never** put your API key in `assets/config.js` or any front-end file. The key lives only in server-side environment variables.

---

## Connect Polar (payments)

Polar review needs a live, public HTTPS site with a clear product description, transparent pricing, and Terms / Privacy / Refund pages. All of that is already here.

1. In the [Polar dashboard](https://polar.sh), create an organization and a **Product**:
   - Name: `ListCraft AI Pro`
   - Price: `$9` / month (recurring subscription)
   - Description: unlimited listing generations for Etsy, BOOTH, Gumroad and Amazon KDP
2. Copy the product's **checkout link** (looks like `https://buy.polar.sh/polar_cl_XXXXXXXXXXXX`).
3. Paste it into `assets/config.js`:
   ```js
   polarCheckoutUrl: 'https://buy.polar.sh/polar_cl_XXXXXXXXXXXX',
   ```
4. Commit and deploy again. The upgrade modal's button and the pricing card now point to Polar checkout.
5. Recommended: set the product's **Success URL** in Polar to `https://<your-domain>/?checkout=success`. When customers return with that parameter, the app sets Pro status on that browser (`localStorage`) and shows a "Pro is active" toast.
6. Polar's customer portal (from the receipt email) handles cancellation, invoices and payment methods automatically.
7. Optional: put the site URL in the Polar organization's website field and the support email as `koreansumilim@gmail.com`.

**Notes on the MVP Pro check**
- Pro status is stored per browser in `localStorage` (`listcraft.v1.pro`) — enough for an MVP. For stricter license enforcement, use Polar's customer portal / license-key endpoints or a small server-side check before calling `api/generate`.
- Until `polarCheckoutUrl` is filled in, the modal shows a friendly "Polar checkout is being connected" note with the support email instead of a dead button.

---

## Where to edit what

| What | File | Key |
|---|---|---|
| Polar checkout link | `assets/config.js` | `polarCheckoutUrl` |
| AI mode on/off | `assets/config.js` | `aiEnabled` |
| Number of free tries (default 3) | `assets/config.js` | `freeTries` |
| Pro price shown in UI (default `$9`) | `assets/config.js` | `proPriceLabel` |
| Support email | `assets/config.js` + legal pages | `supportEmail`, `koreansumilim@gmail.com` |
| Colors / fonts / spacing | `assets/styles.css` | `:root` variables |
| Marketplace rules, category keyword banks, prices | `assets/app.js` | `MARKETS`, `CATEGORIES`, `priceGuide` |
| AI system prompts & limits | `api/generate.js` | `SYSTEM_PROMPTS`, `normalizeOutput` |

---

## Marketplace rules built in (checked December 2026)

| Platform | Rule | How it is enforced |
|---|---|---|
| **Etsy** | Title ≤ 140 characters | `maxlength=140`, live counter, checklist |
| **Etsy** | 13 tags, ≤ 20 characters each; letters/numbers/spaces (apostrophe & hyphen inside a word only); `& % : +` once each in a title | Tag inputs `maxlength=20`, character regex, duplicate check, special-char check |
| **BOOTH** | Up to 100 tags (since 7 Oct 2026); product name input limit 191 chars; search shows first ~30 chars | 20 focused tags generated, title kept ≤ 100 chars (warn) / 191 (error) |
| **Gumroad** | Headline best under 80 chars; benefit bullets; sales description | Live counter (warn over 80), bullet count check |
| **Amazon KDP** | Title + subtitle < 200 chars combined; 7 keyword boxes ≤ 50 chars each; description ≤ 4,000 chars including HTML; up to 3 categories | Combined counter, per-keyword 50-char counters, banned-term check, description 4,000 `maxlength`, URL/email/price detection |

Sources: Etsy Help — *How to Create a Listing* / *How to Use Tags* (help.etsy.com); BOOTH Help — *商品タグは何個まで設定できますか？* (booth.pixiv.help, 100-tag limit from Oct 2026) and BOOTH product-page guidance (design-works.jp, Aug 2026); KDP Help — *Metadata Guidelines for Books*, *Write a Book Description*, keyword/category guides (kdp.amazon.com; kdpbook.io, Oct 2026).

> Marketplace rules change. Before publishing, always confirm in the platform's official help centre. Suggested prices are guidance, not promises of sales.

---

## Security & privacy notes

- The front end is 100% static; there is no database and no account system.
- In Smart Template mode, inputs never leave the browser.
- In AI mode, inputs are sent to `api/generate` → AI provider per request; the endpoint does not persist them. A simple in-memory rate limit (20 requests/minute per IP) reduces abuse.
- `api/generate.js` accepts any OpenAI-compatible endpoint (`OPENAI_BASE_URL`) with `response_format: { type: 'json_object' }`; if a provider rejects that option, remove that line in `api/generate.js`.
- The API key exists only as a Vercel environment variable.
- No analytics or advertising cookies are included. See `privacy.html` for details.

---

## 🇰🇷 빠른 시작 (한국어)

1. **미리보기**: `python3 -m http.server 8080` 실행 후 `http://localhost:8080` — 회원가입 없이 3회 무료 생성, 4번째부터 업그레이드 창이 뜹니다.
2. **배포 (무료·간단)**: GitHub 저장소를 만들어 이 폴더 파일을 `main`에 올리고 **Settings → Pages → main / (root)** 선택 → `https://<아이디>.github.io/<저장소>/` 로 공개됩니다. (이 경우 AI 모드 없이 기본 스마트 템플릿으로 완전히 동작)
3. **AI 모드까지 쓰려면 Vercel 권장**: Vercel에서 저장소 Import → Root Directory를 이 폴더로 지정 → **Settings → Environment Variables**에 `OPENAI_API_KEY` 추가 → `assets/config.js`의 `aiEnabled: true`로 바꿔 다시 배포.
4. **Polar 결제 연결**: Polar 대시보드에서 `$9/월` 구독 상품을 만들고 체크아웃 링크를 `assets/config.js`의 `polarCheckoutUrl`에 붙여넣으면 끝. (Polar 상품의 Success URL은 `https://<사이트주소>/?checkout=success` 로 설정하면 결제 복귀 시 자동으로 Pro가 켜집니다.)
5. **주의**: `OPENAI_API_KEY`는 절대 `config.js` 같은 프론트 파일에 넣지 말고 Vercel 환경변수에만 넣습니다. Pro 상태는 MVP용으로 브라우저 `localStorage`에 저장됩니다.
6. **문의 이메일**: `koreansumilim@gmail.com` — 모든 정책 페이지와 푸터에 연결되어 있습니다.
