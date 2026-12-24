// Identifies copyrighted music in an uploaded video using the AudD fingerprint API. Admin only.
import { cors, json, requireAdmin } from './_shared.ts';
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const admin = await requireAdmin(req); if (!admin) return json({ error: 'Admins only' }, 403);
  const token = Deno.env.get('AUDD_API_TOKEN'); if (!token) return json({ error: 'Set the AUDD_API_TOKEN secret first' }, 400);
  const { url } = await req.json();
  if (!url || !String(url).includes('/storage/v1/object/public/media/')) return json({ error: 'Only files in your media bucket can be scanned' }, 400);
  const r = await fetch(url); if (!r.ok) return json({ error: 'Could not download the file' }, 400);
  const blob = await r.blob(); if (blob.size > 25 * 1024 * 1024) return json({ error: 'File over 25 MB cannot be scanned' }, 400);
  const fd = new FormData(); fd.append('api_token', token); fd.append('file', blob, 'clip');
  const res = await (await fetch('https://api.audd.io/', { method: 'POST', body: fd })).json();
  await admin.rpc('admin_log', { a: 'audio_scan', t: String(url).slice(-60) }).then(() => {}, () => {});
  return json({ match: res.result ? { title: res.result.title, artist: res.result.artist, label: res.result.label } : null });
});
