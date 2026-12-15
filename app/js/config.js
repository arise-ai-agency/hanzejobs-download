// Public settings for the app. The publishable key is SAFE to be here: it can only do what
// the database's Row Level Security rules allow (read jobs; each user reads/writes only their own rows).
// NEVER put the secret key (sb_secret_...) in any file of the app. It lives only in a local .env.
var HJ_CONFIG = {
  supabaseUrl: "https://pdoxnbcgzhxnmfmisstv.supabase.co",
  supabaseKey: "sb_publishable_C85kJVGRYQekMwzxdOxIJw_6x-4tCDe",
  contactEmail: "ariseai004@gmail.com",
  // Address of the "stuck" Edge Function (AI questions on the job page), for example
  // "https://pdoxnbcgzhxnmfmisstv.supabase.co/functions/v1/stuck". Empty = the Ask box shows "Coming soon".
  // The Gemini key is NEVER here: it lives only in Supabase secrets (GEMINI_API_KEY).
  stuckUrl: "",
  // false = test period: Pro is free, there is no payment in the app; testers get Pro with a code from the team.
  // The company has not decided its payment policy yet, so the app has no payment details at all.
  proSales: false,
  // Version of the Android app. When version.json on the download page has a higher number,
  // the app shows an "Update" banner. Raise both together when a new APK is published.
  appVersion: "1.3.0",
  // Customer test (10–20 Dec 2026): no sign-up. Profile answers and saved jobs stay on the phone only;
  // nothing personal is sent to the server (Managing Director, 15 Dec).
  localOnly: true,
  updateUrl: "https://arise-ai-agency.github.io/hanzejobs-download/"
};
