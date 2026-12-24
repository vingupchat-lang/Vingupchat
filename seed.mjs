// Vingup Chat: starter content seeder (Node 18 or newer, no packages needed).
//
//   SUPABASE_URL=https://xxxx.supabase.co SERVICE_KEY=your-service-role-key node seed/seed.mjs
//
// Options:  --dry-run   show what would happen, change nothing
//           --remove    delete the curator accounts and everything they posted (use once real creators have arrived)
//
// What it does: creates 10 clearly labelled "Vingup" curator accounts (official, run by your team) and posts the
// vertical videos listed in seed/videos.json. Every video must have a recorded licence. It does NOT create fake users,
// fake likes or fake comments: all counts stay real.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const url = (process.env.SUPABASE_URL || '').replace(/\/$/, ''), key = process.env.SERVICE_KEY || '';
const args = new Set(process.argv.slice(2)), DRY = args.has('--dry-run'), REMOVE = args.has('--remove');
if (!url || !key) { console.error('Set SUPABASE_URL and SERVICE_KEY first (see seed/README.md).'); process.exit(1); }

const CURATORS = [
  ['nature', 'Vingup Nature', 'Calm landscapes, wildlife and weather.'],
  ['tech', 'Vingup Tech', 'Gadgets, coding and the future.'],
  ['aiart', 'Vingup AI Art', 'AI-made art and motion experiments.'],
  ['food', 'Vingup Food', 'Street food, home cooking and chai.'],
  ['travel', 'Vingup Travel', 'Places worth a trip.'],
  ['fitness', 'Vingup Fitness', 'Workouts, yoga and healthy habits.'],
  ['music', 'Vingup Music', 'Instruments, studios and live moments.'],
  ['city', 'Vingup City Life', 'Streets, lights and everyday city scenes.'],
  ['pets', 'Vingup Pets', 'Cute and funny animals.'],
  ['diy', 'Vingup DIY', 'Crafts, repairs and clever hacks.'],
];
const BIO = (t) => `${t} Official curated account run by the Vingup team. Videos are free-licence or our own, with credit.`;
const ALLOWED_LICENSES = ['Pexels License', 'Pixabay Content License', 'CC0', 'Own work', 'AI-generated (tool terms checked)'];
const STATE = path.join(dir, '.seeded.json');
const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : { users: {}, posts: {} };
const save = () => fs.writeFileSync(STATE, JSON.stringify(state, null, 2));

const H = { apikey: key, Authorization: 'Bearer ' + key };
const api = async (method, p, body, extra = {}) => {
  const r = await fetch(url + p, { method, headers: { ...H, ...(body && !(body instanceof Uint8Array) ? { 'Content-Type': 'application/json' } : {}), ...extra }, body: body instanceof Uint8Array ? body : body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let j = null; try { j = text ? JSON.parse(text) : null; } catch { /* not json */ }
  if (!r.ok) throw new Error(`${method} ${p} -> ${r.status} ${text.slice(0, 200)}`);
  return j;
};

async function ensureCurator([slug, name, about]) {
  const username = 'vingup.' + slug;
  if (state.users[slug]) return state.users[slug];
  const found = await api('GET', `/rest/v1/profiles?username=eq.${username}&select=id`);
  if (found && found[0]) return (state.users[slug] = found[0].id);
  if (DRY) return `dry-${slug}`;
  const pw = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(36)).join('') + 'Aa1!';
  const u = await api('POST', '/auth/v1/admin/users', { email: `curator-${slug}@seed.vingup.local`, password: pw, email_confirm: true });
  await api('PATCH', `/rest/v1/profiles?id=eq.${u.id}`, { username, full_name: name, bio: BIO(about), is_verified: true });
  state.users[slug] = u.id; save(); console.log('  account created:', username);
  return u.id;
}

function checkEntry(v, i) {
  const where = `videos.json entry ${i + 1}`;
  if (!v || typeof v !== 'object') return `${where}: not an object`;
  if ((v.url || v.file || '').includes('REPLACE')) return null; // template example, skipped silently
  if (!v.url && !v.file) return `${where}: needs "file" (a video in seed/videos) or "url"`;
  if (v.url && !/^https:\/\//.test(v.url)) return `${where}: url must start with https://`;
  if (!CURATORS.some((c) => c[0] === v.curator)) return `${where}: curator must be one of ${CURATORS.map((c) => c[0]).join(', ')}`;
  if (!ALLOWED_LICENSES.includes(v.license)) return `${where}: license must be one of: ${ALLOWED_LICENSES.join(' | ')}`;
  if (v.license !== 'Own work' && !/^https:\/\//.test(v.license_url || '')) return `${where}: license_url (link to the licence or the video page) is required`;
  if (!v.caption || String(v.caption).length < 5) return `${where}: caption required`;
  return undefined;
}

async function loadVideo(v) {
  if (v.file) { const f = path.join(dir, 'videos', path.basename(v.file)); if (!fs.existsSync(f)) throw new Error('file not found: ' + f); return new Uint8Array(fs.readFileSync(f)); }
  const r = await fetch(v.url); if (!r.ok) throw new Error('download failed ' + r.status);
  const ct = r.headers.get('content-type') || ''; if (!ct.startsWith('video/')) throw new Error('not a video (' + ct + ')');
  return new Uint8Array(await r.arrayBuffer());
}

async function removeAll() {
  for (const [slug, id] of Object.entries(state.users)) {
    if (DRY) { console.log('would delete', slug); continue; }
    try { await api('DELETE', `/auth/v1/admin/users/${id}`); console.log('deleted', slug); } catch (e) { console.log('skip', slug, e.message.slice(0, 80)); }
  }
  if (!DRY) { state.users = {}; state.posts = {}; save(); }
  console.log('Done. Their posts were removed with the accounts.');
}

async function main() {
  if (REMOVE) return removeAll();
  const list = JSON.parse(fs.readFileSync(path.join(dir, 'videos.json'), 'utf8'));
  const problems = [], good = [];
  list.forEach((v, i) => { const e = checkEntry(v, i); if (e) problems.push(e); else if (e === undefined) good.push(v); });
  console.log(`videos.json: ${good.length} ready, ${problems.length} rejected`);
  problems.forEach((p) => console.log('  REJECTED', p));
  if (!good.length) { console.log('Nothing to post yet. Add videos to seed/videos.json (see seed/README.md).'); return; }
  if (good.length < 30) console.log(`  note: you have ${good.length} videos; 30 to 50 makes a fuller feed.`);
  console.log('Creating curator accounts…');
  const ids = {}; for (const c of CURATORS) ids[c[0]] = await ensureCurator(c);
  let n = 0, skipped = 0, failed = 0;
  for (const [i, v] of good.entries()) {
    const k = v.curator + '|' + (v.file || v.url); if (state.posts[k]) { skipped++; continue; }
    const tags = (v.hashtags || []).map((t) => '#' + String(t).replace(/^#/, '').replace(/[^\p{L}\p{N}_]/gu, '')).filter((t) => t.length > 1);
    const body = [v.caption, tags.join(' '), v.credit ? `Video: ${v.credit}` : ''].filter(Boolean).join('\n\n').slice(0, 2200);
    if (DRY) { console.log(`  would post [${v.curator}] ${v.caption.slice(0, 50)}`); n++; continue; }
    try {
      const bytes = await loadVideo(v); if (bytes.length > 50 * 1048576) throw new Error('video over 50 MB, compress it first');
      const pth = `${ids[v.curator]}/seed-${Date.now()}-${i}.mp4`;
      await api('POST', `/storage/v1/object/media/${pth}`, bytes, { 'Content-Type': 'video/mp4', 'x-upsert': 'true' });
      const when = new Date(Date.now() - Math.floor(Math.random() * 7 * 864e5) - i * 36e5).toISOString(); // spread over the last week
      const row = await api('POST', '/rest/v1/posts', { user_id: ids[v.curator], kind: 'reel', body, media_url: `${url}/storage/v1/object/public/media/${pth}`, media_type: 'video', visibility: 'Public', created_at: when }, { Prefer: 'return=representation' });
      state.posts[k] = row[0].id; save(); n++;
      console.log(`  posted [${v.curator}] ${v.caption.slice(0, 50)}`);
    } catch (e) { failed++; console.log('  FAILED', (v.file || v.url).slice(0, 60), '-', e.message.slice(0, 120)); }
  }
  console.log(`Finished: ${n} posted, ${skipped} already there, ${failed} failed.`);
}
main().catch((e) => { console.error('Stopped:', e.message); process.exit(1); });
