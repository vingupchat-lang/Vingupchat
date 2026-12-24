import http from 'k6/http';
import { check, sleep } from 'k6';
const URL = __ENV.SUPABASE_URL, KEY = __ENV.ANON_KEY, N = +(__ENV.N || 500), PW = __ENV.PASSWORD || 'LoadTest#12345';
export const options = {
  stages: [{ duration: '1m', target: 100 }, { duration: '3m', target: 1000 }, { duration: '2m', target: 1000 }, { duration: '1m', target: 0 }],
  thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<1500'] },
};
export default function () {
  const i = ((__VU * 7919 + __ITER) % N) + 1;
  const login = http.post(`${URL}/auth/v1/token?grant_type=password`, JSON.stringify({ email: `loadtest${i}@example.test`, password: PW }), { headers: { apikey: KEY, 'Content-Type': 'application/json' } });
  check(login, { 'login ok': (r) => r.status === 200 });
  if (login.status !== 200) { sleep(1); return; }
  const h = { apikey: KEY, Authorization: 'Bearer ' + login.json('access_token') };
  const feed = http.get(`${URL}/rest/v1/posts?select=id,body,created_at,profiles!posts_user_id_fkey(username),likes(count),comments(count)&kind=eq.post&order=created_at.desc&limit=30`, { headers: h });
  check(feed, { 'feed ok': (r) => r.status === 200 });
  const chats = http.get(`${URL}/rest/v1/conversation_members?select=role,conversations(id,type,title)&limit=50`, { headers: h });
  check(chats, { 'chat list ok': (r) => r.status === 200 });
  sleep(2 + Math.random() * 3);
}
