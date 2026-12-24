// Sends a web-push announcement to every subscribed device. Admin only.
import webpush from 'npm:web-push@3.6.7';
import { cors, json, requireAdmin } from './_shared.ts';
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const admin = await requireAdmin(req); if (!admin) return json({ error: 'Admins only' }, 403);
  const pub = Deno.env.get('VAPID_PUBLIC_KEY'), priv = Deno.env.get('VAPID_PRIVATE_KEY');
  if (!pub || !priv) return json({ error: 'Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY secrets first' }, 400);
  webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com', pub, priv);
  const { title, body } = await req.json();
  if (!title || !body) return json({ error: 'title and body required' }, 400);
  const { data: subs } = await admin.from('push_subscriptions').select('endpoint,subscription');
  let sent = 0, removed = 0;
  for (const s of subs ?? []) {
    try { await webpush.sendNotification(s.subscription, JSON.stringify({ title, body })); sent++; }
    catch (e) { if ([404, 410].includes((e as { statusCode?: number }).statusCode ?? 0)) { await admin.from('push_subscriptions').delete().eq('endpoint', s.endpoint); removed++; } }
  }
  await admin.rpc('admin_log', { a: 'push_broadcast', t: title }).then(() => {}, () => {});
  return json({ sent, removed });
});
