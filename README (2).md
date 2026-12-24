# Load and slow-network tests

Run these against a separate STAGING Supabase project (same schema), never against your live one. Tell your hosting provider before a big test and check their load-testing rules. One computer can hit per-IP rate limits, which is useful to know but is not the same as real users; use a cloud load tool (for example k6 Cloud) to spread the traffic.

## 1. Create fake users (once)
`SUPABASE_URL=https://xxxx.supabase.co SERVICE_KEY=... N=2000 node seed-users.mjs`
The service key stays on your computer. Never put it in the app.

## 2. Login and feed stress test (k6)
Install k6 (free, k6.io), then:
`k6 run -e SUPABASE_URL=https://xxxx.supabase.co -e ANON_KEY=... -e N=2000 -e PASSWORD=LoadTest#12345 k6-login-feed.js`
It ramps from 0 to 1000 simultaneous users, logs each in, loads the feed and the chat list, and fails the run if more than 1% of requests fail or the slowest 5% take more than 1.5 seconds.
Raise the numbers step by step (1000, 3000, 5000). If it fails: check Supabase Reports (CPU, connections), upgrade the plan or the compute size, and make sure the database is in the region closest to your users.

## 3. Slow connections
`pip install playwright && playwright install chromium`
`python3 slow-network.py https://your-site.example`
It opens the app with throttled connections (Slow 4G, Weak 3G) and prints how long the first screen takes cold and from the saved copy. Also test by hand on a real cheap phone using mobile data in a weak-signal place.

## What good looks like
First screen under 3 s on Slow 4G; feed and chat list under 2 s after login; no screen stuck on a spinner for more than 8 s on Weak 3G; error rate under 1%.
