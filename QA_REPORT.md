# Quality check report, v40.6

Tested in a real browser (Chromium) in two modes: demo mode (no server) and backend mode against a simulated Supabase. Two-window tests used real WebRTC. Nothing here was run against your real Supabase project or on a phone, so repeat the short checklist at the end after setup.

## Automated results (all passed)
| Check | Result |
|---|---|
| Buttons without a handler (every button and settings action in the code) | 0 found |
| Clicked all 919 settings rows across 48 categories incl. owner-only sections | 0 errors |
| Sign up with age and Terms consent; login; logout | pass |
| Posts, polls, likes, saves, comments, follow and Follow back | pass |
| Hashtags, mentions, search, edit, delete and share link for own posts | pass |
| Chats: ticks, delete for me / everyone, typing, message requests, privacy, block | pass |
| 1-to-1 and 3-person group call (real video between browser windows) | pass |
| Live streaming with viewer count and live comments | pass |
| Admin panel (owner/admin only): all 7 tabs; hidden from users and moderators | pass |
| Coming soon gates for promotions and payouts; admin switches | pass |
| Themes (15), notifications, invite, data download row | pass |
| Music: all 32 tracks load and play; picker, search, mood filter, attach to post, play from post | pass |
| Report on posts, profiles, comments and messages; delete own comment; block (all create real reports) | pass |
| Public policy page and account-deletion page | pass |
| Profile pages show the person's real posts (before, they showed sample pictures); highlights hidden when real | pass |
| For you ranked feed and Latest switch; view counting; milestone and Founder notifications; creator analytics | pass |
| Link-preview function: correct tags, hostile text escaped | pass |
| Verification requests approvable in the new admin panel (were missing) | pass |
| Trending screen plays real videos (one at a time, next two preloaded, sound toggle); before this it only drew sample art | pass |
| Starter content seeder: dry run, real run, repeat run, licence checks, removal (tested against a local simulated server, not your project) | pass |
| Music, Trending and video uploads show Coming soon and are refused by the database until the admin switches them on; switching on opens them | pass |
| Old brand names anywhere in the package | none |

## Speed (with the phone CPU slowed 4x to imitate a cheap phone)
- App loads in about 0.4 to 0.5 seconds. Every screen opens in 20 to 110 ms. A feed with 300 posts draws in 0.17 s. Memory use about 10 MB.

## Fixes made in this version
1. Loading after login now fetches everything at the same time instead of one by one (faster on slow mobile data).
2. The chat list used one request per chat; it now uses three requests in total, however many chats.
3. A public channel's messages could trigger a reload of your chat list for everyone; fixed.
4. Images load only when scrolled into view; off-screen posts are not drawn until needed.
5. Long chats draw the latest 120 messages only.
6. Explore search waits for you to stop typing before it asks the server.
7. App files open instantly from the saved copy and refresh in the background. Music files are no longer saved into the app cache.
8. The font file no longer blocks the first screen.
9. Remote-config refresh is limited to once a minute.

## Load and slow-network tests
Scripts are in the loadtest folder (users seeding, 1000-user login and feed test, slow-connection test). I measured the slow-connection test here: first visit 2.0 s on Slow 4G and 6.8 s on Weak 3G without file compression; repeat visits 0.1 to 0.2 s. I could not run the 1000-user test, because it needs your staging Supabase project. Run it there before inviting the public.

## Still depends on your setup
Real server speed depends on your Supabase plan and region (choose the region closest to your users, for example Mumbai). For many thousands of users upgrade the plan and add the TURN server for calls.

## 10-minute check after setup (on two real phones)
Sign up two accounts, follow each other, post a photo, chat with ticks, delete a message for everyone, call each other (voice then video) on Wi-Fi and on mobile data, Go Live from one phone and watch on the other, add a song to a post, report a post, block a user, open Admin as owner, switch Coming soon features on then off.
