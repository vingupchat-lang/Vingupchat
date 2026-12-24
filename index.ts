// Reports which secrets are set (true/false). Never returns the secret values. Admin only.
import { cors, json, requireAdmin } from './_shared.ts';
const NAMES = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT', 'AUDD_API_TOKEN', 'RAZORPAYX_KEY_ID', 'RAZORPAYX_KEY_SECRET', 'RAZORPAYX_ACCOUNT_NUMBER'];
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const admin = await requireAdmin(req); if (!admin) return json({ error: 'Admins only' }, 403);
  return json(Object.fromEntries(NAMES.map((n) => [n, !!Deno.env.get(n)])));
});
