// Rich link previews for shared posts and profiles (Cloudflare Pages Function).
// Chat apps and social sites read the <meta> tags below; people are sent straight on to the app.
// Env vars to set in Cloudflare Pages: SUPABASE_URL, SUPABASE_ANON_KEY, SITE_URL (your website address, no slash at the end).
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, USER = /^[A-Za-z0-9_.]{2,30}$/;
async function rest(env, path) {
  const r = await fetch(env.SUPABASE_URL + '/rest/v1/' + path, { headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + env.SUPABASE_ANON_KEY } });
  if (!r.ok) return null; const j = await r.json(); return j && j[0] ? j[0] : null;
}
export async function onRequest({ request, env }) {
  const url = new URL(request.url), site = (env.SITE_URL || '').replace(/\/$/, '');
  let title = 'Vingup Chat', desc = 'Share moments, chat and go live with friends.', image = site + '/icons/icon-512.png', video = '', target = site + '/';
  const post = url.searchParams.get('post'), user = url.searchParams.get('u');
  try {
    if (post && UUID.test(post)) {
      const p = await rest(env, `posts?id=eq.${post}&select=id,body,media_url,media_type,profiles!posts_user_id_fkey(full_name,username)&limit=1`);
      if (p) { const n = p.profiles?.full_name || p.profiles?.username || 'Someone'; title = n + ' on Vingup Chat'; desc = (p.body || 'See this post on Vingup Chat').slice(0, 160);
        if (p.media_type === 'image') image = p.media_url; if (p.media_type === 'video') video = p.media_url; }
      target = site + '/?post=' + post;
    } else if (user && USER.test(user)) {
      const p = await rest(env, `profiles?username=eq.${encodeURIComponent(user.toLowerCase())}&select=full_name,username,bio&limit=1`);
      if (p) { title = `${p.full_name || p.username} (@${p.username}) on Vingup Chat`; desc = (p.bio || 'Follow on Vingup Chat').slice(0, 160); }
      target = site + '/?u=' + encodeURIComponent(user);
    }
  } catch (_) { /* fall back to the generic card */ }
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<meta property="og:site_name" content="Vingup Chat"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url.href)}">
<meta property="og:image" content="${esc(image)}"><meta property="og:type" content="${video ? 'video.other' : 'article'}">${video ? `<meta property="og:video" content="${esc(video)}">` : ''}
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(image)}">
<meta http-equiv="refresh" content="0;url=${esc(target)}"></head><body><p>Opening Vingup Chat… <a href="${esc(target)}">Tap here if nothing happens</a></p><script>location.replace(${JSON.stringify(target)})</script></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}
