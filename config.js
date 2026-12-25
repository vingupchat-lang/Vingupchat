/* ONE config shared by the website and the Android app (same www folder).
   Both talk to the same Supabase project, so accounts and data are identical.
   Use only the public anon key here. Never put a service_role key in this file. */
window.VINGUP_CONFIG={
  SUPABASE_URL:"https://damlknivmiszwdxcqqoc.supabase.co",       // e.g. https://xxxx.supabase.co
  SUPABASE_ANON_KEY:"sb_publishable_I_0ZBuQ6AnKjOlQ0GWYA7w_of8Ru3sg",  // public anon key
  VAPID_PUBLIC_KEY:"",
  SITE_URL:"https://vingupchat-lang.github.io/Vingupchat/",
  SUPPORT_EMAIL:"",
  SHARE_URL:"",
  ICE_SERVERS:null,
  APP_VERSION:"40.6"
};
