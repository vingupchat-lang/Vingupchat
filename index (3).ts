// Pays an APPROVED UPI payout through RazorpayX, then marks it paid. Admin only.
// Needs RazorpayX secrets: RAZORPAYX_KEY_ID, RAZORPAYX_KEY_SECRET, RAZORPAYX_ACCOUNT_NUMBER.
import { cors, json, requireAdmin } from './_shared.ts';
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const admin = await requireAdmin(req); if (!admin) return json({ error: 'Admins only' }, 403);
  const id = Deno.env.get('RAZORPAYX_KEY_ID'), sec = Deno.env.get('RAZORPAYX_KEY_SECRET'), acct = Deno.env.get('RAZORPAYX_ACCOUNT_NUMBER');
  if (!id || !sec || !acct) return json({ error: 'Set the RazorpayX secrets first' }, 400);
  const { request_id } = await req.json();
  const { data: pr } = await admin.from('payout_requests').select('*').eq('id', request_id).single();
  if (!pr || pr.status !== 'approved') return json({ error: 'Request must be approved first' }, 400);
  const { data: ps } = await admin.from('payout_settings').select('*').eq('user_id', pr.user_id).maybeSingle();
  if (!ps || ps.method !== 'upi' || !ps.upi_id) return json({ error: 'Automatic payout works for UPI only. Pay bank transfers manually.' }, 400);
  const auth = 'Basic ' + btoa(`${id}:${sec}`), H = { 'Content-Type': 'application/json', Authorization: auth };
  const post = async (path: string, body: unknown) => { const r = await fetch('https://api.razorpay.com/v1/' + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); const j = await r.json(); if (!r.ok) throw new Error(j.error?.description ?? 'Razorpay error'); return j; };
  try {
    const c = await post('contacts', { name: ps.holder, type: 'vendor', reference_id: pr.user_id });
    const fa = await post('fund_accounts', { contact_id: c.id, account_type: 'vpa', vpa: { address: ps.upi_id } });
    const p = await post('payouts', { account_number: acct, fund_account_id: fa.id, amount: Math.round(Number(pr.amount_inr) * 100), currency: 'INR', mode: 'UPI', purpose: 'payout', queue_if_low_balance: true, reference_id: pr.id });
    await admin.from('payout_requests').update({ status: 'paid', decided_at: new Date().toISOString() }).eq('id', pr.id);
    await admin.rpc('admin_log', { a: 'payout_sent', t: pr.id }).then(() => {}, () => {});
    return json({ ok: true, payout: p.id, status: p.status });
  } catch (e) { return json({ error: (e as Error).message }, 400); }
});
