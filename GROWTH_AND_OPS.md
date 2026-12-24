# Growth, retention, operations and business: where Vingup stands

Green = built in the app. Yellow = needs setup or action from you. Red = not built yet.

## Growth
- GREEN Founder badge: invite 5 friends who sign up with your link, get the Founder badge and priority in the verification queue (Admin > Moderation > Reports shows "Founder (priority)" first). Progress is in Settings > Creator Studio > Creator analytics.
- GREEN Share links for posts and profiles that open the app directly (`?post=`, `?u=`), plus invite links.
- YELLOW Rich previews (photo or video preview in chat apps and social sites): deploy `cloudflare/functions/share.js` (see steps below) and put its address in `SHARE_URL` in config.js. It was tested for correct output and safe escaping, not on the live internet.
- YELLOW "Open the Play Store if the app is not installed": works after your native app exists; needs Android App Links and iOS Universal Links files on your site.
- YOURS Creator seeding: invite 20 to 50 small creators personally before any marketing. Give them the Founder invite link, an admin-approved Verified badge, and a weekly Trending challenge.

## Retention
- GREEN "For you" ranked feed (scores likes, comments, views, freshness, people you follow and authors you like) with a "Latest" switch. Good up to roughly the first hundred thousand recent posts. Beyond that, precompute scores every few minutes into a table instead of calculating on every request.
- GREEN Post views (one counted view per account per post), view milestone notifications ("Your post reached 1,000 views"), creator analytics.
- YELLOW Push alerts: web push is built (v39.5 setup). Milestone and friend-posted alerts currently appear inside the app (bell). Sending them as push needs a small scheduled job; ask me when you want it.
- RED Phone-native weekly updates (Expo Updates) belong to the later Expo app. The current web app already updates the moment you upload new files.

## Costs and scale
- GREEN Videos only download metadata until played. Images load lazily. Lists and chats are batched. Cleanup job `cleanup_old_data()` removes old stories, call logs, read notifications and old reports; schedule it daily (the SQL file shows the exact line, needs the pg_cron extension).
- YELLOW Video compression and "preload the next 2 to 3 videos": needs Cloudflare Stream (or similar) so videos are converted to streaming formats. Today uploaded videos play as they were uploaded.
- RED Redis caching and cold storage: not needed until you pass roughly 100,000 daily users. Start by choosing a bigger Supabase plan and the nearest region.
- YELLOW Crash and uptime alerts: add Sentry to the app and a free uptime monitor on your website and on `SUPABASE_URL/auth/v1/health`. Turn on email and phone alerts.
- YELLOW Backups: Supabase Pro keeps daily backups; also use Admin > System > Export everything weekly and store the file in a different place.

## Money (switch on later in Admin > Config)
- Ads: AdMob works only inside a native app. On the website use another ad network or skip ads. Put an ad every 6 to 10 posts only after you have steady daily users.
- Coins, gifts, subscriptions and boosts bought inside a store app normally must use Google Play Billing and Apple in-app purchase, which take a fee (commonly 15 to 30 percent). Your own commission is on top. Check both stores' current rules first.
- A subscription for verification, longer uploads and analytics is a good first product. Do not sell the verified badge in a way that looks like identity verification unless you actually check identity.

## Legal and company (talk to a lawyer and an accountant)
- Register a company, get GST registration and a business bank account before you take any money. This is outside the app.
- India's DPDP Act: get consent, allow access, correction and deletion (built: Download my data and Delete account), and take extra care with under-18 users (the app asks for 18+ or parent permission; real parental-consent checks are not built).
- IT Rules: publish a Grievance Officer with contact details and a response time (built: Contact and Grievance Officer page, also on the login screen). Once you pass the user threshold set by the rules for large platforms, extra duties apply; check the current threshold.
- Fill in the policy texts (LEGAL_TEMPLATES.md) and have them reviewed.

## Team
Hire when needed: part-time content moderators (the admin queue is ready for them; give moderators the moderator role, and note they cannot open the Admin panel by design), a community manager for creators, and an on-demand backend engineer when the database needs tuning.

## Ecosystem, security, endgame
- Web creator studio: your app already is a website. A separate laptop upload studio and a public API for other tools are not built.
- Languages and auto-translation: the app has a language setting for the interface; automatic caption and voice translation is not built.
- Anti-fraud built: one view per account per post, hourly limits on posts, comments, likes, follows, messages and views, banned words, report and strike tools. Not built: device fingerprinting, chargeback tracking (needed only after paid products exist).
- Funding or sale: keep clean records of user growth (daily and monthly active users: Admin > Dashboard), retention and revenue. Investors will ask for those first.

## Deploy the link-preview function (Cloudflare Pages)
1. Put your `www` folder on Cloudflare Pages.
2. Copy the folder `cloudflare/functions` into the root of that project (so the file is `functions/share.js`).
3. Pages > Settings > Environment variables: SUPABASE_URL, SUPABASE_ANON_KEY, SITE_URL (your website address, no slash at the end).
4. In config.js set `SHARE_URL:"https://YOUR-SITE/share"`.
