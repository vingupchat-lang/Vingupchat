// Sends a web push to the other people in a conversation: an incoming call, or "new message" (no message text is sent).
// Any signed-in member may call it, for conversations they belong to. Needs the VAPID secrets. Optional SITE_URL secret = your website address.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { cors, json } from './_shared.ts';
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: u } = await asUser.auth.getUser(); const me = u?.user?.id;
  if (!me) return json({ error: 'Sign in first' }, 401);
  const pub = Deno.env.get('VAPID_PUBLIC_KEY'), priv = Deno.env.get('VAPID_PRIVATE_KEY');
  if (!pub || !priv) return json({ sent: 0 });
  const { cid, type, kind } = await req.json();
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: mine } = await admin.from('conversation_members').select('user_id').eq('conversation_id', cid).eq('user_id', me).maybeSingle();
  if (!mine) return json({ error: 'Not a member' }, 403);
  const { data: others } = await admin.from('conversation_members').select('user_id,accepted').eq('conversation_id', cid).neq('user_id', me);
  const { data: prof } = await admin.from('profiles').select('full_name,username').eq('id', me).single();
  const name = prof?.full_name || prof?.username || 'Someone';
  const base = Deno.env.get('SITE_URL') || '';
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com', pub, priv);
  let sent = 0;
  for (const o of others ?? []) {
    if (type === 'message' && !o.accepted) continue;
    const { data: blocked } = await admin.rpc('is_blocked_between', { a: me, b: o.user_id });
    if (blocked) continue;
    const { data: subs } = await admin.from('push_subscriptions').select('endpoint,subscription').eq('user_id', o.user_id);
    const payload = type === 'call'
      ? { title: 'Incoming ' + (kind === 'video' ? 'video' : 'voice') + ' call', body: name + ' is calling you', call: true, url: `${base}?answer=${cid}&from=${me}&kind=${kind === 'video' ? 'video' : 'audio'}` }
      : { title: 'New message', body: name + ' sent you a message', url: base || './' };
    for (const s of subs ?? []) {
      try { await webpush.sendNotification(s.subscription, JSON.stringify(payload)); sent++; }
      catch (e) { if ([404, 410].includes((e as { statusCode?: number }).statusCode ?? 0)) await admin.from('push_subscriptions').delete().eq('endpoint', s.endpoint); }
    }
  }
  return json({ sent });
});
