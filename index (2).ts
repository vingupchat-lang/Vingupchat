// Automatic check of a new upload. Called by the app right after a post with media is published.
// Images: checked with Google Cloud Vision SafeSearch (needs the GOOGLE_VISION_API_KEY secret).
// Videos from accounts under 7 days old: queued for human review in Admin > Moderation > Reports.
// Strong adult or violent images are hidden immediately and reported; borderline ones are only reported for review.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { cors, json } from './_shared.ts';
const BAD = ['LIKELY', 'VERY_LIKELY'];
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: u } = await asUser.auth.getUser(); const me = u?.user?.id;
  if (!me) return json({ error: 'Sign in first' }, 401);
  const { post_id } = await req.json();
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: post } = await admin.from('posts').select('id,user_id,media_url,media_type,is_hidden').eq('id', post_id).maybeSingle();
  if (!post || post.user_id !== me) return json({ error: 'Not your post' }, 403);
  if (!post.media_url) return json({ skipped: 'no media' });
  const flag = async (reason: string, hide: boolean) => {
    await admin.from('reports').insert({ reporter: null, auto: true, target_type: 'post', target_id: post.id, reason });
    if (hide) await admin.from('posts').update({ is_hidden: true }).eq('id', post.id);
  };
  if (post.media_type === 'video') {
    const { data: pr } = await admin.from('profiles').select('created_at').eq('id', me).single();
    if (pr && Date.now() - new Date(pr.created_at).getTime() < 7 * 864e5) { await flag('Auto: video from a new account, please review', false); return json({ queued: true }); }
    return json({ skipped: 'video from established account' });
  }
  const key = Deno.env.get('GOOGLE_VISION_API_KEY');
  if (!key) return json({ skipped: 'GOOGLE_VISION_API_KEY not set' });
  const r = await fetch('https://vision.googleapis.com/v1/images:annotate?key=' + key, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [{ image: { source: { imageUri: post.media_url } }, features: [{ type: 'SAFE_SEARCH_DETECTION' }] }] }),
  });
  const j = await r.json(); const s = j?.responses?.[0]?.safeSearchAnnotation;
  if (!s) return json({ skipped: 'no result', detail: j?.error?.message ?? null });
  if (BAD.includes(s.adult) || BAD.includes(s.violence) || s.racy === 'VERY_LIKELY') { await flag(`Auto: hidden (adult ${s.adult}, violence ${s.violence}, racy ${s.racy})`, true); return json({ hidden: true }); }
  if (s.adult === 'POSSIBLE' || s.violence === 'POSSIBLE') { await flag(`Auto: borderline (adult ${s.adult}, violence ${s.violence}), please review`, false); return json({ queued: true }); }
  return json({ ok: true });
});
