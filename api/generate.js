/* ==========================================================================
   ListCraft AI — optional AI generation endpoint (Vercel Serverless Function)
   --------------------------------------------------------------------------
   - OpenAI-compatible Chat Completions API (OpenAI, OpenRouter, Together, etc.)
   - CommonJS so it runs on Vercel's default Node runtime with zero config.
   - Environment variables (set in Vercel → Settings → Environment Variables):
       OPENAI_API_KEY   (required to enable AI mode)
       OPENAI_MODEL     (optional, default: gpt-4o-mini)
       OPENAI_BASE_URL  (optional, default: https://api.openai.com/v1)
   - If no API key is configured the function answers 503 AI_NOT_CONFIGURED and
     the front-end silently falls back to its built-in Smart Template engine.
   ========================================================================== */

'use strict';

const MAX_BODY_BYTES = 24 * 1024;

const TONE_LABELS = {
  warm: 'warm and friendly',
  professional: 'professional and trustworthy',
  playful: 'playful and upbeat',
  minimal: 'minimal and crisp',
  luxury: 'refined and luxurious'
};

const SYSTEM_PROMPTS = {
  etsy: [
    'You are an expert Etsy SEO copywriter for digital products and handmade goods.',
    'Return ONLY a JSON object with this exact shape: {"title": string, "tags": string[], "description": string}.',
    'Rules:',
    '- title: max 140 characters, front-load the product name and main keyword, no repeated keywords, avoid ALL CAPS, use & % : + at most once each, pipe separators like "A | B | C" are fine.',
    '- tags: exactly 13 tags, lowercase, each max 20 characters, letters/numbers/spaces only (apostrophes and hyphens allowed inside a word), no duplicates, phrased the way buyers search.',
    '- description: 700-1400 characters of plain text with line breaks, structured with short ALL-CAPS sections: opening hook paragraph, WHAT\'S INSIDE (bullets), WHY YOU\'LL LOVE IT (bullets), PERFECT FOR, HOW IT WORKS (numbered), GOOD TO KNOW (digital product notice). Weave keywords in naturally; never keyword-stuff.',
    '- Write in English. Never promise rankings, sales or Etsy endorsement.'
  ].join('\n'),
  booth: [
    'You are a Japanese e-commerce copywriter specializing in BOOTH (pixiv) digital products.',
    'Return ONLY a JSON object with this exact shape: {"title": string, "tags": string[], "description": string}.',
    'Rules:',
    '- Write everything in natural, polite Japanese (です・ます調). Keep product names in English only if natural.',
    '- title: max 100 characters (hard limit 191), use 【】 brackets, include the product type and a benefit, e.g. 【即時ダウンロード】商品名｜特徴｜PDF対応.',
    '- tags: exactly 20 short Japanese keywords, each max 20 characters, no duplicates, terms buyers search on BOOTH.',
    '- description: 400-900 Japanese characters with ▼ sections: introduction, ▼ 収録内容 (bullets), ▼ おすすめポイント (bullets), ▼ 商品仕様 (format, download, usage), ▼ ご注意 (digital product notice).',
    '- Do not invent file formats or sizes the user did not mention.'
  ].join('\n'),
  gumroad: [
    'You are a direct-response copywriter for Gumroad digital products.',
    'Return ONLY a JSON object with this exact shape: {"headline": string, "bullets": string[], "description": string}.',
    'Rules:',
    '- headline: max 80 characters, benefit-driven, product name plus a clear outcome.',
    '- bullets: 5-7 benefit bullets as plain strings WITHOUT leading bullet characters.',
    '- description: 700-1500 characters of plain text with line breaks and sections: opening hook, WHAT\'S INSIDE (bullets), WHO IT\'S FOR, HOW IT WORKS (numbered), WHAT YOU GET.',
    '- Write in English. Keep claims honest and specific to the features provided.'
  ].join('\n'),
  kdp: [
    'You are an Amazon KDP metadata specialist for self-published books.',
    'Return ONLY a JSON object with this exact shape: {"title": string, "subtitle": string, "keywords": string[], "description": string, "categories": string[]}.',
    'Rules:',
    '- title: the book title, max 60 characters recommended; never include "bestselling", "free", "new", other authors or HTML.',
    '- subtitle: max 100 characters; title + subtitle together must be fewer than 200 characters; no colon at the start.',
    '- keywords: exactly 7 backend keywords, each max 50 characters, 2-3 word reader search phrases; no duplicates; no prohibited terms (free, bestselling, bestseller, new, sale, kindle, kindle unlimited, unlimited, ebook, e-book, kdp, prime); do not repeat the full title.',
    '- description: max 4000 characters of plain text with short paragraphs and bullets; NO URLs, email addresses, prices, review requests or promotions.',
    '- categories: 3 plausible Amazon browse category paths written like "Self-Help > Time Management".',
    '- Write in English.'
  ].join('\n')
};

/* --------------------------------------------------------------------------
   Simple in-memory rate limiter (best effort on serverless)
   -------------------------------------------------------------------------- */

const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX = 20;
const rateBuckets = new Map();

function isRateLimited(ip) {
  const now = Date.now();
  const arr = (rateBuckets.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (arr.length >= RATE_MAX) {
    rateBuckets.set(ip, arr);
    return true;
  }
  arr.push(now);
  rateBuckets.set(ip, arr);
  if (rateBuckets.size > 5000) rateBuckets.clear();
  return false;
}

/* --------------------------------------------------------------------------
   Helpers
   -------------------------------------------------------------------------- */

function clean(s, max) {
  let out = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  if (max && out.length > max) out = out.slice(0, max).trim();
  return out;
}

function cleanText(s, max) {
  let out = String(s == null ? '' : s).replace(/\r\n/g, '\n').trim();
  if (max && out.length > max) out = out.slice(0, max).trim();
  return out;
}

function asStringArray(v) {
  if (Array.isArray(v)) return v.filter((x) => typeof x === 'string');
  if (typeof v === 'string') return v.split(/\n|,/).map((x) => x.trim()).filter(Boolean);
  return [];
}

function safeJsonParse(text) {
  if (typeof text !== 'string') return null;
  let t = text.trim();
  const fence = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) t = fence[1].trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start !== -1 && end > start) t = t.slice(start, end + 1);
  try {
    return JSON.parse(t);
  } catch (e) {
    return null;
  }
}

function sanitizeEtsyTag(raw) {
  let t = String(raw || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}' -]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^['-]+/, '')
    .replace(/['-]+$/, '');
  if (t.length > 20) {
    const cut = t.slice(0, 20);
    const sp = cut.lastIndexOf(' ');
    t = (sp >= 11 ? cut.slice(0, sp) : cut).replace(/[' -]+$/, '');
  }
  return t;
}

function uniqueByLower(arr) {
  const seen = new Set();
  const out = [];
  arr.forEach((x) => {
    const k = String(x).toLowerCase();
    if (x && !seen.has(k)) {
      seen.add(k);
      out.push(x);
    }
  });
  return out;
}

function truncateAtWord(str, max) {
  if (str.length <= max) return str;
  const cut = str.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s|,;:\-]+$/, '');
}

/* --------------------------------------------------------------------------
   Normalize AI output so it always fits marketplace hard limits
   -------------------------------------------------------------------------- */

function normalizeOutput(market, raw) {
  if (market === 'etsy') {
    const title = truncateAtWord(clean(raw.title, 300), 140);
    const tags = uniqueByLower(asStringArray(raw.tags).map(sanitizeEtsyTag).filter((t) => t.length >= 2)).slice(0, 13);
    const description = cleanText(raw.description, 60000);
    return { title, tags, description };
  }
  if (market === 'booth') {
    const title = clean(raw.title, 191);
    const tags = uniqueByLower(asStringArray(raw.tags).map((t) => clean(t, 24)).filter(Boolean)).slice(0, 20);
    const description = cleanText(raw.description, 20000);
    return { title, tags, description };
  }
  if (market === 'gumroad') {
    const headline = truncateAtWord(clean(raw.headline, 300), 80);
    let bullets = [];
    if (Array.isArray(raw.bullets)) bullets = raw.bullets.filter((b) => typeof b === 'string' && b.trim());
    else if (typeof raw.bullets === 'string') bullets = raw.bullets.split('\n').filter((b) => b.trim());
    bullets = bullets.map((b) => b.replace(/^[\s•\-\u2713]+/, '').trim()).filter(Boolean).slice(0, 8);
    const description = cleanText(raw.description, 20000);
    return { headline, bullets, description };
  }
  // kdp
  const title = clean(raw.title, 120);
  let subtitle = clean(raw.subtitle, 180);
  if (title && subtitle && title.length + subtitle.length > 196) subtitle = truncateAtWord(subtitle, Math.max(20, 196 - title.length));
  const banned = /\b(free|bestselling|best seller|best-seller|newly released|sale|discount|cheap|kindle|ebook|e-book|kdp|unlimited|prime)\b/i;
  const keywords = uniqueByLower(asStringArray(raw.keywords).map((k) => {
    let t = clean(String(k || '').replace(/[<>]/g, ' '), 50);
    return t;
  }).filter((k) => k && !banned.test(k))).slice(0, 7);
  let description = cleanText(raw.description, 4000);
  if (description.length > 4000) description = description.slice(0, 4000);
  const categories = uniqueByLower(asStringArray(raw.categories).map((c) => clean(c, 120)).filter(Boolean)).slice(0, 3);
  return { title, subtitle, keywords, description, categories };
}

/* --------------------------------------------------------------------------
   Handler
   -------------------------------------------------------------------------- */

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(204).end();
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'METHOD_NOT_ALLOWED' });
    return;
  }

  const apiKey = process.env.OPENAI_API_KEY;
  const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';

  if (!apiKey) {
    res.status(503).json({
      ok: false,
      error: 'AI_NOT_CONFIGURED',
      message: 'Set OPENAI_API_KEY in the deployment environment to enable AI mode. The built-in Smart Template engine works without it.'
    });
    return;
  }

  // Parse body (Vercel parses JSON automatically; guard for string bodies too)
  let body = req.body;
  if (typeof body === 'string') {
    if (body.length > MAX_BODY_BYTES) {
      res.status(413).json({ ok: false, error: 'PAYLOAD_TOO_LARGE' });
      return;
    }
    body = safeJsonParse(body) || {};
  }
  if (!body || typeof body !== 'object') body = {};

  const ip = String((req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || 'unknown').split(',')[0].trim();
  if (isRateLimited(ip)) {
    res.status(429).json({ ok: false, error: 'RATE_LIMITED', message: 'Too many requests. Please wait a minute and try again.' });
    return;
  }

  const market = String(body.marketplace || body.market || '').toLowerCase();
  if (!SYSTEM_PROMPTS[market]) {
    res.status(400).json({ ok: false, error: 'INVALID_MARKETPLACE', allowed: Object.keys(SYSTEM_PROMPTS) });
    return;
  }

  const productName = clean(body.productName, 120);
  const featuresRaw = cleanText(body.features, 600);
  const keywordsRaw = cleanText(body.keywords, 240);
  const tone = TONE_LABELS[body.tone] ? body.tone : 'warm';
  const price = typeof body.price === 'number' && isFinite(body.price) ? body.price : null;

  if (!productName) {
    res.status(400).json({ ok: false, error: 'MISSING_PRODUCT_NAME' });
    return;
  }
  if (!featuresRaw) {
    res.status(400).json({ ok: false, error: 'MISSING_FEATURES' });
    return;
  }

  const userPrompt = [
    'Marketplace: ' + market,
    'Product name: ' + productName,
    'Key features / what\'s inside: ' + featuresRaw,
    'Keywords (optional): ' + (keywordsRaw || '(none provided — choose strong buyer search terms yourself)'),
    'Tone: ' + TONE_LABELS[tone],
    price != null ? 'Seller\'s current price (for context only, do not print price in body copy): ' + price : 'Seller\'s current price: (not provided)',
    '',
    'Generate the listing JSON now. Follow every rule in the system prompt. Do not wrap the JSON in markdown.'
  ].join('\n');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);

  try {
    const response = await fetch(baseUrl + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + apiKey
      },
      body: JSON.stringify({
        model: model,
        temperature: 0.7,
        max_tokens: 1600,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPTS[market] },
          { role: 'user', content: userPrompt }
        ]
      }),
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (!response.ok) {
      let detail = '';
      try { detail = (await response.text()).slice(0, 500); } catch (e) { detail = ''; }
      console.error('[listcraft] AI upstream error', response.status, detail);
      res.status(502).json({ ok: false, error: 'AI_UPSTREAM_ERROR', status: response.status });
      return;
    }

    const json = await response.json();
    const content = json && json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
    const parsed = safeJsonParse(content);
    if (!parsed || typeof parsed !== 'object') {
      res.status(502).json({ ok: false, error: 'AI_BAD_OUTPUT' });
      return;
    }

    const data = normalizeOutput(market, parsed);
    res.status(200).json({ ok: true, source: 'ai', model: model, data: data });
  } catch (err) {
    clearTimeout(timeout);
    const aborted = err && err.name === 'AbortError';
    console.error('[listcraft] AI request failed:', aborted ? 'timeout' : (err && err.message));
    res.status(502).json({ ok: false, error: aborted ? 'AI_TIMEOUT' : 'AI_ERROR' });
  }
};
