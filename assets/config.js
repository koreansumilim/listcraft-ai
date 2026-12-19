/* ==========================================================================
   ListCraft AI — site configuration
   Edit this file after deploying. Never put secret API keys in this file:
   API keys belong in server-side environment variables (see README.md).
   ========================================================================== */

window.LISTCRAFT_CONFIG = {
  /* Brand & support */
  brand: 'ListCraft AI',
  supportEmail: 'koreansumilim@gmail.com',

  /* Plans */
  proPriceLabel: '$9',
  freeTries: 3, // number of free generations before the Pro modal blocks

  /* Polar (Merchant of Record) checkout
     Paste the product checkout link copied from your Polar dashboard, e.g.
     'https://buy.polar.sh/polar_cl_XXXXXXXXXXXX'.
     Leave it empty and the upgrade modal will show a "checkout being connected" note. */
  polarCheckoutUrl: '',

  /* Optional: link to Polar's customer portal for "manage subscription" (shown in README) */

  /* AI generation via /api/generate (Vercel serverless function)
     1. Deploy to Vercel with Root Directory = this folder
     2. Add environment variable OPENAI_API_KEY (and optionally OPENAI_MODEL, OPENAI_BASE_URL)
     3. Flip aiEnabled to true and redeploy.
     On GitHub Pages, keep this false — the built-in Smart Template engine runs 100% in the browser. */
  aiEnabled: false,
  aiEndpoint: 'api/generate' // relative path, so it also works under a sub-path
};
