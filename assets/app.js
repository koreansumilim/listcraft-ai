/* ==========================================================================
   ListCraft AI — front-end application
   - 4 marketplaces with real rule limits enforced in UI & output
   - Built-in Smart Template generator (works offline / GitHub Pages)
   - Optional AI mode via api/generate.js (set aiEnabled: true in config.js)
   - 3 free tries (localStorage) + Pro upgrade modal with Polar checkout URL
   No dependencies. Works from file://, GitHub Pages sub-paths and Vercel.
   ========================================================================== */

(function () {
  'use strict';

  /* ------------------------------------------------------------------------
     Utilities
     ------------------------------------------------------------------------ */

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  function val(sel) {
    const el = $(sel);
    return el ? el.value : '';
  }

  function textOf(sel) {
    const el = $(sel);
    return el ? el.textContent.trim() : '';
  }

  function clean(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }

  function capFirst(s) {
    s = String(s || '');
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  function dedupeStrings(arr) {
    const seen = new Set();
    const out = [];
    arr.forEach((raw) => {
      const s = clean(raw);
      if (!s) return;
      const k = s.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(s);
      }
    });
    return out;
  }

  function shorten(str, max) {
    let s = clean(str).replace(/[.,;:]+$/, '');
    if (s.length <= max) return s;
    const cut = s.slice(0, max);
    const sp = cut.lastIndexOf(' ');
    let out = sp > max * 0.55 ? cut.slice(0, sp) : cut;
    out = out.replace(/[\s,;:|\-–—]+$/, '');
    return out || s.slice(0, max);
  }

  function truncateAtWord(str, max) {
    if (str.length <= max) return str;
    const cut = str.slice(0, max);
    const sp = cut.lastIndexOf(' ');
    return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s|,;:\-–—]+$/, '');
  }

  function flashCopied(btn) {
    btn.classList.add('is-copied');
    const label = btn.querySelector('span');
    const prev = label ? label.textContent : null;
    if (label) label.textContent = 'Copied';
    setTimeout(() => {
      btn.classList.remove('is-copied');
      if (label && prev !== null) label.textContent = prev;
    }, 1500);
  }

  /* ------------------------------------------------------------------------
     Icons
     ------------------------------------------------------------------------ */

  const ICON_COPY =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
  const ICON_CHECK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>';
  const ICON_WARN =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4m0 4h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>';
  const ICON_X =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const ICON_SPARK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/></svg>';
  const ICON_TAG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5" fill="currentColor"/></svg>';

  /* ------------------------------------------------------------------------
     Config & state
     ------------------------------------------------------------------------ */

  const CFG = Object.assign(
    {
      brand: 'ListCraft AI',
      supportEmail: 'koreansumilim@gmail.com',
      proPriceLabel: '$9',
      freeTries: 3,
      polarCheckoutUrl: '',
      aiEnabled: false,
      aiEndpoint: 'api/generate'
    },
    window.LISTCRAFT_CONFIG || {}
  );

  const FREE_TRIES = Number(CFG.freeTries) > 0 ? Math.floor(Number(CFG.freeTries)) : 3;
  const TRIES_KEY = 'listcraft.v1.tries';
  const PRO_KEY = 'listcraft.v1.pro';

  const memStore = {};
  const store = {
    get(key, fallback) {
      try {
        const v = window.localStorage.getItem(key);
        return v === null ? fallback : JSON.parse(v);
      } catch (e) {
        return key in memStore ? memStore[key] : fallback;
      }
    },
    set(key, value) {
      try {
        window.localStorage.setItem(key, JSON.stringify(value));
      } catch (e) {
        memStore[key] = value;
      }
    }
  };

  const state = {
    market: 'etsy',
    tries: 0,
    pro: false,
    loading: false,
    result: null,
    source: 'template'
  };

  let els = {};
  let lastFocus = null;

  /* ------------------------------------------------------------------------
     Marketplace configuration
     ------------------------------------------------------------------------ */

  const MARKETS = {
    etsy: {
      name: 'Etsy',
      currency: 'USD',
      symbol: '$',
      priceLabel: 'Your price (USD, optional)',
      pricePlaceholder: '7.90',
      rules: ['Title ≤ 140 chars', '13 tags × 20 chars', 'SEO description', 'USD price guide'],
      placeholders: {
        name: 'e.g. 2027 Printable Budget Planner',
        features: 'e.g. 12 monthly spreads, expense tracker, savings goals, instant download PDF',
        keywords: 'e.g. budget planner, debt tracker, finance printable',
        nameHint: 'Use the name your buyers would search for.',
        featuresHint: 'Separate items with commas or new lines — up to 6 are used.',
        kwHint: 'Extra search terms buyers use — we weave them in naturally.'
      },
      example: {
        name: '2027 Printable Budget Planner',
        features:
          '12 monthly spreads, expense and income tracker, savings goal worksheets, debt payoff log, instant download PDF, US Letter and A4 sizes',
        keywords: 'budget planner, expense tracker, printable budget, debt tracker, finance printable',
        tone: 'warm',
        price: '7.90'
      }
    },
    booth: {
      name: 'BOOTH',
      currency: 'JPY',
      symbol: '¥',
      priceLabel: 'Your price (JPY, optional)',
      pricePlaceholder: '980',
      rules: ['商品名 ≤ 191 chars (aim ≤ 100)', 'Up to 100 tags (we suggest 20)', 'Japanese description', 'JPY price guide'],
      placeholders: {
        name: 'e.g. Seoul Travel Guide 2026',
        features: 'e.g. 60 pages PDF, local food spots, subway map guide, shopping streets, Korean phrases',
        keywords: 'e.g. Seoul travel, Korea guide, ソウル 旅行, 韓国 ガイド',
        nameHint: 'English or Japanese name — we adapt it into Japanese for BOOTH.',
        featuresHint: 'Recognisable common words are translated to Japanese automatically; others are kept as-is.',
        kwHint: 'Japanese keywords work best for BOOTH search. Mixed terms are converted where possible.'
      },
      example: {
        name: 'Seoul Travel Guide 2026',
        features: '60 pages PDF, local food spots, subway map guide, shopping streets, Korean phrases',
        keywords: 'Seoul travel, Korea guide, ソウル 旅行, 韓国 ガイド',
        tone: 'professional',
        price: '980'
      }
    },
    gumroad: {
      name: 'Gumroad',
      currency: 'USD',
      symbol: '$',
      priceLabel: 'Your price (USD, optional)',
      pricePlaceholder: '19',
      rules: ['Headline ≤ 80 chars (rec.)', 'Benefit bullets', 'Sales description', 'USD pricing guide'],
      placeholders: {
        name: 'e.g. Notion Life OS Template',
        features: 'e.g. All-in-one dashboard, habit tracker, goal planner, project manager, finance tracker',
        keywords: 'e.g. notion template, life planner, productivity dashboard',
        nameHint: 'The product name shown on your Gumroad card and checkout.',
        featuresHint: 'Each item becomes a benefit bullet — up to 6 are used.',
        kwHint: 'Optional search terms to weave into your description.'
      },
      example: {
        name: 'Notion Life OS Template',
        features: 'All-in-one dashboard, habit tracker, goal planner, project manager, finance tracker, video walkthrough',
        keywords: 'notion template, life planner, productivity dashboard',
        tone: 'minimal',
        price: '19'
      }
    },
    kdp: {
      name: 'Amazon KDP',
      currency: 'USD',
      symbol: '$',
      priceLabel: 'Your eBook price (USD, optional)',
      pricePlaceholder: '4.99',
      rules: ['Title + subtitle ≤ 200 chars', '7 keywords × 50 chars', 'Description ≤ 4,000 chars', '3 category suggestions'],
      placeholders: {
        name: 'e.g. The 10-Minute Budget Habit',
        features: 'e.g. Simple monthly budgeting system, 52 weekly money prompts, debt payoff worksheets, printable trackers',
        keywords: 'e.g. budgeting for beginners, money habits, debt free journey',
        nameHint: 'Your book title as it appears on the cover (KDP suggests under 60 characters).',
        featuresHint: 'What will readers learn or find inside? Each item becomes a bullet in the description.',
        kwHint: 'Reader search phrases (2–3 words each). We build 7 backend keyword slots.'
      },
      example: {
        name: 'The 10-Minute Budget Habit',
        features: 'Simple monthly budgeting system, 52 weekly money prompts, debt payoff worksheets, beginner-friendly steps, printable trackers',
        keywords: 'budgeting for beginners, personal finance book, money habits, debt free journey',
        tone: 'professional',
        price: '4.99'
      }
    }
  };

  /* ------------------------------------------------------------------------
     Category knowledge base (detected from the input)
     ------------------------------------------------------------------------ */

  const CATEGORIES = {
    planner: {
      id: 'planner',
      label: 'planner / tracker',
      noun: 'planner',
      goal: 'stay on top of your day, money or habits without the overwhelm',
      audience: 'students, busy professionals and anyone who loves a calmer, clearer routine',
      audienceFull: 'Students, busy professionals and anyone who loves a calmer, clearer routine.',
      loveBullet: 'Print at home or use it on a tablet — works with GoodNotes, Notability and any PDF app.',
      gumroadBullet: 'Print it or use it digitally — your routine works however you like to plan.',
      kdpSubtitle: 'A Practical Workbook to Plan, Track and Achieve Your Goals',
      etsySuffix: 'Instant Download PDF',
      gumroadBenefit: 'Plan Your Month in Minutes, Not Hours',
      jaType: 'プランナー',
      jaLove: '印刷して使うもよし、タブレットで使うもよし。暮らしに合わせて自由に活用できます。',
      kdpCategories: [
        'Self-Help > Time Management',
        'Business & Money > Personal Finance > Budgeting & Money Management',
        'Self-Help > Journal Writing'
      ],
      detect: /\b(planner|journal|bullet|tracker|agenda|organizer|calendar|habit|budget|meal plan|to[- ]?do|diary|notebook|log ?book)\b/i,
      etsyTags: [
        'digital planner', 'printable planner', 'budget tracker', 'habit tracker', 'planner template',
        'daily planner', 'weekly planner', 'monthly planner', 'goal planner', 'digital download',
        'instant download', 'printable pdf', 'productivity planner', 'life organizer', 'goodnotes planner',
        'minimalist planner', 'self care planner', 'teacher planner', 'adhd planner', 'planner insert'
      ],
      boothTags: [
        'プランナー', '家計簿', 'デジタルプランナー', 'テンプレート', '印刷可能', 'PDF', 'ダウンロード',
        '手帳', 'スケジュール帳', '習慣管理', '目標管理', '家計管理', '節約', 'シンプル', 'おしゃれ',
        'デジタル', 'GoodNotes', 'iPad', '手帳リフィル', 'タスク管理', 'ウィッシュリスト'
      ],
      kdpKeywords: [
        'budget planner for beginners', 'habit tracker journal', 'daily planner for adults',
        'monthly budget workbook', 'goal setting planner', 'undated planner notebook', 'productivity journal'
      ],
      price: { etsy: [4.9, 12.9], gumroad: [9, 19], kdpE: [3.99, 7.99], kdpP: [9.99, 16.99], booth: [980, 1980] }
    },
    template: {
      id: 'template',
      label: 'template',
      noun: 'template',
      goal: 'save hours of setup and look polished from day one',
      audience: 'creators, freelancers and small business owners',
      audienceFull: 'Creators, freelancers and small business owners who want to look professional without the setup time.',
      loveBullet: 'Easy to edit and customise — change colours, text and layouts to match your brand.',
      gumroadBullet: 'Duplicate, customise and reuse it for every new project.',
      kdpSubtitle: 'Templates, Workflows and Time-Saving Systems for Creators',
      etsySuffix: 'Editable Template',
      gumroadBenefit: 'Save Hours of Setup Time',
      jaType: 'テンプレート',
      jaLove: 'テンプレートなので、編集するだけで手軽に使えます。',
      kdpCategories: [
        'Business & Money > Small Business & Entrepreneurship',
        'Business & Money > Marketing & Sales',
        'Computers & Technology > Business Technology'
      ],
      detect: /\b(template|notion|canva|spreadsheet|google sheets|excel|resume|cv|invoice|dashboard|social media|banner|presentation|deck)\b/i,
      etsyTags: [
        'canva template', 'editable template', 'notion template', 'spreadsheet template', 'resume template',
        'social media kit', 'instant download', 'digital template', 'printable template', 'business template',
        'google sheets', 'excel template', 'instagram template', 'brand kit template', 'cv template',
        'invoice template', 'small business tool', 'notion dashboard', 'content planner', 'digital download'
      ],
      boothTags: [
        'テンプレート', 'Notion', 'Canva', 'スプレッドシート', '編集可能', 'ビジネス', 'SNS', 'Instagram',
        'デザイン', '素材', 'ダウンロード', 'PDF', 'Excel', 'Googleスプレッドシート', '履歴書', '請求書',
        'バナー', 'SNS素材', 'おしゃれ', 'シンプル', 'フレーム'
      ],
      kdpKeywords: [
        'small business organization', 'productivity template workbook', 'social media planner',
        'editable resume guide', 'budget spreadsheet guide', 'business template handbook', 'content planner'
      ],
      price: { etsy: [6.9, 19.9], gumroad: [15, 39], kdpE: [4.99, 9.99], kdpP: [12.99, 24.99], booth: [980, 2480] }
    },
    patterns: {
      id: 'patterns',
      label: 'craft pattern',
      noun: 'pattern',
      goal: "create something handmade you'll be proud to gift or keep",
      audience: 'beginner and intermediate makers who love a relaxing project',
      audienceFull: 'Beginner and intermediate makers who love a relaxing, rewarding project.',
      loveBullet: 'Clear step-by-step instructions with stitch counts, materials and finished-size details.',
      gumroadBullet: 'Clear instructions plus a materials list — start your project tonight.',
      kdpSubtitle: 'Easy Patterns and Step-by-Step Projects for Beginners',
      etsySuffix: 'Printable PDF Pattern',
      gumroadBenefit: 'Start Your Next Handmade Project Today',
      jaType: 'パターン',
      jaLove: '初心者でも安心して取り組める、わかりやすい手順でまとめています。',
      kdpCategories: [
        'Crafts, Hobbies & Home > Crafts & Hobbies > Needlecrafts & Textile Crafts',
        'Crafts, Hobbies & Home > Crafts & Hobbies > Sewing',
        'Arts & Photography > Fashion'
      ],
      detect: /\b(crochet|knitting|sewing|embroidery|amigurumi|quilt|cross[- ]stitch|pattern)\b/i,
      etsyTags: [
        'crochet pattern', 'knitting pattern', 'sewing pattern', 'embroidery pattern', 'amigurumi pattern',
        'pdf pattern', 'digital pattern', 'instant download', 'cross stitch chart', 'diy pattern',
        'beginner pattern', 'easy crochet pattern', 'printable pattern', 'craft pattern', 'tutorial pdf',
        'knitting chart', 'sewing tutorial', 'crochet chart', 'handmade gift', 'pattern bundle'
      ],
      boothTags: [
        '型紙', 'パターン', '編み物', 'かぎ針編み', '刺繍', 'レシピ', '作り方', 'テンプレート', 'PDF',
        'ハンドメイド', '手芸', 'ミシン', 'ぬいぐるみ', 'あみぐるみ', '作品例', '作り方ガイド',
        'ダウンロード', '初心者', '裁縫', '入門'
      ],
      kdpKeywords: [
        'crochet patterns for beginners', 'easy knitting projects', 'sewing pattern book',
        'embroidery stitch guide', 'amigurumi pattern book', 'diy craft handbook', 'handmade gift ideas'
      ],
      price: { etsy: [3.9, 8.9], gumroad: [5, 12], kdpE: [3.99, 7.99], kdpP: [9.99, 15.99], booth: [500, 1500] }
    },
    presets: {
      id: 'presets',
      label: 'creative preset pack',
      noun: 'editing pack',
      goal: 'edit faster and get a consistent, scroll-stopping look',
      audience: 'photographers, content creators and social media managers',
      audienceFull: 'Photographers, content creators and social media managers who want a consistent look.',
      loveBullet: 'One-click edits with a quick-start guide — works on desktop and mobile.',
      gumroadBullet: 'One-click presets with a step-by-step install guide for desktop and mobile.',
      kdpSubtitle: 'A Practical Guide to Faster, Better Photo Editing',
      etsySuffix: 'Instant Digital Download',
      gumroadBenefit: 'Get a Scroll-Stopping Look in One Click',
      jaType: 'プリセット',
      jaLove: 'ワンクリックで雰囲気のある仕上がりに。写真や動画の編集がぐっと楽になります。',
      kdpCategories: [
        'Arts & Photography > Photography & Video > Equipment, Techniques & Reference',
        'Computers & Technology > Digital Media > Photography',
        'Arts & Photography > Photography & Video > Digital Editing'
      ],
      detect: /\b(preset|presets|lightroom|luts?|procreate|brush|texture|mockup|photoshop|photo edit)\b/i,
      etsyTags: [
        'lightroom presets', 'photo presets', 'digital download', 'mobile presets', 'desktop presets',
        'procreate brushes', 'photoshop action', 'editing template', 'photo editing', 'photo overlay',
        'digital brushes', 'mockup template', 'texture pack', 'lightroom mobile', 'preset bundle',
        'instagram presets', 'film preset', 'photo filter', 'creator tools', 'editing pack'
      ],
      boothTags: [
        'プリセット', 'Lightroom', 'Photoshop', 'Procreate', 'ブラシ', 'テクスチャ', '素材', '編集',
        '写真加工', 'フィルター', 'モックアップ', 'デジタル', 'ダウンロード', '写真', '動画編集',
        'クリエイター', 'おしゃれ', 'インスタ', 'SNS'
      ],
      kdpKeywords: [
        'lightroom presets guide', 'photography editing workbook', 'photo editing for beginners',
        'digital photography handbook', 'instagram photography tips', 'smartphone photo editing', 'color grading guide'
      ],
      price: { etsy: [6.9, 16.9], gumroad: [12, 29], kdpE: [4.99, 9.99], kdpP: [12.99, 19.99], booth: [1000, 2480] }
    },
    audio: {
      id: 'audio',
      label: 'music / audio pack',
      noun: 'audio pack',
      goal: 'add a polished soundtrack to your content in minutes',
      audience: 'video creators, streamers and podcasters',
      audienceFull: 'Video creators, streamers and podcasters who need reliable background sound.',
      loveBullet: 'High-quality audio files, clearly named and ready to drop into any editor.',
      gumroadBullet: 'Ready-to-use files for videos, streams and podcasts — no editing required.',
      kdpSubtitle: 'A Beginner-Friendly Guide to Music and Sound',
      etsySuffix: 'Instant Digital Download',
      gumroadBenefit: 'Add a Pro Soundtrack to Your Content',
      jaType: '音源',
      jaLove: '動画や配信、イベントのBGMとして幅広く使えます。',
      kdpCategories: [
        'Arts & Photography > Music > Musical Genres',
        'Arts & Photography > Music > Music Theory',
        'Arts & Photography > Music > Songbooks'
      ],
      detect: /\b(music|beat|beats|loop|loops|sfx|sound effect|bgm|audio)\b/i,
      etsyTags: [
        'royalty free music', 'background music', 'music loop pack', 'sound effects', 'audio file',
        'digital download', 'bgm loop', 'podcast intro music', 'stream music pack', 'loop kit',
        'music producer', 'creator music pack', 'bgm pack', 'music pack', 'sfx pack',
        'sound pack', 'audio loops', 'music sample pack', 'youtube bgm', 'vlog music'
      ],
      boothTags: [
        'BGM', '音楽素材', '効果音', 'ループ', 'BGM素材', '音楽', 'サウンド', '効果音素材', '配信素材',
        '動画素材', '音楽パック', 'ダウンロード', 'フリー音楽', '作曲', 'SE', 'ジングル', 'ポッドキャスト',
        'YouTube', '配信', '音源'
      ],
      kdpKeywords: [
        'music theory for beginners', 'songwriting workbook', 'music production guide',
        'beginner piano book', 'guitar chord handbook', 'music practice journal', 'songwriting lyric notebook'
      ],
      price: { etsy: [4.9, 14.9], gumroad: [9, 19], kdpE: [3.99, 7.99], kdpP: [9.99, 16.99], booth: [500, 1800] }
    },
    art: {
      id: 'art',
      label: 'printable art / illustration',
      noun: 'printable art pack',
      goal: 'brighten up your space, crafts or feeds with artwork that feels personal',
      audience: 'home decor lovers, crafters and gift-givers',
      audienceFull: 'Home decor lovers, crafters and gift-givers looking for something original.',
      loveBullet: 'High-resolution files that print beautifully at home or at any print shop.',
      gumroadBullet: 'High-resolution files you can print, share or use in your own projects.',
      kdpSubtitle: 'A Creative Collection for Artists, Crafters and Coloring Fans',
      etsySuffix: 'Instant Digital Download',
      gumroadBenefit: 'Art That Makes Your Space Feel Like Yours',
      jaType: '素材',
      jaLove: 'お部屋やSNS、制作物に取り入れるだけで、雰囲気がぐっと華やぎます。',
      kdpCategories: [
        'Arts & Photography > Drawing > Coloring Books for Grown-Ups',
        'Crafts, Hobbies & Home > Crafts & Hobbies',
        'Arts & Photography > Other Media'
      ],
      detect: /\b(sticker|stickers|clipart|clip art|illustration|wallpaper|poster|printable art|digital art|png|svg|cricut|coloring|colouring|drawing|art print|wall art|graphic)\b/i,
      etsyTags: [
        'printable wall art', 'digital download', 'clip art', 'digital stickers', 'cute sticker png',
        'printable poster', 'instant download', 'wall art print', 'svg cut file', 'clipart bundle',
        'illustration art', 'printable art', 'png clipart', 'cricut svg file', 'digital illustration',
        'home wall decor', 'modern wall art', 'coloring page', 'sticker sheet', 'digital art'
      ],
      boothTags: [
        'イラスト', '素材', 'PNG', '透過', '背景透過', 'デジタル', 'クリップアート', 'ステッカー', '壁紙',
        'ポスター', 'プリント', '印刷可能', 'SVG', '塗り絵', 'かわいい', 'おしゃれ', '創作', 'オリジナル',
        'アート', 'デザイン', '絵本'
      ],
      kdpKeywords: [
        'coloring book for adults', 'illustrated art book', 'cute coloring pages',
        'pattern coloring book', 'grayscale coloring book', 'drawing reference book', 'art sketchbook prompts'
      ],
      price: { etsy: [3.9, 9.9], gumroad: [5, 15], kdpE: [3.99, 7.99], kdpP: [9.99, 16.99], booth: [300, 1200] }
    },
    course: {
      id: 'course',
      label: 'course / workbook',
      noun: 'course workbook',
      goal: 'learn the exact steps without weeks of trial and error',
      audience: 'self-paced learners and beginners who want a clear path',
      audienceFull: 'Self-paced learners and beginners who want a clear, structured path.',
      loveBullet: 'Structured lessons, worksheets and checkpoints so you can track your progress.',
      gumroadBullet: 'Go at your own pace with clear lessons, worksheets and progress checkpoints.',
      kdpSubtitle: 'A Complete Self-Paced Learning Workbook',
      etsySuffix: 'Digital Workbook',
      gumroadBenefit: 'Learn It Step by Step, at Your Own Pace',
      jaType: '講座教材',
      jaLove: '基礎から順番に学べるので、無理なく続けられます。',
      kdpCategories: [
        'Education & Teaching > Studying & Workbooks',
        'Self-Help > Personal Transformation',
        'Education & Teaching > Schools & Teaching'
      ],
      detect: /\b(course|lesson|class|masterclass|curriculum|workshop|training)\b/i,
      etsyTags: [
        'online course', 'course workbook', 'digital course', 'printable workbook', 'worksheet bundle',
        'mini course', 'tutorial bundle', 'learning guide', 'study guide', 'lesson plan',
        'course template', 'self paced course', 'educational pdf', 'training guide', 'study planner',
        'course bundle', 'digital workbook', 'student workbook', 'video course', 'learning bundle'
      ],
      boothTags: [
        '講座', '教材', 'ワークブック', 'レッスン', '学習', 'テンプレート', 'PDF', 'テキスト', '解説',
        'ガイド', '独学', '初心者', '入門', '基礎', 'チュートリアル', 'ワークシート', '学び', '勉強',
        'カリキュラム'
      ],
      kdpKeywords: [
        'step by step course', 'beginner crash course', 'learn at home workbook',
        'complete beginner guide', 'practical skills handbook', 'home study course', 'self taught workbook'
      ],
      price: { etsy: [9.9, 29.9], gumroad: [19, 49], kdpE: [5.99, 9.99], kdpP: [14.99, 24.99], booth: [1500, 4800] }
    },
    ebook: {
      id: 'ebook',
      label: 'guide / ebook',
      noun: 'guide',
      goal: 'learn what you need without wasting hours searching',
      audience: 'travellers, learners and curious readers who want a short, reliable shortcut',
      audienceFull: 'Travellers, learners and curious readers who want a short, reliable shortcut.',
      loveBullet: 'Clearly organised chapters and checklists you can actually use on the go.',
      gumroadBullet: 'Read it in an afternoon — concise, practical and easy to act on.',
      kdpSubtitle: 'A Clear, Step-by-Step Guide for Beginners',
      etsySuffix: 'Digital PDF Guide',
      gumroadBenefit: 'Everything You Need, in One Clear Guide',
      jaType: 'ガイド',
      jaLove: '必要な情報を1冊にぎゅっとまとめた、読みやすいガイドです。',
      kdpCategories: [
        'Self-Help > Personal Transformation',
        'Reference > Writing, Research & Publishing Guides',
        'Education & Teaching > Studying & Workbooks'
      ],
      detect: /\b(guide|ebook|e-book|book|handbook|manual|tutorial|checklist|roadmap|workbook|travel|itinerary)\b/i,
      etsyTags: [
        'digital guide', 'printable guide', 'ebook pdf', 'instant download', 'digital download',
        'travel guide', 'how to guide', 'checklist printable', 'ebook template', 'self help book',
        'guidebook pdf', 'printable ebook', 'digital ebook', 'reference guide', 'quick guide',
        'pdf guide', 'mini guide', 'resource guide', 'handbook pdf', 'complete guide'
      ],
      boothTags: [
        'ガイド', '電子書籍', 'PDF', 'ダウンロード', '旅行ガイド', 'チェックリスト', 'テンプレート', '韓国',
        'ソウル', '情報まとめ', '電子書籍PDF', '印刷可能', 'デジタル', 'ガイドブック', '観光', '地図',
        'プラン', '初心者', '完全版', '保存版', 'おでかけ', '旅行準備', 'パッキング'
      ],
      kdpKeywords: [
        'travel guide for beginners', 'step by step handbook', 'practical guide book',
        'self help workbook', 'quick reference guide', 'how to guide book', 'essential checklist book'
      ],
      price: { etsy: [4.9, 11.9], gumroad: [9, 24], kdpE: [3.99, 8.99], kdpP: [11.99, 19.99], booth: [980, 1980] }
    },
    default: {
      id: 'default',
      label: 'digital product',
      noun: 'digital product',
      goal: 'get the result you want without starting from scratch',
      audience: 'creators, side-hustlers and everyday organisers',
      audienceFull: 'Creators, side-hustlers and everyday organisers who like things tidy and ready to use.',
      loveBullet: 'Ready-to-use files with clear instructions — no design or tech skills required.',
      gumroadBullet: 'Ready to use right away — clear instructions and files included.',
      kdpSubtitle: 'A Practical, Step-by-Step Handbook for Everyday Results',
      etsySuffix: 'Instant Digital Download',
      gumroadBenefit: 'The Faster, Easier Way to Get It Done',
      jaType: '商品',
      jaLove: '購入後すぐに使える、実用的なセットです。',
      kdpCategories: [
        'Self-Help > Personal Transformation',
        'Education & Teaching > Studying & Workbooks',
        'Reference > Writing, Research & Publishing Guides'
      ],
      detect: /$^/,
      etsyTags: [
        'digital download', 'instant download', 'printable pdf', 'digital product', 'printable template',
        'editable template', 'pdf file', 'digital file', 'printable guide', 'template bundle',
        'minimalist design', 'instant pdf', 'template pdf', 'digital bundle', 'downloadable pdf',
        'ready to print', 'printable design', 'digital guide', 'pdf template', 'printable gift'
      ],
      boothTags: [
        'デジタル', 'テンプレート', 'PDF', 'ダウンロード', '印刷可能', '素材', 'データ', 'まとめ', 'ガイド',
        '編集可能', 'シンプル', 'おしゃれ', '便利', 'デジタル商品', '配布物', '資料', 'セット'
      ],
      kdpKeywords: [
        'practical handbook for beginners', 'step by step guide', 'essential reference book',
        'complete guide book', 'handbook for adults', 'useful workbook', 'quick start guide'
      ],
      price: { etsy: [4.9, 12.9], gumroad: [9, 24], kdpE: [3.99, 8.99], kdpP: [10.99, 17.99], booth: [800, 2000] }
    }
  };

  const CATEGORY_ORDER = [
    CATEGORIES.template,
    CATEGORIES.planner,
    CATEGORIES.patterns,
    CATEGORIES.presets,
    CATEGORIES.audio,
    CATEGORIES.art,
    CATEGORIES.course,
    CATEGORIES.ebook
  ];

  const ETSY_FALLBACK_TAGS = [
    'digital download', 'instant download', 'printable pdf', 'digital product', 'printable template',
    'pdf file', 'digital file', 'ready to print', 'printable design', 'digital bundle', 'downloadable pdf',
    'instant pdf', 'template pdf', 'printable gift', 'digital paper'
  ];

  /* ------------------------------------------------------------------------
     Japanese conversion helpers (for the BOOTH template engine)
     ------------------------------------------------------------------------ */

  const HAS_JA = /[\u3040-\u30ff\u3400-\u9fff]/;

  function hasJapanese(s) {
    return HAS_JA.test(String(s || ''));
  }

  const JA_PHRASES = [
    [/instant digital download/gi, '即時ダウンロード'],
    [/instant download/gi, '即時ダウンロード'],
    [/digital download/gi, 'デジタルダウンロード'],
    [/printable pdf/gi, '印刷可能PDF'],
    [/google sheets/gi, 'Googleスプレッドシート'],
    [/budget planner/gi, '家計プランナー'],
    [/travel guide/gi, '旅行ガイド'],
    [/meal plan/gi, '献立表'],
    [/to[- ]do list/gi, 'ToDoリスト'],
    [/social media/gi, 'SNS'],
    [/wall art/gi, 'ウォールアート'],
    [/printable art/gi, 'プリントアート'],
    [/clip ?art/gi, 'クリップアート'],
    [/coloring page/gi, '塗り絵'],
    [/sticker sheet/gi, 'ステッカーシート'],
    [/life os/gi, 'ライフOS'],
    [/life planner/gi, 'ライフプランナー'],
    [/self care/gi, 'セルフケア'],
    [/to[- ]?do/gi, 'ToDo']
  ];

  const JA_WORDS = {
    planner: 'プランナー', planners: 'プランナー', printable: '印刷可能', print: '印刷', digital: 'デジタル',
    download: 'ダウンロード', downloads: 'ダウンロード', instant: '即時', guide: 'ガイド', guides: 'ガイド',
    ebook: '電子書籍', book: 'ブック', books: 'ブック', handbook: 'ハンドブック', manual: 'マニュアル',
    tutorial: 'チュートリアル', checklist: 'チェックリスト', checklists: 'チェックリスト',
    workbook: 'ワークブック', worksheet: 'ワークシート', worksheets: 'ワークシート',
    template: 'テンプレート', templates: 'テンプレート', sticker: 'ステッカー', stickers: 'ステッカー',
    clipart: 'クリップアート', illustration: 'イラスト', illustrations: 'イラスト', art: 'アート',
    poster: 'ポスター', posters: 'ポスター', wallpaper: '壁紙', coloring: '塗り絵', colouring: '塗り絵',
    pattern: 'パターン', patterns: 'パターン', crochet: 'かぎ針編み', knitting: '編み物', sewing: '裁縫',
    embroidery: '刺繍', amigurumi: 'あみぐるみ', preset: 'プリセット', presets: 'プリセット',
    lightroom: 'Lightroom', photoshop: 'Photoshop', procreate: 'Procreate', brush: 'ブラシ',
    brushes: 'ブラシ', texture: 'テクスチャ', mockup: 'モックアップ', course: '講座', courses: '講座',
    lesson: 'レッスン', lessons: 'レッスン', class: 'クラス', workshop: 'ワークショップ', music: '音楽',
    beat: 'ビート', beats: 'ビート', loop: 'ループ', loops: 'ループ', sound: 'サウンド',
    sounds: 'サウンド', sfx: '効果音', audio: 'オーディオ', budget: '家計', tracker: 'トラッカー',
    trackers: 'トラッカー', habit: '習慣', habits: '習慣', meal: '食事', monthly: '月間', week: '週間',
    weekly: '週間', daily: 'デイリー', undated: '日付なし', editable: '編集可能', fillable: '記入可能',
    resume: '履歴書', invoice: '請求書', spreadsheet: 'スプレッドシート', dashboard: 'ダッシュボード',
    banner: 'バナー', social: 'SNS', korean: '韓国', korea: '韓国', seoul: 'ソウル', japan: '日本',
    japanese: '日本語', travel: '旅行', trip: '旅行', shopping: 'ショッピング', food: 'グルメ',
    cafe: 'カフェ', cafes: 'カフェ', map: 'マップ', maps: 'マップ', spot: 'スポット', spots: 'スポット',
    city: '都市', weekend: '週末', itinerary: '旅程', phrase: 'フレーズ', phrases: 'フレーズ',
    beginner: '初心者', beginners: '初心者', complete: '完全版', ultimate: '完全版', simple: 'シンプル',
    minimalist: 'ミニマル', aesthetic: 'おしゃれ', cute: 'かわいい', modern: 'モダン',
    luxury: 'ラグジュアリー', bundle: 'バンドル', set: 'セット', pack: 'パック',
    collection: 'コレクション', kit: 'キット', sheet: 'シート', sheets: 'シート', page: 'ページ',
    pages: 'ページ', pdf: 'PDF', png: 'PNG', svg: 'SVG', zip: 'ZIP', excel: 'Excel', notion: 'Notion',
    canva: 'Canva', google: 'Google', note: 'ノート', notes: 'ノート', life: 'ライフ', os: 'OS',
    system: 'システム', personal: 'パーソナル', finance: '家計', money: 'お金', goal: '目標',
    goals: '目標', savings: '貯金', expense: '支出', income: '収入', debt: '借金', payoff: '返済',
    log: '記録', calendar: 'カレンダー', organizer: 'オーガナイザー', schedule: 'スケジュール',
    project: 'プロジェクト', manager: '管理', business: 'ビジネス', brand: 'ブランド',
    content: 'コンテンツ', creator: 'クリエイター', video: '動画', walkthrough: '解説', template_kit: 'キット',
    spreads: '見開き', spread: '見開き', letters: 'レター', letter: 'レター', sizes: 'サイズ', size: 'サイズ',
    pages_dup: 'ページ', local: 'ローカル', streets: 'ストリート', street: 'ストリート', subway: '地下鉄',
    phrases_dup: 'フレーズ', prompts: 'プロンプト', prompt: 'プロンプト', printable_dup: '印刷可能'
  };
  // Remove helper-only keys that are not real words (kept for clarity above).
  delete JA_WORDS.template_kit;
  delete JA_WORDS.pages_dup;
  delete JA_WORDS.phrases_dup;
  delete JA_WORDS.printable_dup;

  const JA_ALLOWED_LATIN = new Set([
    'pdf', 'png', 'svg', 'zip', 'jpg', 'jpeg', 'webp', 'psd', 'excel', 'notion', 'canva', 'google',
    'lightroom', 'photoshop', 'procreate', 'os', 'k-pop', 'todo', 'sns', 'ai', 'instagram', 'youtube', 'ipad'
  ]);

  const JA_KEYS = Object.keys(JA_WORDS).sort((a, b) => b.length - a.length);

  function jaReplace(input, partial) {
    let s = String(input || '');
    if (!s) return '';
    if (hasJapanese(s)) return clean(s);
    JA_PHRASES.forEach((pair) => {
      s = s.replace(pair[0], pair[1]);
    });
    JA_KEYS.forEach((key) => {
      const re = new RegExp('(^|[^A-Za-z])' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=$|[^A-Za-z])', 'gi');
      s = s.replace(re, (m, p1) => p1 + JA_WORDS[key]);
    });
    s = clean(s);
    if (partial) return s;
    const leftover = s.match(/[A-Za-z]{2,}/g) || [];
    const unknown = leftover.filter((w) => !JA_ALLOWED_LATIN.has(w.toLowerCase()));
    if (unknown.length) return null;
    return s;
  }

  function jaPartial(s) {
    const out = jaReplace(s, true);
    return out || clean(s);
  }

  function jaFull(s) {
    const out = jaReplace(s, false);
    return out || null;
  }

  // Tidy spacing in mixed Japanese text: remove spaces between Japanese tokens
  // and between digits and Japanese (e.g. "ソウル 旅行 ガイド" -> "ソウル旅行ガイド", "60 ページ" -> "60ページ").
  function tidyJa(s) {
    let out = clean(s);
    const jp = '\\u3000-\\u30ff\\u3400-\\u9fff';
    const reJpJp = new RegExp('([' + jp + '])\\s+(?=[' + jp + '])', 'g');
    const reNumJp = new RegExp('(\\d)\\s+(?=[' + jp + '])', 'g');
    for (let i = 0; i < 5; i++) {
      const next = out.replace(reJpJp, '$1').replace(reNumJp, '$1');
      if (next === out) break;
      out = next;
    }
    return out.trim();
  }

  /* ------------------------------------------------------------------------
     Input parsing
     ------------------------------------------------------------------------ */

  const STOP_WORDS = new Set([
    'the', 'a', 'an', 'and', 'or', 'for', 'with', 'of', 'in', 'on', 'to', 'your', 'my', 'our', 'best',
    'new', 'edition', 'kit', 'plus', 'from', 'by', 'at', 'this', 'that', 'it', 'is', 'are', 'be', 'as',
    'all', 'into', 'per', 'via'
  ]);

  function parseFeatures(raw) {
    let text = String(raw || '').trim();
    if (!text) return [];
    let parts = text.split(/[\n\r;|•·]|,(?!\d)/);
    parts = parts.map((p) => p.replace(/^\s*(?:[-*–—]|\d+[.)])\s*/, '').trim()).filter((p) => p.length >= 2);
    if (parts.length === 1) {
      const sentences = text.split(/\.\s+/).map((p) => p.trim()).filter((p) => p.length >= 4);
      if (sentences.length > 1) parts = sentences;
    }
    parts = parts.map((p) => p.replace(/[.;]+$/, '').trim()).filter((p) => p.length >= 2);
    return dedupeStrings(parts).slice(0, 6);
  }

  function parseKeywords(raw) {
    let text = String(raw || '').trim();
    if (!text) return [];
    return dedupeStrings(text.split(/[\n\r;,|•·]+/).map((k) => k.replace(/^\s*(?:[-*–—]|\d+[.)])\s*/, '').trim()).filter((k) => k.length >= 2)).slice(0, 20);
  }

  function readForm() {
    const market = state.market;
    const productName = clean($('#productName').value);
    const featuresRaw = $('#features').value;
    const keywordsRaw = $('#keywords').value;
    const tone = $('#tone').value || 'warm';
    let price = parseFloat($('#price').value);
    if (!isFinite(price) || price <= 0) price = null;
    return {
      market,
      productName,
      featuresRaw,
      features: parseFeatures(featuresRaw),
      keywordsRaw,
      keywords: parseKeywords(keywordsRaw),
      tone,
      price
    };
  }

  /* ------------------------------------------------------------------------
     Tags / validators
     ------------------------------------------------------------------------ */

  function sanitizeTag(raw, maxLen) {
    maxLen = maxLen || 20;
    if (!raw) return '';
    let t = String(raw)
      .toLowerCase()
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[^\p{L}\p{N}' -]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    t = t.replace(/^['-]+/, '').replace(/['-]+$/, '').trim();
    if (!t) return '';
    if (t.length > maxLen) {
      let cut = t.slice(0, maxLen);
      const sp = cut.lastIndexOf(' ');
      if (sp >= Math.floor(maxLen * 0.55)) cut = cut.slice(0, sp);
      t = cut.replace(/[' -]+$/, '').trim();
    }
    return t;
  }

  function isValidEtsyTag(t) {
    if (!t) return false;
    if (t.length > 20) return false;
    if (!/^[\p{L}\p{N}]/u.test(t)) return false;
    if (!/[\p{L}\p{N}]$/u.test(t)) return false;
    return /^[\p{L}\p{N}' -]+$/u.test(t);
  }

  const KDP_BANNED_RE = /\b(free|bestselling|best seller|best-seller|newly released|sale|on sale|discount|cheap|kindle unlimited|kindle|ebook|e-book|kdp|unlimited|prime)\b/i;

  /* ------------------------------------------------------------------------
     Category detection & format detection
     ------------------------------------------------------------------------ */

  function detectCategory(input) {
    // Check the product name first (strongest signal), then the full input.
    const nameHay = input.productName.toLowerCase();
    for (let i = 0; i < CATEGORY_ORDER.length; i++) {
      if (CATEGORY_ORDER[i].detect.test(nameHay)) return CATEGORY_ORDER[i];
    }
    const hay = (input.productName + ' ' + input.featuresRaw + ' ' + input.keywordsRaw).toLowerCase();
    for (let i = 0; i < CATEGORY_ORDER.length; i++) {
      if (CATEGORY_ORDER[i].detect.test(hay)) return CATEGORY_ORDER[i];
    }
    return CATEGORIES.default;
  }

  function detectFormat(input) {
    const hay = (input.productName + ' ' + input.featuresRaw + ' ' + input.keywordsRaw).toLowerCase();
    const found = [];
    const map = [
      ['pdf', 'PDF'],
      ['png', 'PNG'],
      ['svg', 'SVG'],
      ['zip', 'ZIP'],
      ['jpeg', 'JPEG'],
      ['jpg', 'JPEG'],
      ['xlsx', 'Excel'],
      ['google sheets', 'Googleスプレッドシート'],
      ['excel', 'Excel'],
      ['notion', 'Notion'],
      ['canva', 'Canva'],
      ['procreate', 'Procreate'],
      ['lightroom', 'Lightroom'],
      ['psd', 'PSD']
    ];
    map.forEach((pair) => {
      if (hay.indexOf(pair[0]) !== -1 && found.indexOf(pair[1]) === -1) found.push(pair[1]);
    });
    return found.slice(0, 3).join('・');
  }

  /* ------------------------------------------------------------------------
     Price guidance
     ------------------------------------------------------------------------ */

  function calcBoost(input) {
    const hay = (input.productName + ' ' + input.featuresRaw).toLowerCase();
    const bundle = /\b(bundle|set|pack|collection|mega|complete|ultimate|all[- ]in[- ]one|kit)\b/.test(hay) ||
      /\b(100|200|300|500|1000)\+/.test(hay) ||
      input.features.length >= 5;
    let boost = bundle ? 1.18 : 1;
    if (input.tone === 'luxury') boost *= 1.12;
    return boost;
  }

  function roundEtsy(v) {
    const n = Math.floor(v) + 0.9;
    return Math.max(1.9, Number(n.toFixed(2)));
  }
  function roundGumroad(v) {
    return Math.max(3, Math.round(v));
  }
  function roundKdp(v) {
    const n = Math.floor(v) + 0.99;
    return Math.max(2.99, Number(n.toFixed(2)));
  }
  function roundYen(v) {
    const n = Math.round(v / 100) * 100 - 20;
    return Math.max(300, n);
  }

  function userPriceSentence(price, min, max, currency) {
    if (price == null) return '';
    const isYen = currency === 'JPY';
    const fmt = (v) => (isYen ? '¥' + Math.round(v).toLocaleString('en-US') : '$' + Number(v).toFixed(2));
    if (price < min) {
      return ' Your price of ' + fmt(price) + ' is below this range — a smart way to collect first reviews quickly, then raise it.';
    }
    if (price > max) {
      return ' Your price of ' + fmt(price) + ' is above this range — make sure your photos and description clearly justify the premium.';
    }
    return ' Your price of ' + fmt(price) + ' sits comfortably inside this range.';
  }

  function priceGuide(market, cat, input) {
    const b = calcBoost(input);
    const p = cat.price;
    if (market === 'booth') {
      const min = roundYen(p.booth[0] * b);
      const max = roundYen(p.booth[1] * b);
      return {
        min: min,
        max: max,
        currency: 'JPY',
        text: '¥' + min.toLocaleString('en-US') + ' – ¥' + max.toLocaleString('en-US') + ' JPY',
        note:
          'Typical BOOTH range for a ' + cat.label + '. BOOTH fee: 5.6% + ¥45 per sale. Launch near ¥' +
          min.toLocaleString('en-US') + ' and raise toward ¥' + max.toLocaleString('en-US') + ' once reviews come in.' +
          userPriceSentence(input.price, min, max, 'JPY')
      };
    }
    if (market === 'etsy') {
      const min = roundEtsy(p.etsy[0] * b);
      const max = roundEtsy(p.etsy[1] * b);
      return {
        min: min,
        max: max,
        currency: 'USD',
        text: '$' + min.toFixed(2) + ' – $' + max.toFixed(2) + ' USD',
        note:
          'Typical Etsy range for a ' + cat.label + '. Start near $' + min.toFixed(2) +
          ' to earn your first reviews, then raise toward $' + max.toFixed(2) + '.' +
          userPriceSentence(input.price, min, max, 'USD')
      };
    }
    if (market === 'gumroad') {
      const min = roundGumroad(p.gumroad[0] * b);
      const max = roundGumroad(p.gumroad[1] * b);
      const floor = Math.max(3, Math.round(min * 0.5));
      return {
        min: min,
        max: max,
        currency: 'USD',
        text: '$' + min + ' – $' + max + ' one-time (USD)',
        note:
          'Typical Gumroad price for a ' + cat.label + '. Try a pay-what-you-want floor of $' + floor +
          ', or bundle two or three products at $' + Math.round(max * 1.6) + '.' +
          userPriceSentence(input.price, min, max, 'USD')
      };
    }
    // kdp
    const eMin = roundKdp(p.kdpE[0] * b);
    const eMax = roundKdp(p.kdpE[1] * b);
    const pMin = roundKdp(p.kdpP[0] * b);
    const pMax = roundKdp(p.kdpP[1] * b);
    return {
      min: eMin,
      max: eMax,
      paperbackMin: pMin,
      paperbackMax: pMax,
      currency: 'USD',
      text: 'eBook: $' + eMin.toFixed(2) + ' – $' + eMax.toFixed(2) + ' USD\nPaperback: $' + pMin.toFixed(2) + ' – $' + pMax.toFixed(2) + ' USD',
      note:
        'KDP pays 70% royalty on ebooks priced $2.99–$9.99 (60% on paperbacks, minus print cost). Launch near $' +
        eMin.toFixed(2) + ' to earn reviews, then test $' + eMax.toFixed(2) + '.' +
        userPriceSentence(input.price, eMin, eMax, 'USD')
    };
  }

  /* ------------------------------------------------------------------------
     Smart Template generator — Etsy
     ------------------------------------------------------------------------ */

  const TONE_OPENERS_EN = {
    warm: (c) => 'Say hello to ' + c.name + ' — a ' + c.noun + ' designed to help you ' + c.goal + '. Made for ' + c.audience + ", it's the easy win you'll reach for again and again.",
    professional: (c) => c.name + ' is a ready-to-use ' + c.noun + ' built for ' + c.audience + '. It helps you ' + c.goal + ' through a clear, practical structure you can put to work right away.',
    playful: (c) => 'Ready to ' + c.goal + '? ' + c.name + ' makes it ridiculously easy — and honestly kind of fun. No complicated setup, no fluff, just a ' + c.noun + ' that does the heavy lifting for you.',
    minimal: (c) => c.name + '. A clean, no-fuss ' + c.noun + ' for ' + c.audience + ' who want to ' + c.goal + '. Download it, use it, and enjoy the extra breathing room.',
    luxury: (c) => 'Elevate the everyday with ' + c.name + ' — a refined ' + c.noun + ' for ' + c.audience + ' who care about the details. Thoughtfully designed to help you ' + c.goal + ', it brings a calm, considered elegance to every use.'
  };

  const TONE_BULLETS_EN = {
    warm: 'Made with care and clear instructions, so you can start right away.',
    professional: 'Clean, well-organised layout that saves you setup time.',
    playful: 'Cheerful, gorgeous design that makes the task less of a chore.',
    minimal: 'Zero clutter — just what you need, beautifully spaced.',
    luxury: 'Editorial-quality typography and thoughtful finishing touches.'
  };

  function cleanTitlePart(s) {
    return clean(s).replace(/\s*[|｜]\s*/g, ' - ');
  }

  function genEtsyTitle(input, cat) {
    const sanitizePart = (s) =>
      clean(String(s || '').replace(/&/g, 'and').replace(/[%:|+]/g, ' ')).replace(/[.,;\-–—]+$/, '');
    const parts = [];
    const used = new Set();
    function push(raw, force) {
      const s = sanitizePart(raw);
      if (!s) return false;
      const k = s.toLowerCase();
      if (used.has(k)) return false;
      const cand = parts.concat(s).join(' | ');
      if (force || cand.length <= 140) {
        parts.push(s);
        used.add(k);
        return true;
      }
      return false;
    }
    push(shorten(cleanTitlePart(input.productName), 120), true);
    input.features.slice(0, 2).forEach((f) => push(capFirst(shorten(f, 34))));
    push(cat.etsySuffix);
    for (let i = 0; i < input.keywords.length + cat.etsyTags.length; i++) {
      if (parts.join(' | ').length >= 112) break;
      const kw = i < input.keywords.length ? input.keywords[i] : cat.etsyTags[i - input.keywords.length];
      const t = capFirst(sanitizeTag(kw, 22));
      if (!t || t.length < 3) continue;
      const hayLow = parts.join(' | ').toLowerCase();
      if (hayLow.indexOf(t.toLowerCase()) !== -1) continue;
      // Skip keywords whose words are all already present in the title.
      const titleWords = hayLow.match(/[a-z0-9]+/g) || [];
      const kwWords = t.toLowerCase().match(/[a-z0-9]+/g) || [];
      if (kwWords.length && kwWords.every((w) => titleWords.indexOf(w) !== -1)) continue;
      push(t);
    }
    let title = parts.join(' | ');
    if (title.length > 140) title = truncateAtWord(title, 140);
    return title;
  }

  function buildEtsyTags(input, cat) {
    const out = [];
    const seen = new Set();
    function add(raw) {
      if (out.length >= 13) return;
      const t = sanitizeTag(raw, 20);
      if (!t || t.length < 3) return;
      const k = t.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      out.push(t);
    }
    input.keywords.forEach(add);
    cat.etsyTags.forEach(add);
    ETSY_FALLBACK_TAGS.forEach(add);
    let n = 1;
    while (out.length < 13) {
      add('digital item ' + n);
      n++;
      if (n > 30) break;
    }
    return out.slice(0, 13);
  }

  function genEtsy(input, cat) {
    const name = cleanTitlePart(input.productName);
    const tone = TONE_OPENERS_EN[input.tone] ? input.tone : 'warm';
    const title = genEtsyTitle(input, cat);
    const tags = buildEtsyTags(input, cat);
    const featureLines = (input.features.length
      ? input.features
      : ['Ready-to-use files, clearly organised and easy to follow']
    ).map((f) => '• ' + capFirst(f)).join('\n');
    const kw1 = input.keywords[0] ? sanitizeTag(input.keywords[0], 30) : cat.etsyTags[0];
    const opener = TONE_OPENERS_EN[tone]({
      name: name,
      noun: cat.noun,
      goal: cat.goal,
      audience: cat.audience
    });
    const description = opener + '\n\n' +
      "WHAT'S INSIDE\n" + featureLines + '\n\n' +
      "WHY YOU'LL LOVE IT\n" +
      '• Instant digital download — your files are ready right after checkout.\n' +
      '• ' + TONE_BULLETS_EN[tone] + '\n' +
      '• ' + cat.loveBullet + '\n\n' +
      'PERFECT FOR\n' + cat.audienceFull + ' Searching for a ' + kw1 + '? You are in the right place.\n\n' +
      'HOW IT WORKS\n' +
      '1. Complete your purchase.\n' +
      '2. Download your files from your Etsy account.\n' +
      '3. Open, print or import your files and start using ' + name + ' right away.\n\n' +
      'GOOD TO KNOW\n' +
      '• This is a digital product — no physical item will be shipped.\n' +
      '• Colors may vary slightly between screens and printers.\n' +
      "• Have a question? Send us a message — we're happy to help.";

    return {
      title: title,
      tags: tags,
      description: description,
      price: priceGuide('etsy', cat, input),
      categoryId: cat.id
    };
  }

  /* ------------------------------------------------------------------------
     Smart Template generator — BOOTH (Japanese)
     ------------------------------------------------------------------------ */

  const JA_TONE_OPENERS = {
    warm: '忙しい毎日にゆとりを。やさしく続けられるデザインで、日々の管理がもっと楽しくなります。',
    professional: 'シンプルで使いやすい構成。必要な情報をひと目で確認でき、日々の習慣づくりを無理なくサポートします。',
    playful: 'ちょっとした工夫で毎日がもっと楽しく。気軽に使えて、続けたくなるデザインに仕上げました。',
    minimal: '余計なものを削ぎ落とした、すっきりとしたデザイン。必要な機能だけを、使いやすくまとめました。',
    luxury: '上質なデザインと心地よい使い勝手。特別な時間にふさわしい、洗練された仕上がりです。'
  };

  const JA_TONE_BULLETS = {
    warm: '温かみのあるデザインで、毎日使いたくなります。',
    professional: '情報が見やすく整理された、実用的なレイアウトです。',
    playful: '遊び心のあるデザインで、使うたびに気分が上がります。',
    minimal: 'シンプルで飽きのこないデザインです。',
    luxury: '細部までこだわった上質な仕上がりです。'
  };

  function buildBoothTags(input, cat) {
    const out = [];
    const seen = new Set();
    function add(raw) {
      if (out.length >= 20) return;
      let t = clean(raw);
      if (!t) return;
      if (hasJapanese(t)) t = t.replace(/\s+/g, '');
      if (t.length > 24) t = t.slice(0, 24).trim();
      const k = t.toLowerCase();
      if (seen.has(k) || t.length < 2) return;
      seen.add(k);
      out.push(t);
    }
    input.keywords.forEach((k) => add(hasJapanese(k) ? k : jaPartial(k)));
    cat.boothTags.forEach(add);
    ['デジタル', 'ダウンロード', 'テンプレート', 'PDF', '印刷可能', '素材'].forEach(add);
    return out.slice(0, 20);
  }

  function genBooth(input, cat) {
    const name = cleanTitlePart(input.productName);
    const jaName = tidyJa(hasJapanese(name) ? name : (jaPartial(name) || name));
    const jaFeats = input.features.map((f) => tidyJa(hasJapanese(f) ? clean(f) : (jaFull(f) || clean(f))));
    const fmt = detectFormat(input);
    const tone = JA_TONE_OPENERS[input.tone] ? input.tone : 'warm';

    // Title: aim <= 100 chars (hard BOOTH limit 191)
    const parts = [];
    const used = new Set();
    function addPart(raw, limit) {
      const s = clean(raw);
      if (!s) return;
      const k = s.toLowerCase();
      if (used.has(k)) return;
      const cand = parts.concat(s).join('｜');
      if (cand.length <= limit && cand.length <= 191) {
        parts.push(s);
        used.add(k);
      } else if (!parts.length && cand.length <= 191) {
        parts.push(s);
        used.add(k);
      }
    }
    addPart('【即時ダウンロード】' + jaName, 100);
    jaFeats.slice(0, 2).forEach((f) => addPart(shorten(f, 26), 100));
    addPart(fmt ? fmt + '対応' : 'デジタルデータ', 100);
    for (let i = 0; i < input.keywords.length && parts.join('｜').length < 86; i++) {
      const kw = input.keywords[i];
      const j = (hasJapanese(kw) ? kw : jaPartial(kw)).replace(/\s+/g, '');
      addPart(j, 100);
    }
    let title = parts.join('｜');
    if (title.length > 191) title = title.slice(0, 191);

    const tags = buildBoothTags(input, cat);

    const featureLines = jaFeats.length
      ? jaFeats.map((f) => '・' + f).join('\n')
      : '・デジタルデータ一式';
    const description = '「' + jaName + '」のデジタル' + (cat.jaType || '商品') + 'です。\n' +
      JA_TONE_OPENERS[tone] + '\n\n' +
      '▼ 収録内容\n' + featureLines + '\n\n' +
      '▼ おすすめポイント\n' +
      '・ご購入後すぐにダウンロードできるデジタル形式です。\n' +
      '・' + cat.jaLove + '\n' +
      '・' + JA_TONE_BULLETS[tone] + '\n\n' +
      '▼ 商品仕様\n' +
      '・形式：' + (fmt || 'デジタルファイル') + '\n' +
      '・納品方法：ダウンロード版\n' +
      '・利用範囲：個人利用（商用利用の可否は商品ページの記載をご確認ください）\n\n' +
      '▼ ご注意\n' +
      '・こちらはデジタル商品です。実物の配送はありません。\n' +
      '・モニター環境により、実際の色味と多少異なる場合があります。\n' +
      '・無断での再配布・転売はご遠慮ください。';

    return {
      title: title,
      tags: tags,
      description: description,
      price: priceGuide('booth', cat, input),
      categoryId: cat.id
    };
  }

  /* ------------------------------------------------------------------------
     Smart Template generator — Gumroad
     ------------------------------------------------------------------------ */

  function genGumroad(input, cat) {
    const name = cleanTitlePart(input.productName);
    const tone = TONE_OPENERS_EN[input.tone] ? input.tone : 'warm';

    // Headline (recommended <= 80 chars)
    const shortName = shorten(name, 44);
    let headline = shortName + ': ' + cat.gumroadBenefit;
    if (headline.length > 80) {
      const maxBenefit = 80 - shortName.length - 2;
      if (maxBenefit >= 18) {
        headline = shortName + ': ' + shorten(cat.gumroadBenefit, maxBenefit);
      } else {
        headline = shorten(cat.gumroadBenefit, 80);
      }
    }

    // Benefit bullets
    const bulletLines = [];
    input.features.slice(0, 6).forEach((f) => bulletLines.push('• ' + capFirst(f)));
    bulletLines.push('• Instant digital delivery — start using it minutes after checkout');
    bulletLines.push('• ' + cat.gumroadBullet);
    if (bulletLines.length < 5) bulletLines.push('• Works on desktop, tablet and mobile — use it wherever you work');
    const bullets = bulletLines.join('\n');

    const opener = TONE_OPENERS_EN[tone]({
      name: name,
      noun: cat.noun,
      goal: cat.goal,
      audience: cat.audience
    });
    const featureLines = (input.features.length
      ? input.features
      : ['Ready-to-use files, clearly organised and easy to follow']
    ).map((f) => '• ' + capFirst(f)).join('\n');

    const description = opener + '\n\n' +
      "WHAT'S INSIDE\n" + featureLines + '\n\n' +
      "WHO IT'S FOR\n" + cat.audienceFull + '\n\n' +
      'HOW IT WORKS\n' +
      '1. Purchase and download instantly.\n' +
      '2. Open the files on your computer, tablet or phone.\n' +
      '3. Follow the simple steps and start using ' + name + ' right away.\n\n' +
      'WHAT YOU GET\n' +
      '• Your files, ready to download right after checkout\n' +
      '• Clear, step-by-step instructions\n' +
      '• Friendly support if you get stuck\n\n' +
      "Questions before you buy? Send a message — we're happy to help.";

    return {
      headline: headline,
      bullets: bullets,
      description: description,
      price: priceGuide('gumroad', cat, input),
      categoryId: cat.id
    };
  }

  /* ------------------------------------------------------------------------
     Smart Template generator — Amazon KDP
     ------------------------------------------------------------------------ */

  function kdpCategoriesFor(input, cat) {
    const hay = (input.productName + ' ' + input.featuresRaw + ' ' + input.keywordsRaw).toLowerCase();
    if (/\b(travel|trip|seoul|korea|korean|japan|japanese|tokyo|itinerary|vacation|city guide)\b/.test(hay)) {
      return ['Travel > Asia > Japan', 'Travel > Asia > South Korea', 'Travel > Reference'];
    }
    if (/\b(finance|money|budget|budgeting|debt|saving|savings|invest|investing|expense|income)\b/.test(hay)) {
      return [
        'Business & Money > Personal Finance > Budgeting & Money Management',
        'Business & Money > Personal Finance > Wealth Management',
        'Self-Help > Personal Transformation'
      ];
    }
    if (/\b(fitness|health|diet|weight loss|workout|wellness|yoga|sleep)\b/.test(hay)) {
      return [
        'Health, Fitness & Dieting > Fitness & Exercise',
        'Health, Fitness & Dieting > Diets & Weight Loss',
        'Self-Help > Personal Transformation'
      ];
    }
    if (/\b(crochet|knit|knitting|sew|sewing|embroidery|craft)\b/.test(hay)) {
      return [
        'Crafts, Hobbies & Home > Crafts & Hobbies > Needlecrafts & Textile Crafts',
        'Crafts, Hobbies & Home > Crafts & Hobbies > Sewing',
        'Crafts, Hobbies & Home > Crafts & Hobbies'
      ];
    }
    return cat.kdpCategories;
  }

  function buildKdpKeywords(input, cat) {
    const out = [];
    const seen = new Set();
    function add(raw) {
      if (out.length >= 7) return;
      let t = clean(String(raw || '').replace(/[<>]/g, ' '));
      if (!t) return;
      if (t.length > 50) t = shorten(t, 50);
      const k = t.toLowerCase();
      if (!k || seen.has(k) || KDP_BANNED_RE.test(k)) return;
      seen.add(k);
      out.push(t);
    }
    input.keywords.forEach(add);
    cat.kdpKeywords.forEach(add);
    input.features.slice(0, 2).forEach((f) => add(shorten(f, 46)));
    const words = input.productName
      .replace(/[^A-Za-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP_WORDS.has(w.toLowerCase()));
    if (words.length >= 2) add((words[0] + ' ' + words[1]).toLowerCase());
    ['practical handbook for beginners', 'step by step guide book', 'essential reference book', 'complete guide book',
      'handbook for adults', 'useful workbook', 'quick start guide', 'beginner friendly guide'].forEach(add);
    return out.slice(0, 7);
  }

  function genKdp(input, cat) {
    const name = cleanTitlePart(input.productName);
    const title = capFirst(shorten(name, 70));
    const featSnippet = input.features.length ? capFirst(shorten(input.features[0], 42)) : '';
    let subtitle = cat.kdpSubtitle + (featSnippet ? ': ' + featSnippet : '');
    const maxSub = Math.max(40, 196 - title.length);
    if (subtitle.length > maxSub) subtitle = shorten(subtitle, maxSub);

    const keywords = buildKdpKeywords(input, cat);
    const categories = kdpCategoriesFor(input, cat);
    const featureLines = (input.features.length
      ? input.features
      : ['Ready-to-use steps, worksheets and checklists']
    ).map((f) => '• ' + capFirst(f)).join('\n');

    let description = title + '\n' + subtitle + '\n\n' +
      'A practical, easy-to-follow book built to help you ' + cat.goal +
      '. No complicated jargon and no overwhelming setup — just clear guidance you can put to work right away.\n\n' +
      "INSIDE THIS BOOK, YOU'LL DISCOVER\n" + featureLines + '\n\n' +
      'WHO THIS BOOK IS FOR\n' + cat.audienceFull + '\n\n' +
      "WHAT YOU'LL TAKE AWAY\n" +
      '• A clear, repeatable system you can start using today\n' +
      '• Practical tools and checklists you can come back to again and again\n' +
      '• The confidence to move forward without second-guessing every step\n\n' +
      'Start today and take the next step with ' + title + '.';
    if (description.length > 4000) description = description.slice(0, 3990).trimEnd() + '…';

    return {
      title: title,
      subtitle: subtitle,
      keywords: keywords,
      description: description,
      categories: categories,
      price: priceGuide('kdp', cat, input),
      categoryId: cat.id
    };
  }

  /* ------------------------------------------------------------------------
     Generate (local)
     ------------------------------------------------------------------------ */

  function generateLocal(input) {
    const cat = detectCategory(input);
    if (input.market === 'etsy') return genEtsy(input, cat);
    if (input.market === 'booth') return genBooth(input, cat);
    if (input.market === 'gumroad') return genGumroad(input, cat);
    return genKdp(input, cat);
  }

  /* ------------------------------------------------------------------------
     AI result sanitation (keeps AI output inside the same hard limits)
     ------------------------------------------------------------------------ */

  function asStr(v) {
    return typeof v === 'string' ? v.trim() : '';
  }
  function asStrArr(v) {
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  }

  function mergeAI(market, raw, fallback) {
    if (!raw || typeof raw !== 'object') return fallback;
    if (market === 'etsy') {
      const title = truncateAtWord(clean(asStr(raw.title)).slice(0, 140), 140) || fallback.title;
      const aiTags = dedupeStrings(asStrArr(raw.tags).map((t) => sanitizeTag(t, 20))).slice(0, 13);
      const tags = aiTags.slice();
      fallback.tags.forEach((t) => {
        if (tags.length < 13 && tags.indexOf(t) === -1) tags.push(t);
      });
      const description = asStr(raw.description) || fallback.description;
      return Object.assign({}, fallback, { title: title, tags: tags.slice(0, 13), description: description });
    }
    if (market === 'booth') {
      const title = clean(asStr(raw.title)).slice(0, 191) || fallback.title;
      let tags = dedupeStrings(asStrArr(raw.tags).map((t) => clean(t).slice(0, 24))).slice(0, 20);
      fallback.tags.forEach((t) => {
        if (tags.length < 20 && tags.indexOf(t) === -1) tags.push(t);
      });
      return Object.assign({}, fallback, {
        title: title,
        tags: tags.slice(0, 20),
        description: asStr(raw.description) || fallback.description
      });
    }
    if (market === 'gumroad') {
      const headline = truncateAtWord(clean(asStr(raw.headline)), 80) || fallback.headline;
      let bullets = '';
      if (Array.isArray(raw.bullets)) {
        bullets = raw.bullets.filter((b) => typeof b === 'string' && b.trim()).map((b) => '• ' + b.replace(/^[•\-\u2713\s]+/, '').trim()).join('\n');
      } else if (typeof raw.bullets === 'string') {
        bullets = raw.bullets.trim();
      }
      return Object.assign({}, fallback, {
        headline: headline,
        bullets: bullets || fallback.bullets,
        description: asStr(raw.description) || fallback.description
      });
    }
    // kdp
    const title = clean(asStr(raw.title)).slice(0, 100) || fallback.title;
    let subtitle = clean(asStr(raw.subtitle));
    if (!subtitle || title.length + subtitle.length > 196) subtitle = fallback.subtitle;
    let keywords = dedupeStrings(asStrArr(raw.keywords).map((k) => sanitizeKeyword(k))).filter(Boolean).slice(0, 7);
    fallback.keywords.forEach((k) => {
      if (keywords.length < 7 && keywords.indexOf(k) === -1) keywords.push(k);
    });
    let categories = dedupeStrings(asStrArr(raw.categories)).slice(0, 3);
    fallback.categories.forEach((c) => {
      if (categories.length < 3 && categories.indexOf(c) === -1) categories.push(c);
    });
    let description = asStr(raw.description);
    if (!description) description = fallback.description;
    if (description.length > 4000) description = description.slice(0, 4000);
    return Object.assign({}, fallback, {
      title: title,
      subtitle: subtitle,
      keywords: keywords.slice(0, 7),
      description: description,
      categories: categories.slice(0, 3)
    });
  }

  function sanitizeKeyword(k) {
    let t = clean(String(k || '').replace(/[<>]/g, ' '));
    if (t.length > 50) t = shorten(t, 50);
    if (KDP_BANNED_RE.test(t.toLowerCase())) return '';
    return t;
  }

  /* ------------------------------------------------------------------------
     Output rendering
     ------------------------------------------------------------------------ */

  function copyBtnHTML(target, label) {
    return '<button class="copy-btn" type="button" data-copy="' + target + '">' + ICON_COPY + '<span>' + (label || 'Copy') + '</span></button>';
  }

  function tagChipHTML(t, i, maxLen) {
    const len = (t || '').length;
    return '<div class="tag-chip' + (len > 17 ? ' is-near' : '') + '" data-tag-index="' + i + '">' +
      '<input class="tag-input" type="text" maxlength="' + (maxLen || 20) + '" value="' + esc(t) + '" aria-label="Tag ' + (i + 1) + '" spellcheck="false" autocomplete="off">' +
      '<span class="tag-len" aria-hidden="true">' + len + '</span>' +
      '<button class="tag-copy" type="button" data-copy-tag="' + i + '" aria-label="Copy tag ' + (i + 1) + '">' + ICON_COPY + '</button>' +
      '</div>';
  }

  function sourceBadge(source) {
    return '<span class="badge badge-source' + (source === 'ai' ? ' is-ai' : '') + '">' +
      (source === 'ai' ? 'AI generated' : 'Smart template') + '</span>';
  }

  function priceBlockHTML(price, label) {
    return '<div class="field-block">' +
      '<div class="field-head">' +
      '<span class="field-label">' + esc(label) + '</span>' +
      copyBtnHTML('#priceRangeText', 'Copy') +
      '</div>' +
      '<div class="price-card"><div>' +
      '<div class="price-range" id="priceRangeText">' + esc(price.text) + '</div>' +
      '<p class="price-note">' + esc(price.note) + '</p>' +
      '</div></div></div>';
  }

  function renderEtsy(r, source) {
    els.result.innerHTML =
      '<div class="result-head">' +
        '<div class="result-badges"><span class="badge badge-ink">Etsy</span>' + sourceBadge(source) + '</div>' +
        '<button class="btn btn-outline btn-sm" type="button" id="copyListingBtn">' + ICON_COPY + ' Copy full listing</button>' +
      '</div>' +

      '<div class="field-block">' +
        '<div class="field-head">' +
          '<label class="field-label" for="out-title">Listing title</label>' +
          '<div class="field-meta"><span class="counter" id="cnt-title">0/140</span>' + copyBtnHTML('#out-title') + '</div>' +
        '</div>' +
        '<textarea id="out-title" class="out-input out-title" rows="2" maxlength="140" spellcheck="false">' + esc(r.title) + '</textarea>' +
        '<p class="field-hint">Etsy limit: 140 characters. Front-load what the item is — Etsy recommends under 15 words and no repeated keywords.</p>' +
        '<div class="issues" id="issues-title"></div>' +
      '</div>' +

      '<div class="field-block">' +
        '<div class="field-head">' +
          '<span class="field-label" id="tagsLabel">SEO tags <span class="count-badge" id="tagCountBadge">13/13</span></span>' +
          '<button class="copy-btn" type="button" data-copy-tags="1">' + ICON_COPY + '<span>Copy all tags</span></button>' +
        '</div>' +
        '<div class="tag-grid" id="tagGrid" role="group" aria-labelledby="tagsLabel">' + r.tags.map((t, i) => tagChipHTML(t, i, 20)).join('') + '</div>' +
        '<p class="field-hint">Etsy allows 13 tags, each up to 20 characters — letters, numbers and spaces only (apostrophes and hyphens inside a word are OK).</p>' +
        '<div class="issues" id="issues-tags"></div>' +
      '</div>' +

      '<div class="field-block">' +
        '<div class="field-head">' +
          '<label class="field-label" for="out-desc">SEO description</label>' +
          '<div class="field-meta"><span class="counter" id="cnt-desc">0 chars</span>' + copyBtnHTML('#out-desc') + '</div>' +
        '</div>' +
        '<textarea id="out-desc" class="out-input out-desc" rows="15" spellcheck="true">' + esc(r.description) + '</textarea>' +
        '<div class="snippet"><span>Google snippet preview — first 160 characters</span><p id="descSnippet"></p></div>' +
        '<p class="field-hint">The opening paragraph is what search engines show first. Keep your main keywords in the first 160 characters.</p>' +
        '<div class="issues" id="issues-desc"></div>' +
      '</div>' +

      priceBlockHTML(r.price, 'Suggested price range (USD)') +

      '<div class="check-block"><h4>Etsy rule checklist</h4><div class="check-grid" id="checklist"></div></div>' +
      '<p class="result-foot">Generated copy is a starting point — review it and confirm current Etsy rules before publishing. ListCraft AI is independent and not affiliated with Etsy.</p>';
  }

  function renderBooth(r, source) {
    els.result.innerHTML =
      '<div class="result-head">' +
        '<div class="result-badges"><span class="badge badge-ink">BOOTH</span>' + sourceBadge(source) + '</div>' +
        '<button class="btn btn-outline btn-sm" type="button" id="copyListingBtn">' + ICON_COPY + ' Copy full listing</button>' +
      '</div>' +

      '<div class="field-block">' +
        '<div class="field-head">' +
          '<label class="field-label" for="out-title">Japanese title (商品名)</label>' +
          '<div class="field-meta"><span class="counter" id="cnt-title">0/191</span>' + copyBtnHTML('#out-title') + '</div>' +
        '</div>' +
        '<textarea id="out-title" class="out-input out-title" rows="2" maxlength="191" spellcheck="false">' + esc(r.title) + '</textarea>' +
        '<p class="field-hint">BOOTH shows only the first ~30 characters in search. Keep titles within 100 characters (hard input limit is 191).</p>' +
        '<div class="issues" id="issues-title"></div>' +
      '</div>' +

      '<div class="field-block">' +
        '<div class="field-head">' +
          '<span class="field-label" id="tagsLabel">Tags (タグ) <span class="count-badge" id="tagCountBadge">0</span></span>' +
          '<button class="copy-btn" type="button" data-copy-tags="1">' + ICON_COPY + '<span>Copy all tags</span></button>' +
        '</div>' +
        '<div class="tag-grid" id="tagGrid" role="group" aria-labelledby="tagsLabel">' + r.tags.map((t, i) => tagChipHTML(t, i, 30)).join('') + '</div>' +
        '<p class="field-hint">BOOTH allows up to 100 tags (since October 2026). 15–25 focused tags perform best — we filled 20 for you.</p>' +
        '<div class="issues" id="issues-tags"></div>' +
      '</div>' +

      '<div class="field-block">' +
        '<div class="field-head">' +
          '<label class="field-label" for="out-desc">Description (商品説明)</label>' +
          '<div class="field-meta"><span class="counter" id="cnt-desc">0 chars</span>' + copyBtnHTML('#out-desc') + '</div>' +
        '</div>' +
        '<textarea id="out-desc" class="out-input out-desc out-booth-desc" rows="15" spellcheck="false">' + esc(r.description) + '</textarea>' +
        '<p class="field-hint">Japanese buyer-facing copy. Common product words are translated automatically; check any English lines that remain and adjust before publishing.</p>' +
        '<div class="issues" id="issues-desc"></div>' +
      '</div>' +

      priceBlockHTML(r.price, 'Suggested price range (JPY)') +

      '<div class="check-block"><h4>BOOTH rule checklist</h4><div class="check-grid" id="checklist"></div></div>' +
      '<p class="result-foot">Generated copy is a starting point — review it and confirm current BOOTH rules before publishing. ListCraft AI is independent and not affiliated with pixiv Inc. or BOOTH.</p>';
  }

  function renderGumroad(r, source) {
    els.result.innerHTML =
      '<div class="result-head">' +
        '<div class="result-badges"><span class="badge badge-ink">Gumroad</span>' + sourceBadge(source) + '</div>' +
        '<button class="btn btn-outline btn-sm" type="button" id="copyListingBtn">' + ICON_COPY + ' Copy full listing</button>' +
      '</div>' +

      '<div class="field-block">' +
        '<div class="field-head">' +
          '<label class="field-label" for="out-headline">Headline (product name)</label>' +
          '<div class="field-meta"><span class="counter" id="cnt-headline">0/80</span>' + copyBtnHTML('#out-headline') + '</div>' +
        '</div>' +
        '<textarea id="out-headline" class="out-input out-headline" rows="2" maxlength="120" spellcheck="true">' + esc(r.headline) + '</textarea>' +
        '<p class="field-hint">Shown on your Gumroad product card and checkout. Keep it under 80 characters so it never gets truncated.</p>' +
        '<div class="issues" id="issues-headline"></div>' +
      '</div>' +

      '<div class="field-block">' +
        '<div class="field-head">' +
          '<label class="field-label" for="out-bullets">Benefit bullets</label>' +
          '<div class="field-meta"><span class="counter" id="cnt-bullets">0 bullets</span>' + copyBtnHTML('#out-bullets') + '</div>' +
        '</div>' +
        '<textarea id="out-bullets" class="out-input out-bullets" rows="8" spellcheck="true">' + esc(r.bullets) + '</textarea>' +
        '<p class="field-hint">One benefit per line — Gumroad shows these right above your description.</p>' +
        '<div class="issues" id="issues-bullets"></div>' +
      '</div>' +

      '<div class="field-block">' +
        '<div class="field-head">' +
          '<label class="field-label" for="out-desc">Product description</label>' +
          '<div class="field-meta"><span class="counter" id="cnt-desc">0 chars</span>' + copyBtnHTML('#out-desc') + '</div>' +
        '</div>' +
        '<textarea id="out-desc" class="out-input out-desc" rows="15" spellcheck="true">' + esc(r.description) + '</textarea>' +
        '<p class="field-hint">Long-form sales copy: what it is, what is inside, who it is for and how it works.</p>' +
        '<div class="issues" id="issues-desc"></div>' +
      '</div>' +

      priceBlockHTML(r.price, 'Suggested pricing (USD)') +

      '<div class="check-block"><h4>Gumroad rule checklist</h4><div class="check-grid" id="checklist"></div></div>' +
      '<p class="result-foot">Generated copy is a starting point — review it before publishing. ListCraft AI is independent and not affiliated with Gumroad, Inc.</p>';
  }

  function kwRowHTML(k, i) {
    const len = (k || '').length;
    return '<div class="kw-row">' +
      '<span class="kw-num" aria-hidden="true">' + (i + 1) + '</span>' +
      '<div class="kw-field"><input class="kw-input" type="text" maxlength="50" value="' + esc(k) + '" aria-label="Backend keyword ' + (i + 1) + '" spellcheck="false" autocomplete="off"><span class="kw-len">' + len + '/50</span></div>' +
      '<button class="tag-copy" type="button" data-copy-kw="' + i + '" aria-label="Copy keyword ' + (i + 1) + '">' + ICON_COPY + '</button>' +
      '</div>';
  }

  function renderKdp(r, source) {
    els.result.innerHTML =
      '<div class="result-head">' +
        '<div class="result-badges"><span class="badge badge-ink">Amazon KDP</span>' + sourceBadge(source) + '</div>' +
        '<button class="btn btn-outline btn-sm" type="button" id="copyListingBtn">' + ICON_COPY + ' Copy full listing</button>' +
      '</div>' +

      '<div class="field-block">' +
        '<div class="field-head">' +
          '<label class="field-label" for="out-title">Book title <span class="counter" id="cnt-title">Title + subtitle: 0/200</span></label>' +
          copyBtnHTML('#out-title') +
        '</div>' +
        '<textarea id="out-title" class="out-input out-title" rows="1" maxlength="200" spellcheck="false">' + esc(r.title) + '</textarea>' +
        '<div class="issues" id="issues-title"></div>' +
        '<p class="field-hint">KDP counts title + subtitle together against 200 characters. KDP&#39;s own advice: titles over 60 characters get skimmed — no repeated keywords, no “bestselling” or “free”.</p>' +
        '<div class="field-head" style="margin-top:6px">' +
          '<label class="field-label" for="out-subtitle">Subtitle <span class="counter" id="cnt-subtitle">0 chars</span></label>' +
          copyBtnHTML('#out-subtitle') +
        '</div>' +
        '<textarea id="out-subtitle" class="out-input" rows="2" maxlength="200" spellcheck="false">' + esc(r.subtitle) + '</textarea>' +
        '<div class="issues" id="issues-subtitle"></div>' +
      '</div>' +

      '<div class="field-block">' +
        '<div class="field-head">' +
          '<span class="field-label" id="kwLabel">7 backend keywords <span class="count-badge" id="kwCountBadge">7/7</span></span>' +
          '<button class="copy-btn" type="button" data-copy-keywords="1">' + ICON_COPY + '<span>Copy all keywords</span></button>' +
        '</div>' +
        '<div class="kw-list" id="kwList" role="group" aria-labelledby="kwLabel">' + r.keywords.map(kwRowHTML).join('') + '</div>' +
        '<p class="field-hint">KDP gives you 7 keyword boxes, 50 characters each. Use phrases of 2–3 words and don&#39;t repeat words already in your title or subtitle.</p>' +
        '<div class="issues" id="issues-keywords"></div>' +
      '</div>' +

      '<div class="field-block">' +
        '<div class="field-head">' +
          '<label class="field-label" for="out-desc">Description</label>' +
          '<div class="field-meta"><span class="counter" id="cnt-desc">0/4,000</span>' + copyBtnHTML('#out-desc') + '</div>' +
        '</div>' +
        '<textarea id="out-desc" class="out-input out-desc" rows="15" maxlength="4000" spellcheck="true">' + esc(r.description) + '</textarea>' +
        '<p class="field-hint">4,000-character limit including any HTML tags. No URLs, prices or review requests in KDP descriptions.</p>' +
        '<div class="issues" id="issues-desc"></div>' +
      '</div>' +

      '<div class="field-block">' +
        '<div class="field-head">' +
          '<span class="field-label">Category suggestions</span>' +
          '<button class="copy-btn" type="button" data-copy-categories="1">' + ICON_COPY + '<span>Copy categories</span></button>' +
        '</div>' +
        '<ul class="cat-list" id="catList">' +
          r.categories.map((c) => '<li class="cat-item">' + ICON_TAG + '<span>' + esc(c) + '</span></li>').join('') +
        '</ul>' +
        '<p class="field-hint">KDP lets you pick up to 3 categories — compare these with the live category picker before publishing.</p>' +
      '</div>' +

      priceBlockHTML(r.price, 'Suggested pricing (USD)') +

      '<div class="check-block"><h4>Amazon KDP rule checklist</h4><div class="check-grid" id="checklist"></div></div>' +
      '<p class="result-foot">Generated copy is a starting point — review it and confirm current KDP rules before publishing. ListCraft AI is independent and not affiliated with Amazon.com, Inc.</p>';
  }

  function renderResult(result, source) {
    state.result = result;
    state.source = source;
    if (state.market === 'etsy') renderEtsy(result, source);
    else if (state.market === 'booth') renderBooth(result, source);
    else if (state.market === 'gumroad') renderGumroad(result, source);
    else renderKdp(result, source);
    els.empty.hidden = true;
    els.loading.hidden = true;
    els.result.hidden = false;
    revalidate();
  }

  /* ------------------------------------------------------------------------
     Live validation & rule checklists
     ------------------------------------------------------------------------ */

  function setCounter(sel, text, stateClass) {
    const el = $(sel);
    if (!el) return;
    el.textContent = text;
    el.classList.remove('is-ok', 'is-warn', 'is-err');
    if (stateClass) el.classList.add('is-' + stateClass);
  }

  function setIssues(el, items) {
    if (!el) return;
    el.innerHTML = (items || []).map((it) => {
      const type = it[0];
      const icon = type === 'ok' ? ICON_CHECK : type === 'warn' ? ICON_WARN : ICON_X;
      return '<span class="issue ' + type + '">' + icon + esc(it[1]) + '</span>';
    }).join('');
  }

  function renderChecks(checks) {
    const el = $('#checklist');
    if (!el) return;
    el.innerHTML = checks.map((c) =>
      '<span class="check-item ' + (c.ok ? 'ok' : (c.critical ? 'err' : 'warn')) + '">' +
      (c.ok ? ICON_CHECK : ICON_WARN) + esc(c.label) + '</span>'
    ).join('');
  }

  function getTagValues() {
    return $$('#tagGrid .tag-input').map((i) => i.value.trim());
  }

  function getKwValues() {
    return $$('#kwList .kw-input').map((i) => i.value.trim());
  }

  function etsyTitleIssues(title) {
    const issues = [];
    const len = title.length;
    if (!len) issues.push(['err', 'Title is empty']);
    if (len > 140) issues.push(['err', 'Title is ' + len + ' characters — Etsy allows 140 max']);
    ['&', '%', ':', '+'].forEach((ch) => {
      if (title.split(ch).length - 1 > 1) issues.push(['err', 'Etsy allows "' + ch + '" only once in a title']);
    });
    const allowedCaps = ['PDF', 'PNG', 'SVG', 'JPEG', 'JPG', 'ZIP', 'XLSX', 'DOCX', 'KDP', 'DIY'];
    const caps = (title.match(/\b[A-Z]{4,}\b/g) || []).filter((w) => allowedCaps.indexOf(w) === -1);
    if (caps.length) issues.push(['warn', 'All-caps words: ' + dedupeStrings(caps).slice(0, 3).join(', ') + ' — Etsy favours normal casing']);
    const words = (title.toLowerCase().match(/[a-z0-9]{3,}/g) || []);
    const counts = {};
    words.forEach((w) => { counts[w] = (counts[w] || 0) + 1; });
    const rep = Object.keys(counts).filter((w) => counts[w] >= 3);
    if (rep.length) issues.push(['warn', 'Repeated word' + (rep.length > 1 ? 's' : '') + ': ' + rep.slice(0, 3).join(', ') + ' — avoid keyword repetition']);
    if (!issues.length && len) issues.push(['ok', 'Within Etsy limits']);
    return issues;
  }

  function revalidateEtsy() {
    const title = val('#out-title');
    const desc = val('#out-desc');
    const tLen = title.length;

    setCounter('#cnt-title', tLen + '/140', tLen === 0 ? '' : tLen > 140 ? 'err' : tLen > 124 ? 'warn' : 'ok');
    setIssues($('#issues-title'), etsyTitleIssues(title));

    const inputs = $$('#tagGrid .tag-input');
    const tags = inputs.map((i) => i.value.trim());
    let invalidCount = 0;
    let filled = 0;
    const counts = {};
    tags.filter(Boolean).forEach((t) => {
      const k = t.toLowerCase();
      counts[k] = (counts[k] || 0) + 1;
    });
    inputs.forEach((inp) => {
      const chip = inp.closest('.tag-chip');
      const t = inp.value.trim();
      if (!chip) return;
      chip.classList.remove('is-invalid', 'is-near');
      if (t) filled++;
      let invalid = false;
      if (t && (t.length > 20 || !isValidEtsyTag(t))) invalid = true;
      if (t && counts[t.toLowerCase()] > 1) invalid = true;
      if (invalid) {
        chip.classList.add('is-invalid');
        invalidCount++;
      }
      if (t.length > 17) chip.classList.add('is-near');
      const lenEl = chip.querySelector('.tag-len');
      if (lenEl) lenEl.textContent = String(t.length);
    });
    const dups = Object.keys(counts).filter((k) => counts[k] > 1);
    const badge = $('#tagCountBadge');
    if (badge) badge.textContent = filled + '/13';

    const tagIssues = [];
    if (filled < 13) tagIssues.push(['warn', (13 - filled) + ' tag slot' + (13 - filled > 1 ? 's' : '') + ' empty — Etsy allows 13']);
    if (invalidCount) tagIssues.push(['err', invalidCount + ' tag' + (invalidCount > 1 ? 's' : '') + ' need fixing (20-char limit, letters/numbers/spaces only)']);
    if (dups.length) tagIssues.push(['err', 'Duplicate tag: "' + dups[0] + '"']);
    if (!tagIssues.length && filled) tagIssues.push(['ok', 'All 13 tags valid & unique']);
    setIssues($('#issues-tags'), tagIssues);

    setCounter('#cnt-desc', desc.length.toLocaleString('en-US') + ' chars', desc.length === 0 ? '' : desc.length < 300 ? 'warn' : 'ok');
    const sn = $('#descSnippet');
    if (sn) sn.textContent = desc.replace(/\s+/g, ' ').slice(0, 160) + (desc.length > 160 ? '…' : '');
    const descIssues = [];
    if (desc.length && desc.length < 300) descIssues.push(['warn', 'Short description — aim for 500+ characters so buyers (and search engines) have something to read']);
    if (desc.length >= 300) descIssues.push(['ok', 'Good description length']);
    setIssues($('#issues-desc'), descIssues);

    const specialsOk = ['&', '%', ':', '+'].every((ch) => title.split(ch).length - 1 <= 1);
    const allowedCaps = ['PDF', 'PNG', 'SVG', 'JPEG', 'JPG', 'ZIP', 'XLSX', 'DOCX', 'KDP', 'DIY'];
    const caps = (title.match(/\b[A-Z]{4,}\b/g) || []).filter((w) => allowedCaps.indexOf(w) === -1);
    renderChecks([
      { ok: tLen > 0 && tLen <= 140, label: 'Title ' + tLen + '/140 chars', critical: true },
      { ok: filled === 13, label: filled + '/13 tag slots filled', critical: true },
      { ok: invalidCount === 0, label: 'All tags follow the 20-char & character rules', critical: true },
      { ok: dups.length === 0, label: 'No duplicate tags', critical: true },
      { ok: specialsOk, label: 'Special characters (& % : +) used once max', critical: true },
      { ok: caps.length === 0, label: 'No all-caps words in title', critical: false },
      { ok: desc.length >= 300, label: 'Description ' + desc.length.toLocaleString('en-US') + ' chars', critical: false }
    ]);
  }

  function revalidateBooth() {
    const title = val('#out-title');
    const desc = val('#out-desc');
    const tLen = title.length;

    setCounter('#cnt-title', tLen + '/191', tLen === 0 ? '' : tLen > 191 ? 'err' : tLen > 100 ? 'warn' : 'ok');
    const titleIssues = [];
    if (!tLen) titleIssues.push(['err', 'Title is empty']);
    if (tLen > 191) titleIssues.push(['err', 'Over the 191-character BOOTH input limit']);
    if (tLen > 100 && tLen <= 191) titleIssues.push(['warn', 'Over 100 characters — search results only show the first ~30, and shorter titles read better']);
    if (tLen > 0 && !hasJapanese(title)) titleIssues.push(['warn', 'No Japanese characters detected — BOOTH buyers search in Japanese']);
    if (!titleIssues.length && tLen) titleIssues.push(['ok', 'Within BOOTH limits']);
    setIssues($('#issues-title'), titleIssues);

    const inputs = $$('#tagGrid .tag-input');
    const tags = inputs.map((i) => i.value.trim());
    const counts = {};
    tags.filter(Boolean).forEach((t) => {
      const k = t.toLowerCase();
      counts[k] = (counts[k] || 0) + 1;
    });
    let filled = 0;
    inputs.forEach((inp) => {
      const chip = inp.closest('.tag-chip');
      const t = inp.value.trim();
      if (!chip) return;
      chip.classList.remove('is-invalid', 'is-near');
      if (t) filled++;
      if (t && counts[t.toLowerCase()] > 1) chip.classList.add('is-invalid');
      if (t.length > 22) chip.classList.add('is-near');
      const lenEl = chip.querySelector('.tag-len');
      if (lenEl) lenEl.textContent = String(t.length);
    });
    const dups = Object.keys(counts).filter((k) => counts[k] > 1);
    const badge = $('#tagCountBadge');
    if (badge) badge.textContent = String(filled);
    const tagIssues = [];
    if (filled < 15) tagIssues.push(['warn', filled + ' tags — 15–25 focused tags are recommended']);
    if (filled > 100) tagIssues.push(['err', 'BOOTH allows up to 100 tags']);
    if (dups.length) tagIssues.push(['err', 'Duplicate tag: "' + dups[0] + '"']);
    if (!tagIssues.length && filled) tagIssues.push(['ok', filled + ' tags — clean and focused']);
    setIssues($('#issues-tags'), tagIssues);

    setCounter('#cnt-desc', desc.length.toLocaleString('en-US') + ' chars', desc.length === 0 ? '' : desc.length < 200 ? 'warn' : 'ok');
    const descIssues = [];
    if (desc.length && desc.length < 200) descIssues.push(['warn', 'Short description — add more detail about what is included']);
    if (desc.length && !hasJapanese(desc)) descIssues.push(['warn', 'Description contains no Japanese text']);
    if (desc.length >= 200 && hasJapanese(desc)) descIssues.push(['ok', 'Good description length']);
    setIssues($('#issues-desc'), descIssues);

    renderChecks([
      { ok: tLen > 0 && tLen <= 191, label: '商品名 ' + tLen + '/191 chars', critical: true },
      { ok: tLen > 0 && tLen <= 100, label: 'Title within 100 chars (recommended)', critical: false },
      { ok: filled >= 15 && filled <= 100, label: filled + ' tags (15–100)', critical: false },
      { ok: dups.length === 0, label: 'No duplicate tags', critical: true },
      { ok: desc.length >= 200, label: 'Description ' + desc.length.toLocaleString('en-US') + ' chars', critical: false },
      { ok: hasJapanese(desc), label: 'Japanese description present', critical: false }
    ]);
  }

  function revalidateGumroad() {
    const headline = val('#out-headline');
    const bullets = val('#out-bullets');
    const desc = val('#out-desc');

    const hLen = headline.length;
    setCounter('#cnt-headline', hLen + '/80 rec', hLen === 0 ? '' : hLen > 80 ? 'warn' : 'ok');
    const hIssues = [];
    if (!hLen) hIssues.push(['err', 'Headline is empty']);
    if (hLen > 80) hIssues.push(['warn', 'Over the recommended 80 characters — Gumroad cards may truncate it']);
    if (hLen > 0 && hLen <= 80) hIssues.push(['ok', 'Fits a Gumroad product card']);
    setIssues($('#issues-headline'), hIssues);

    const lines = bullets.split('\n').map((l) => l.trim()).filter(Boolean);
    setCounter('#cnt-bullets', lines.length + ' bullet' + (lines.length === 1 ? '' : 's'), lines.length === 0 ? '' : lines.length < 3 ? 'warn' : 'ok');
    const bIssues = [];
    if (lines.length < 3) bIssues.push(['warn', 'Add at least 3 benefit bullets']);
    if (lines.length >= 3) bIssues.push(['ok', lines.length + ' benefit bullets']);
    setIssues($('#issues-bullets'), bIssues);

    setCounter('#cnt-desc', desc.length.toLocaleString('en-US') + ' chars', desc.length === 0 ? '' : desc.length < 300 ? 'warn' : 'ok');
    const dIssues = [];
    if (desc.length && desc.length < 300) dIssues.push(['warn', 'Add more detail — high-converting Gumroad descriptions are usually 500+ characters']);
    if (desc.length >= 300) dIssues.push(['ok', 'Good description length']);
    setIssues($('#issues-desc'), dIssues);

    renderChecks([
      { ok: hLen > 0 && hLen <= 80, label: 'Headline ' + hLen + '/80 chars', critical: false },
      { ok: lines.length >= 3, label: lines.length + ' benefit bullets (3+)', critical: false },
      { ok: desc.length >= 300, label: 'Description ' + desc.length.toLocaleString('en-US') + ' chars', critical: false },
      { ok: desc.length > 0, label: 'Description filled', critical: true },
      { ok: bullets.indexOf('•') !== -1 || bullets.indexOf('-') !== -1, label: 'Bullets formatted', critical: false }
    ]);
  }

  function revalidateKdp() {
    const title = val('#out-title');
    const subtitle = val('#out-subtitle');
    const desc = val('#out-desc');
    const combined = title.length + subtitle.length;

    setCounter('#cnt-title', 'Title + subtitle: ' + combined + '/200', combined === 0 ? '' : combined > 200 ? 'err' : combined > 185 ? 'warn' : 'ok');
    setCounter('#cnt-subtitle', subtitle.length + ' chars', subtitle.length === 0 ? '' : subtitle.length > 120 ? 'warn' : 'ok');

    const tIssues = [];
    if (!title.length) tIssues.push(['err', 'Title is empty']);
    if (combined > 200) tIssues.push(['err', 'Title + subtitle is ' + combined + ' characters — KDP allows fewer than 200 combined']);
    if (title.length > 60) tIssues.push(['warn', 'Titles over 60 characters get skimmed (KDP advice)']);
    if (/\b(free|bestselling|best seller|new)\b/i.test(title)) tIssues.push(['warn', 'KDP prohibits promotional words like "free" or "bestselling" in titles']);
    if (!tIssues.length && title.length) tIssues.push(['ok', 'Title + subtitle within KDP limits']);
    setIssues($('#issues-title'), tIssues);

    const sIssues = [];
    if (subtitle.length > 130) sIssues.push(['warn', 'Long subtitle — keep room under the 200-character combined limit']);
    setIssues($('#issues-subtitle'), sIssues);

    const kwInputs = $$('#kwList .kw-input');
    const kws = kwInputs.map((i) => i.value.trim());
    const counts = {};
    kws.filter(Boolean).forEach((k) => {
      const key = k.toLowerCase();
      counts[key] = (counts[key] || 0) + 1;
    });
    let kwInvalid = 0;
    let kwFilled = 0;
    let kwBanned = 0;
    kwInputs.forEach((inp) => {
      const field = inp.closest('.kw-field');
      const v = inp.value.trim();
      if (field) field.classList.remove('is-invalid');
      if (v) kwFilled++;
      const banned = v && KDP_BANNED_RE.test(v);
      const dup = v && counts[v.toLowerCase()] > 1;
      if (v && (v.length > 50 || banned || dup)) {
        if (field) field.classList.add('is-invalid');
        kwInvalid++;
        if (banned) kwBanned++;
      }
      const lenEl = field ? field.querySelector('.kw-len') : null;
      if (lenEl) lenEl.textContent = v.length + '/50';
    });
    const kwBadge = $('#kwCountBadge');
    if (kwBadge) kwBadge.textContent = kwFilled + '/' + Math.max(7, kwInputs.length);
    const kwIssues = [];
    if (kwFilled < 7) kwIssues.push(['warn', (7 - kwFilled) + ' keyword box' + (7 - kwFilled > 1 ? 'es' : '') + ' empty — KDP gives you 7']);
    if (kwBanned) kwIssues.push(['warn', 'Remove prohibited terms (free, bestselling, kindle, unlimited, etc.) from keywords']);
    if (kwInvalid - kwBanned > 0) kwIssues.push(['err', 'Some keywords are duplicated or over 50 characters']);
    if (!kwIssues.length && kwFilled) kwIssues.push(['ok', 'All 7 keywords valid']);
    setIssues($('#issues-keywords'), kwIssues);

    setCounter('#cnt-desc', desc.length.toLocaleString('en-US') + '/4,000', desc.length === 0 ? '' : desc.length > 4000 ? 'err' : desc.length > 3600 ? 'warn' : 'ok');
    const dIssues = [];
    const hasUrl = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|kr|io|co)\b)/i.test(desc);
    const hasEmail = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/.test(desc);
    const hasPrice = /(\$\d|₩\d|¥\d|USD\s?\d)/.test(desc);
    if (desc.length > 4000) dIssues.push(['err', 'Description exceeds 4,000 characters (HTML tags count too)']);
    if (hasUrl || hasEmail) dIssues.push(['err', 'Remove links, URLs or email addresses — KDP prohibits them in descriptions']);
    if (hasPrice) dIssues.push(['warn', 'Avoid prices or promotions in the description']);
    if (!dIssues.length && desc.length) dIssues.push(['ok', 'Description within KDP rules']);
    setIssues($('#issues-desc'), dIssues);

    renderChecks([
      { ok: combined > 0 && combined <= 200, label: 'Title + subtitle ' + combined + '/200 chars', critical: true },
      { ok: title.length > 0 && title.length <= 60, label: 'Title ' + title.length + '/60 chars (best practice)', critical: false },
      { ok: kwFilled === 7, label: kwFilled + '/7 keyword boxes filled', critical: false },
      { ok: kwInvalid === 0, label: 'Keywords valid, unique & ≤ 50 chars', critical: true },
      { ok: kwBanned === 0, label: 'No prohibited keyword terms', critical: false },
      { ok: desc.length <= 4000, label: 'Description ' + desc.length.toLocaleString('en-US') + '/4,000 chars', critical: true },
      { ok: !hasUrl && !hasEmail, label: 'No links or emails in description', critical: false }
    ]);
  }

  function revalidate() {
    if (!els.result || els.result.hidden) return;
    if (state.market === 'etsy') revalidateEtsy();
    else if (state.market === 'booth') revalidateBooth();
    else if (state.market === 'gumroad') revalidateGumroad();
    else revalidateKdp();
  }

  /* ------------------------------------------------------------------------
     Copy helpers
     ------------------------------------------------------------------------ */

  async function copyText(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* fall through to legacy path */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (e) { ok = false; }
      ta.remove();
      return ok;
    } catch (e) {
      return false;
    }
  }

  function buildFullListing() {
    const m = state.market;
    const price = textOf('#priceRangeText');
    if (m === 'etsy') {
      const title = val('#out-title');
      const tags = getTagValues().filter(Boolean);
      return 'TITLE (' + title.length + '/140)\n' + title + '\n\n' +
        'TAGS (' + tags.length + '/13)\n' + tags.join(', ') + '\n\n' +
        'DESCRIPTION\n' + val('#out-desc') + '\n\n' +
        'SUGGESTED PRICE\n' + price;
    }
    if (m === 'booth') {
      const title = val('#out-title');
      const tags = getTagValues().filter(Boolean);
      return '商品名 (' + title.length + ' chars)\n' + title + '\n\n' +
        'タグ (' + tags.length + ')\n' + tags.join(', ') + '\n\n' +
        '商品説明\n' + val('#out-desc') + '\n\n' +
        '価格の目安\n' + price;
    }
    if (m === 'gumroad') {
      return 'HEADLINE (' + val('#out-headline').length + '/80)\n' + val('#out-headline') + '\n\n' +
        'BENEFIT BULLETS\n' + val('#out-bullets') + '\n\n' +
        'DESCRIPTION\n' + val('#out-desc') + '\n\n' +
        'PRICING\n' + price;
    }
    const cats = $$('#catList .cat-item span').map((s) => s.textContent.trim());
    return 'TITLE\n' + val('#out-title') + '\n\n' +
      'SUBTITLE\n' + val('#out-subtitle') + '\n\n' +
      'KEYWORDS (7)\n' + getKwValues().filter(Boolean).join('\n') + '\n\n' +
      'DESCRIPTION\n' + val('#out-desc') + '\n\n' +
      'CATEGORIES\n' + cats.join('\n') + '\n\n' +
      'PRICE GUIDE\n' + price;
  }

  async function handleCopyClick(e) {
    const copyEl = e.target.closest('[data-copy]');
    if (copyEl) {
      const node = $(copyEl.getAttribute('data-copy'));
      if (!node) return;
      const isField = node.tagName === 'TEXTAREA' || node.tagName === 'INPUT';
      const value = isField ? node.value : node.textContent;
      if (await copyText(value)) {
        flashCopied(copyEl);
        toast('Copied to clipboard');
      } else {
        toast('Could not copy — select the text and copy manually');
      }
      return;
    }

    const tagBtn = e.target.closest('[data-copy-tag]');
    if (tagBtn) {
      const chip = tagBtn.closest('.tag-chip');
      const input = chip ? chip.querySelector('.tag-input') : null;
      const v = input ? input.value.trim() : '';
      if (v && (await copyText(v))) {
        flashCopied(tagBtn);
        toast('Tag copied');
      }
      return;
    }

    const kwBtn = e.target.closest('[data-copy-kw]');
    if (kwBtn) {
      const field = kwBtn.closest('.kw-row');
      const input = field ? field.querySelector('.kw-input') : null;
      const v = input ? input.value.trim() : '';
      if (v && (await copyText(v))) {
        flashCopied(kwBtn);
        toast('Keyword copied');
      }
      return;
    }

    const tagsBtn = e.target.closest('[data-copy-tags]');
    if (tagsBtn) {
      const vals = getTagValues().filter(Boolean);
      if (vals.length && (await copyText(vals.join(', ')))) {
        flashCopied(tagsBtn);
        toast(vals.length + ' tags copied');
      }
      return;
    }

    const kwAllBtn = e.target.closest('[data-copy-keywords]');
    if (kwAllBtn) {
      const vals = getKwValues().filter(Boolean);
      if (vals.length && (await copyText(vals.join('\n')))) {
        flashCopied(kwAllBtn);
        toast(vals.length + ' keywords copied');
      }
      return;
    }

    const catsBtn = e.target.closest('[data-copy-categories]');
    if (catsBtn) {
      const vals = $$('#catList .cat-item span').map((s) => s.textContent.trim());
      if (vals.length && (await copyText(vals.join('\n')))) {
        flashCopied(catsBtn);
        toast('Categories copied');
      }
      return;
    }

    const listBtn = e.target.closest('#copyListingBtn');
    if (listBtn) {
      if (await copyText(buildFullListing())) {
        flashCopied(listBtn);
        toast('Full listing copied');
      } else {
        toast('Could not copy — select the text and copy manually');
      }
    }
  }

  /* ------------------------------------------------------------------------
     Toast
     ------------------------------------------------------------------------ */

  function toast(msg) {
    const root = $('#toastRoot');
    if (!root) return;
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    root.appendChild(t);
    setTimeout(() => {
      t.classList.add('is-out');
      setTimeout(() => t.remove(), 280);
    }, 2200);
  }

  /* ------------------------------------------------------------------------
     Tries, plan UI & modal
     ------------------------------------------------------------------------ */

  function updateTriesUI() {
    const remaining = Math.max(0, FREE_TRIES - state.tries);
    const pill = $('#triesPill');
    const plan = $('#headerPlanPill');
    if (pill) {
      if (state.pro) {
        pill.textContent = 'Pro · Unlimited';
        pill.className = 'tries-pill is-pro';
      } else {
        pill.textContent = remaining + ' of ' + FREE_TRIES + ' free tries left';
        pill.className = 'tries-pill' + (remaining === 0 ? ' is-zero' : remaining === 1 ? ' is-low' : '');
      }
    }
    if (plan) {
      plan.textContent = state.pro ? 'Pro plan' : 'Free plan';
      plan.classList.toggle('is-pro', state.pro);
    }
    const label = $('#genBtnLabel');
    if (label) {
      if (state.loading) label.textContent = 'Generating…';
      else if (state.pro) label.textContent = 'Generate listing';
      else if (remaining === 0) label.textContent = 'Upgrade to keep generating';
      else label.textContent = 'Generate listing';
    }
  }

  function openModal(reason) {
    const modal = $('#proModal');
    if (!modal) return;
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    const sub = $('#modalSub');
    if (sub) {
      if (reason === 'limit') {
        sub.textContent = "You've used all " + FREE_TRIES + ' free tries. Upgrade to Pro to keep generating unlimited listings across Etsy, BOOTH, Gumroad and Amazon KDP.';
      } else if (reason === 'pricing') {
        sub.textContent = 'Go unlimited with ListCraft Pro — one simple plan, every marketplace, cancel anytime.';
      } else {
        sub.textContent = 'Upgrade to Pro to keep generating unlimited listings across all four marketplaces.';
      }
    }
    const priceEl = $('#modalPrice');
    if (priceEl) priceEl.textContent = CFG.proPriceLabel || '$9';
    const card = modal.querySelector('.modal-card');
    if (card) setTimeout(() => card.focus(), 30);
  }

  function closeModal() {
    const modal = $('#proModal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.style.overflow = '';
    if (lastFocus && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus(); } catch (e) { /* ignore */ }
    }
  }

  function setupCheckout() {
    const url = String(CFG.polarCheckoutUrl || '').trim();
    const valid = /^https:\/\//i.test(url);
    const btn = $('#checkoutBtn');
    const note = $('#modalNote');
    if (!btn) return;
    if (valid) {
      btn.setAttribute('href', url);
      btn.setAttribute('target', '_blank');
      btn.setAttribute('rel', 'noopener');
      btn.classList.remove('is-disabled');
      btn.removeAttribute('aria-disabled');
      if (note) note.hidden = true;
    } else {
      btn.setAttribute('href', '#');
      btn.classList.add('is-disabled');
      btn.setAttribute('aria-disabled', 'true');
      if (note) {
        note.hidden = false;
        note.innerHTML = 'Polar checkout is being connected. Email <a href="mailto:' + esc(CFG.supportEmail) + '">' + esc(CFG.supportEmail) + '</a> to get Pro early.';
      }
    }
    btn.addEventListener('click', (e) => {
      if (!valid) {
        e.preventDefault();
        toast('Checkout link is not connected yet — see the note above');
      }
    });
  }

  /* ------------------------------------------------------------------------
     Market tabs & form copy
     ------------------------------------------------------------------------ */

  function rulesBarHTML(id) {
    const m = MARKETS[id];
    return '<span class="rules-label">' + esc(m.name) + ' rules</span>' +
      m.rules.map((r) => '<span class="rule-chip">' + ICON_SPARK + esc(r) + '</span>').join('');
  }

  function applyMarketCopy() {
    const m = MARKETS[state.market];
    const bar = $('#rulesBar');
    if (bar) bar.innerHTML = rulesBarHTML(state.market);
    const setPH = (sel, text) => { const el = $(sel); if (el) el.placeholder = text; };
    const setText = (sel, text) => { const el = $(sel); if (el) el.textContent = text; };
    setPH('#productName', m.placeholders.name);
    setPH('#features', m.placeholders.features);
    setPH('#keywords', m.placeholders.keywords);
    setText('#nameHint', m.placeholders.nameHint);
    setText('#featuresHint', m.placeholders.featuresHint);
    setText('#kwHint', m.placeholders.kwHint);
    setText('#priceLabel', m.priceLabel);
    setPH('#price', m.pricePlaceholder);
    setText('#priceCurrency', m.symbol);
    const name = $('#productName');
    if (name) name.setAttribute('aria-label', m.name + ' product name');
  }

  function clearOutput() {
    state.result = null;
    if (els.result) {
      els.result.hidden = true;
      els.result.innerHTML = '';
    }
    if (els.loading) els.loading.hidden = true;
    if (els.empty) els.empty.hidden = false;
  }

  function selectMarket(id, focusTab) {
    if (!MARKETS[id]) return;
    if (state.market === id) return;
    state.market = id;
    $$('.m-tab').forEach((tab) => {
      const on = tab.getAttribute('data-market') === id;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      if (on && focusTab) tab.focus();
    });
    applyMarketCopy();
    clearOutput();
    hideFormError();
  }

  /* ------------------------------------------------------------------------
     Form validation & generation
     ------------------------------------------------------------------------ */

  function showFormError(msg) {
    const el = $('#formError');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
  }

  function hideFormError() {
    const el = $('#formError');
    if (el) el.hidden = true;
  }

  function validateInput(input) {
    hideFormError();
    const nameEl = $('#productName');
    const featEl = $('#features');
    nameEl.classList.remove('is-invalid');
    featEl.classList.remove('is-invalid');
    if (!input.productName) {
      nameEl.classList.add('is-invalid');
      showFormError('Please add a product name so we know what you are selling.');
      nameEl.focus();
      return false;
    }
    if (!input.features.length) {
      featEl.classList.add('is-invalid');
      showFormError("Add at least one feature or item that's inside your product (separate with commas or new lines).");
      featEl.focus();
      return false;
    }
    return true;
  }

  function setLoading(on) {
    state.loading = on;
    if (on) {
      els.empty.hidden = true;
      els.result.hidden = true;
      els.loading.hidden = false;
      els.loadingLabel.textContent = CFG.aiEnabled
        ? 'Writing with AI and checking every limit…'
        : 'Crafting your ' + MARKETS[state.market].name + ' listing…';
    } else {
      els.loading.hidden = true;
    }
    if (els.btn) {
      els.btn.disabled = on;
      els.btn.classList.toggle('is-loading', on);
    }
    updateTriesUI();
  }

  async function generate() {
    if (state.loading) return;
    if (!state.pro && state.tries >= FREE_TRIES) {
      openModal('limit');
      return;
    }
    const input = readForm();
    if (!validateInput(input)) return;

    setLoading(true);
    let result = null;
    let source = 'template';

    if (CFG.aiEnabled && location.protocol !== 'file:') {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 30000);
        const res = await fetch(CFG.aiEndpoint || 'api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            marketplace: state.market,
            productName: input.productName,
            features: input.featuresRaw,
            keywords: input.keywordsRaw,
            tone: input.tone,
            price: input.price
          }),
          signal: ctrl.signal
        });
        clearTimeout(timer);
        if (res.ok) {
          const json = await res.json();
          if (json && json.ok && json.data) {
            const fallback = generateLocal(input);
            result = mergeAI(state.market, json.data, fallback);
            source = 'ai';
          }
        }
      } catch (err) {
        result = null; // silently fall back to the smart template engine
      }
    }

    if (!result) {
      await delay(380);
      result = generateLocal(input);
      source = 'template';
    }

    if (!state.pro) {
      state.tries = Math.min(FREE_TRIES, state.tries + 1);
      store.set(TRIES_KEY, state.tries);
    }
    renderResult(result, source);
    setLoading(false);
    toast(source === 'ai' ? 'AI listing ready — edit anything inline' : 'Listing ready — edit anything inline');
    if (!state.pro && state.tries >= FREE_TRIES) {
      setTimeout(() => openModal('limit'), 650);
    }
  }

  function fillExample() {
    const ex = MARKETS[state.market].example;
    $('#productName').value = ex.name;
    $('#features').value = ex.features;
    $('#keywords').value = ex.keywords;
    $('#tone').value = ex.tone;
    $('#price').value = ex.price;
    hideFormError();
    $('#productName').classList.remove('is-invalid');
    $('#features').classList.remove('is-invalid');
    const target = state.pro || state.tries < FREE_TRIES ? $('#generateBtn') : $('#exampleBtn');
    if (target && typeof target.focus === 'function') target.focus({ preventScroll: false });
    toast('Example loaded — press "Generate listing"');
  }

  /* ------------------------------------------------------------------------
     Event wiring & init
     ------------------------------------------------------------------------ */

  function initTabs() {
    const tabs = $$('.m-tab');
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => selectMarket(tab.getAttribute('data-market')));
      tab.addEventListener('keydown', (e) => {
        const idx = tabs.indexOf(tab);
        let next = -1;
        if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = tabs.length - 1;
        if (next >= 0) {
          e.preventDefault();
          selectMarket(tabs[next].getAttribute('data-market'), true);
        }
      });
    });
  }

  function init() {
    els = {
      empty: $('#outputEmpty'),
      loading: $('#outputLoading'),
      loadingLabel: $('#loadingLabel'),
      result: $('#outputResult'),
      btn: $('#generateBtn')
    };

    state.tries = Math.max(0, Number(store.get(TRIES_KEY, 0)) || 0);
    state.pro = !!store.get(PRO_KEY, false);

    // Returning from Polar checkout: ?checkout=success unlocks Pro on this browser
    try {
      const params = new URLSearchParams(location.search);
      if (params.get('checkout') === 'success') {
        state.pro = true;
        store.set(PRO_KEY, true);
        params.delete('checkout');
        const qs = params.toString();
        history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
        setTimeout(() => toast('Pro is active — enjoy unlimited listings!'), 500);
      }
    } catch (e) { /* ignore */ }

    initTabs();
    applyMarketCopy();
    updateTriesUI();
    setupCheckout();

    const form = $('#genForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        generate();
      });
    }
    const exampleBtn = $('#exampleBtn');
    if (exampleBtn) exampleBtn.addEventListener('click', fillExample);

    ['#productName', '#features'].forEach((sel) => {
      const el = $(sel);
      if (el) el.addEventListener('input', () => el.classList.remove('is-invalid'));
    });

    if (els.result) els.result.addEventListener('input', revalidate);

    document.addEventListener('click', (e) => {
      const opener = e.target.closest('[data-open-modal]');
      if (opener) {
        openModal(opener.getAttribute('data-open-modal') || 'pricing');
        return;
      }
      if (e.target.closest('[data-close-modal]')) {
        closeModal();
        return;
      }
      handleCopyClick(e);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });

    const year = $('#year');
    if (year) year.textContent = String(new Date().getFullYear());
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
