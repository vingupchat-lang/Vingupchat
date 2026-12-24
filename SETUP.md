# Vingup Chat v39.3: setup (5 steps)

1. supabase.com > New project.
2. SQL Editor > paste all of `supabase/schema.sql` > Run.
3. Settings > API: copy Project URL and the **anon public** key into `www/config.js` (never the service_role key).
4. Authentication > Providers: enable Email (and Google if wanted). Authentication > URL Configuration: add your website address.
5. Sign up once in the app, then run the last (commented) line of schema.sql with your email to make yourself owner.

Host the `www` folder on any static host (Netlify, Vercel, Cloudflare Pages, GitHub Pages). The Android app uses the same `www` folder, so after editing config.js rebuild the APK to pick it up.

Works with real data: sign up / login / Google login, profile edit, posts with photo/video upload, polls, likes, saves, comments, follow, Report button on posts, 1-to-1 chat with live messages, groups, channels, stories (24h), Trending (likes, saves, comments saved), real camera preview with photo and video capture (allow camera permission), and an Admin panel (Create menu > Admin).
Not possible without extra paid servers: live streaming (the Live button stays a demo).
Note: the editor preview may not show captured video, but it uploads and publishes correctly.

v39.3 adds: all settings toggles now save to your account and sync across devices; real change password, change email, phone and birthday, deactivate/delete account, sign out of all devices, authenticator-app 2FA, verification requests (approve in Admin), payout settings (UPI or bank name + last 4 digits only), order history, ad preferences, daily time limit reminder, saved/archive shortcuts.
Re-run the new section at the bottom of supabase/schema.sql (v39.3) in the SQL Editor. In Supabase > Authentication > Multi-Factor, make sure TOTP is enabled for 2FA.
Not stored by design: full bank account numbers. Use Razorpay or Stripe for real payouts. Login activity list shows this device only, because Supabase does not expose other device sessions to the app.

v39.4 adds the Admin Panel (Create menu > Admin, for moderator/admin/owner). Re-run the v39.4 section at the bottom of supabase/schema.sql.
Dashboard: users, DAU, MAU, posts, Trending, stories, messages, storage, database size, revenue, open reports.
Users: search, edit profile, ban, 7-day suspend, unban, shadowban, verify, roles (owner only), reset password email, force logout.
Moderation: reports queue, hide/delete, banned words (blocked in posts, comments and messages), 24h upload monitor, copyright/audio strikes.
Config: maintenance mode, minimum app version, feature flags (Trending, live, DMs, stories), upload limits, banner, announcements popup.
Money: ads switch and placements, boost/coin/commission pricing, boost approvals, payout approvals and history, subscription tiers.
System: integrations list, audit log, JSON export, legal documents editor (Terms, Privacy, Guidelines).
Not included: phone push notifications (needs Firebase), live server CPU graphs (see Supabase Reports), audio-copyright detection (strikes are manual), automatic payouts (approve here, pay through Razorpay/Stripe).

v39.5: the previously missing admin features are now included. They need these one-time steps (Supabase CLI: https://supabase.com/docs/guides/cli).
1. Re-run the v39.5 section at the bottom of supabase/schema.sql.
2. Deploy the functions: `supabase functions deploy send-push audio-scan pay-out integration-status`
3. Push notifications: run `npx web-push generate-vapid-keys`. Put the PUBLIC key in www/config.js (VAPID_PUBLIC_KEY). Then set secrets: `supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.com`. Users turn it on in Settings > Notifications. Works in browsers and installed web app (PWA). The Android APK needs Firebase (FCM) instead, which is not included.
4. Audio copyright scan: create an AudD account (audd.io), then `supabase secrets set AUDD_API_TOKEN=...`. Admin > Moderation > New uploads > Scan audio (videos up to 25 MB).
5. Automatic UPI payouts: open a RazorpayX account, then `supabase secrets set RAZORPAYX_KEY_ID=... RAZORPAYX_KEY_SECRET=... RAZORPAYX_ACCOUNT_NUMBER=...`. Admin > Money > approve a request > Pay now (UPI). Bank-transfer payouts stay manual because only the last 4 digits are stored.
6. Admin > System shows which secrets are set (never the values). Server health (connections, cache hit rate, slow queries) is on the Dashboard; live CPU graphs stay in Supabase Reports.
7. Admin > System > Export everything downloads a JSON backup of main tables (private messages are excluded). Full backups and restore: Supabase > Database > Backups.
These server functions and the AudD, RazorpayX and push paths could not be run in my environment (no internet), so test each once with a small payout, a test clip and your own device.

v39.6 adds (re-run the v39.6 section at the bottom of supabase/schema.sql):
- Invite friends (Create menu and Settings > My Account): personal link with your code and a joined-friends count. Set SITE_URL in www/config.js to your website address so shared links open your site (not needed on the web itself). Signing up through the link records who invited you.
- Block and unblock: from a chat menu (three dots), a profile, or Settings > Messages > Blocked accounts. Blocked users cannot message you, follow you, or see your posts, and you do not see theirs.
- Suspicious users: any user can "Report as suspicious". Admin > Users > Suspicious lists accounts with 3+ open reports or blocked by 5+ people, so you can ban, suspend or shadowban them.
- Message privacy (Settings > Messages): who can start a chat (everyone, my followers, nobody), read receipts, online status.
- Message ticks: one tick sent, two delivered, blue two read (hidden both ways if read receipts are off).
- Delete: tap a message to copy, delete for me, delete for everyone (your own messages; shows "This message was deleted" for both people), or report a received message.
- Activate and inactive: deactivating hides the account and its posts; logging in again offers "Reactivate". Admin > Users can Activate or Deactivate any user and filter Inactive 30d+.
Not included: message requests folder, typing indicator, voice or video calls.

v39.7 adds (re-run the v39.7 section at the bottom of supabase/schema.sql):
- Message requests: a chat from someone you do not follow lands in "Message requests" at the top of Chats. Accept, Decline or Block. No read receipts are sent until you accept.
- Typing indicator ("typing…" under the name) and live new-message updates in the chat list, even when the chat is closed.
- Voice and video calls (phone and video buttons in a chat): WebRTC, signalled through Supabase Realtime. Mute, camera off, call timer, decline, busy and no-answer handling. Blocked users cannot call you.
Calls need an https website (or localhost). Strict networks (some mobile data and office Wi-Fi) need a TURN server: put your TURN details in ICE_SERVERS in www/config.js (for example from Twilio or metered.ca). For the Android APK add CAMERA and RECORD_AUDIO permissions before rebuilding.
Tested with a real two-window video call here. Group calls, call history and ringing when the app is closed (needs Firebase push) are not included.

v39.8 adds (re-run the v39.8 section of supabase/schema.sql; deploy `supabase functions deploy notify-user`):
- Group calls (up to 4 people): phone and video buttons now also appear in group chats. Everyone in the group is rung.
- Call history: Settings > Messages > Call history. Each call also leaves a line in the chat ("Video call · 02:13", "Missed voice call", "Voice call declined").
- Ringing when the app is closed: a push notification arrives ("Incoming video call"). Tapping it opens the app and the caller rings again (works while the caller is still ringing, about 35 seconds). New-message pushes show only "X sent you a message", never the text. Needs the push setup from v39.5 (VAPID keys). Optional secret: `supabase secrets set SITE_URL=https://your-site` so the notification opens your site.
- Live streaming (Go Live in the Create menu or Home): host camera and microphone go straight to each viewer, with a viewer count and live comments. A "live now" list shows to everyone except people who blocked each other. Admin > Config > Enable live can switch it off for everyone.
Limits: live is peer-to-peer, so it suits small audiences (about 6-8 viewers on a good connection). For hundreds of viewers you need a streaming server such as LiveKit, Agora or Mux. Group calls are best at 4 or fewer. Strict networks need a TURN server (ICE_SERVERS in config.js). Phone push for the Android APK still needs Firebase.
Tested here with real browser windows: a 3-person group call, and a live host with a viewer and comments.

v39.9 adds (re-run the v39.9 section of supabase/schema.sql):
- App themes: Settings > Appearance > "App theme" (or the Theme gallery). 15 themes now, including True Black, Rose, Crimson, Forest, two light themes (Lavender, Sky) and "Match my phone" (switches light/dark automatically). The choice is saved to the user's account and follows them to every device.
- Follow back: when someone follows you and you do not follow them yet, their button says "Follow back" on their profile, in posts and Trending, and in notifications. A "started following you" pop-up appears live. Users can turn the suggestion off in Settings > Messages > Message privacy.
- Message privacy now has four choices: Everyone (non-followers become message requests), My followers, People I follow back (mutual followers only) and Nobody. A person you follow back can message you straight to your chats with no request.
- Notifications are now real: new followers (with Follow back), likes and comments on your posts.
Not included: Close Friends lists, remove-follower, and per-person notification muting.

v39.10 (re-run the v39.10 section of supabase/schema.sql):
- The Admin panel (Create menu > Admin) and the Owner Control Centre in Settings are visible only to accounts with the admin or owner role. Normal users and moderators never see them.
- Promotions (boost posts) and Creator payouts show "Coming soon" to every user everywhere (settings rows, earnings page, payout settings). When you are ready: Admin > Config > "Not launched yet" > switch on Promotions and/or Creator payouts > Save. The database also refuses promotion and payout requests while a switch is off, so it cannot be bypassed.
- The app no longer uses a third-party brand name in its descriptions. The short-video feature is now named "Trending" everywhere (the earlier name belonged to another company). Before a public launch, search IP India and the other markets you launch in for "Shots" and consider registering "Vingup".

v39.11: The short-video feature is named Trending in all screens, settings, camera tab ((old name)) and admin panel. The photo camera tab is now called VINGFLASH. Internal database names are unchanged, so no database update is needed.

v39.12: the short-video feature is now called Trending (camera tab TRENDING) and the photo camera tab is VINGFLASH. No database update needed. Before launch, search trademark registers for both names. Note: Trending is a generic word, so it cannot be protected as your own brand; VINGFLASH is close to a camera-flash product line named VING, so check it first.

v40.0 FINAL (nothing to re-run if you start from a fresh project; otherwise run the v40.0 section at the bottom of schema.sql):
- Hashtags and @mentions are tappable. Explore search finds people and posts (real data). Tap a post in Explore to view it.
- Your own posts: Edit caption, Delete post. "Share link" opens a real link to the post (set SITE_URL in config.js).
- Chat: pin a chat to the top (chat menu).
- Sign-up needs age confirmation and acceptance of Terms, Privacy and Guidelines. The Legal screen shows the documents you write in Admin > System. A grievance officer contact and Contact support (SUPPORT_EMAIL in config.js) are included.
- Settings > My Account > Download my data (JSON). Delete account was already in the app.
- Anti-spam limits in the database (posts, comments, messages, follows). Search index for fast hashtag search.
- A rights notice is shown above the Publish button.

v40.1: music library. Run the v40.1 section of supabase/schema.sql (fresh installs already include it). Users add a song when posting (button above Publish) and in the editor's Music tool; a song button shows on posts and Trending videos. Admin > Music manages free and commercial B2B tracks: commercial tracks stay hidden until the licence is approved and activated. See MUSIC_LICENSING.md.

v40.2: 32 free original tracks (24 new styles) with mood filters in the picker (run the v40.2 section of schema.sql on an existing database). Speed and stability fixes listed in QA_REPORT.md.

v40.3: real Report on profiles and comments (before, the profile Report only showed a message), delete your own comments, Share profile link, automatic image check (function moderate-media + v40.3 SQL), public policy and account-deletion pages, load-test scripts, STORE_LAUNCH.md.

v40.4 (run the v40.4 section of schema.sql): ranked For you feed with a Latest switch; real post views and creator analytics; view milestone and Founder notifications; Founder badge for 5 invites; real posts on profile pages; verification requests back in the admin panel; Grievance Officer link on the login screen; likes limited per hour; cleanup job; link-preview function (cloudflare/functions/share.js, steps in GROWTH_AND_OPS.md); videos load metadata only until played.

v40.5: Trending now plays real uploaded videos. New seed folder: official curator accounts plus licence-checked starter videos (no fake users, likes or comments).

v40.6 (run the v40.6 section of schema.sql): Music and songs, Trending, and video uploads (anything with audio + video) show Coming soon to users. Three new switches in Admin > Config > Not launched yet. The database also blocks uploads and hides existing video, Trending and music while a switch is off. Admins can still use everything.
