// TerraTakeoff settings — the only file you need to edit. SETUP.md says where each value comes from.
// Everything in this file is PUBLIC: anyone can read it in their browser. Never put a secret here —
// no Supabase "service_role" / secret key, no Stripe secret key (sk_live_…), no passwords.
window.TT_CONFIG = {
  // 1.9.0: the TerraTakeoff Cloudflare Worker's account API (terratakeoff.com/api). The second value just needs to be filled in.
  supabaseUrl: "https://terratakeoff.com/api",
  supabaseAnonKey: "cloudflare-worker",

  // ArcGIS Location Platform → API key (restricted to your website address)
  arcgisKey: "AAPTaefkOUmKvXyiC-x5YSXN8mw..mTKui015EDExYOT8byhqSoJewXancshd-ebZorAZhfZaiA9lXFr4IuThJ8pJXcHK2DAdis0E4_rvbysiLhv9MzGuybWBlbti0wI-fbKDDF7riqsL6rkUZBWMHL7Aht0eCTvckvRvLeBNDb5hTHTz1UZFPCe4L4MOiVwU5mYJ6RQY-QNQZ9kRtX1tihd2-ootpzVRMuCq74PSb8nkVmu83AO8ZQpbaMIUcf8K6L9nGCZfak_VBrfk5jSwd7YAAT1_lqVlHLba",

  // Stripe. The payment links for Starter / Pro / Team come from plans.js (written from plans/plans.json), not from here.
  // The app's "Manage billing" button opens this Customer portal link: keep it the same as stripe.<mode>.portal in plans/plans.json
  // (tools/live_guard.py checks that before every publish).
  stripePortalLink: "https://billing.stripe.com/p/login/dRm14n9ld1sNgTa2DWbV600",

  // Shown only to subscribers on the original plan (before Starter / Pro / Team), who keep its price.
  priceMonthly: "$49.99",
  priceYearly: "$499.99",
  trialDays: 7,            // must match TRIAL_DAYS in worker/worker.js
  trialProjects: 2,         // free trial limits for the whole trial — must match TRIAL_PROJECTS / TRIAL_MEAS in worker/worker.js
  trialMeasurements: 50,    //   Trial plans stay on the customer's computer.
  maxPlanMB: 100,           // the biggest plan PDF a subscriber can add
  trialMaxPlanMB: 50,       // the biggest plan PDF during the free trial
  trialStorageMB: 100,      // all free trial plans together — must match TRIAL_QUOTA in the files worker

  // Plan storage: the TerraTakeoff files worker (Supabase Storage + Cloudflare R2 + Backblaze). Empty = Supabase Storage only.
  filesApi: "https://terratakeoff-files.stephanbluitt10.workers.dev",

  // Cloudflare Turnstile bot check on sign-up and sign-in: the "site key" (public). Leave empty to turn it off.
  // Put it here and upload the site BEFORE turning on CAPTCHA protection in Supabase (SETUP.md).
  turnstileSiteKey: "",

  // "Continue with Google" on the sign-in screen. Set to true once Google is turned on in Supabase (SETUP.md).
  googleSignIn: true,

  // Who runs TerraTakeoff — shown on the website, Terms and Privacy pages
  company: "Stephan Bluitt",  // after the DBA is filed: "Stephan Bluitt d/b/a TerraTakeoff"
  companyState: "New York",
  supportEmail: "support@terratakeoff.com",
  instagram: "https://www.instagram.com/terratakeoff",            // e.g. "https://instagram.com/terratakeoff" — shows in the website footer
  tiktok: "https://www.tiktok.com/@terratakeoffapp",               // e.g. "https://tiktok.com/@terratakeoff"

  // Esri "Wayback" historical imagery. Leave it off unless Esri confirms it's allowed in a paid app.
  historicalImagery: false
};
