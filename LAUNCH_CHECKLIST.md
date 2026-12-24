# Launch checklist (do these in order)

## 1. Backend (about 30 minutes)
- [ ] Create a Supabase project. In SQL Editor run the whole of supabase/schema.sql once (fresh project).
- [ ] Authentication > Providers: turn on Email (and Google if you want). Authentication > URL Configuration: add your website address. Turn on email confirmation.
- [ ] Authentication > Multi-Factor: enable TOTP.
- [ ] Put the project URL and the public anon key in www/config.js. Also set SITE_URL (your website address) and SUPPORT_EMAIL. Never use the service_role key in the app.
- [ ] Sign up once in the app, then run the last (commented) line in schema.sql with your email to make yourself the owner.
- [ ] Optional servers: `supabase functions deploy send-push notify-user audio-scan pay-out integration-status` and set secrets (see SETUP.md).

## 2. Legal (before anyone else uses it)
- [ ] Fill in LEGAL_TEMPLATES.md, have a lawyer review, paste into Admin > System > Legal documents (Terms, Privacy, Guidelines, Copyright, Contact).
- [ ] Name a grievance officer and publish their contact details (done through the Contact document).
- [ ] Search trademark registers (IP India, USPTO and each country you launch in) for Vingup, Trending and Vingflash. Consider registering Vingup.

## 2b. Music
- [ ] Listen to the 32 built-in tracks (www/music). Keep them or replace them.
- [ ] Read MUSIC_LICENSING.md before adding any other song. Never add a song without a written licence.

## 3. Safety (the stores require these)
Already built: report posts, users and messages; block users; admin moderation queue; banned words; delete account inside the app; age confirmation at sign-up; community guidelines; published contact.
- [ ] Open Admin > Moderation > Banned words and add the words you want blocked.
- [ ] Test: report a post, block a user, delete a test account.

## 3b. Before the stores
- [ ] Read STORE_LAUNCH.md. Deploy `moderate-media` and add the Google Vision key if you want the automatic image check.
- [ ] Run the load tests in the loadtest folder against a staging project.

## 3c. Fill the feed
- [ ] Follow seed/README.md: collect 30 to 50 vertical videos with a recorded licence, run the seeder once. Invite real small creators too.

## 4. Publish the website
- [ ] Upload the www folder to any static host (Netlify, Vercel, Cloudflare Pages) on https.
- [ ] Test on a phone: sign up, post, chat, a call between two phones, Go Live.
- [ ] Add a TURN server in config.js (ICE_SERVERS) if calls fail on mobile data.

## 5. Android app
- [ ] Rebuild the APK from the www folder after config.js is filled in. Add CAMERA and RECORD_AUDIO permissions. Phone push in the app needs Firebase (not included); web push works in browsers and installed web apps.
- [ ] Play Store: fill the data-safety form, set the age rating, add your privacy policy link and a support email.

## 6. Switch on later (Admin > Config > Not launched yet)
- Music and songs, Trending short videos, and Video uploads (anything with audio and video) show "Coming soon" to users until you switch them on. Do this only after your music and video licences are in place (see MUSIC_LICENSING.md) and you have tried the report, strike and audio-scan tools.
- Promotions and Creator payouts stay "Coming soon" until you switch them on. Before payouts: set up RazorpayX and test with a very small amount.
