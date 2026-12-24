# Store launch guide (Google Play and Apple App Store)

Store rules change. Before submitting, read the current "user-generated content" rules of both stores. This guide is general guidance, not legal advice.

## 1. Safety rules for apps with user content, and where Vingup covers them
| What stores expect | In Vingup |
|---|---|
| Report posts, comments, profiles, messages | Report on posts, comments, profiles and messages (Settings and menus); goes to Admin > Moderation > Reports |
| Block abusive users | Block and unblock from profile, chat and Settings |
| Filter objectionable content | Banned-word list (posts, comments, messages), automatic image check, new-account video review, admin hide/delete, strikes |
| Act on reports quickly | Admin reports queue; set a team rule (for example within 24 hours) |
| Published contact and policies | Public pages: `legal.html?doc=privacy`, `terms`, `guidelines`, `copyright`, `contact` |
| Delete account inside the app | Settings > My Account > Delete account. Public page: `delete-account.html` |
| Age gate | Confirmation at sign-up (18+, or with a parent's permission) |

### Turn on the automatic image check
Deploy the function and add a Google Cloud Vision key: `supabase functions deploy moderate-media` then `supabase secrets set GOOGLE_VISION_API_KEY=...`. Strong adult or violent images are hidden at once and reported; borderline ones go to the review queue; videos from accounts under 7 days old are queued. Images are sent to Google for the check, so say so in your Privacy Policy. Without the key the check is skipped and people review reports by hand. No automatic check is perfect, so keep human review.

## 2. Public links you will paste into the store forms
- Privacy policy URL: `https://YOUR-SITE/legal.html?doc=privacy`
- Account deletion URL (Play asks for it): `https://YOUR-SITE/delete-account.html`
- Support email: the SUPPORT_EMAIL in config.js
Fill the policy documents first (Admin > System > Legal documents), or these pages will say "not published yet".

## 3. Accounts and fees (check the current prices)
Google Play developer account: one-time fee (about 25 USD). Apple Developer Program: yearly fee (about 99 USD). Both ask for identity checks, which can take days. Register early.

## 4. Closed beta before the public
1. Build the Android app and upload it to Play Console > Internal testing. Add 50 to 100 testers by email.
2. For iPhone use TestFlight.
3. Ask testers to follow QA_REPORT.md section "10-minute check".
4. Fix bugs, repeat. The web app updates instantly when you upload new files; a native shell needs a new store build only when native parts change.

## 5. Staged release
- Google Play lets you choose a percentage (for example 10%), watch crash and ANR rates for 48 hours, then raise to 100%.
- Apple's phased release rolls out automatically over about 7 days and can be paused; you cannot pick 10% exactly.
Stop and fix if crashes rise.

## 6. Money rules (important before you switch Promotions or Payouts on)
- Selling digital items used inside the app (coins, gifts, subscriptions, boosts) normally has to use each store's own billing, which takes a fee. Selling real-world goods or ads to outside buyers follows different rules. Read both stores' payment policies before enabling.
- AdMob is for the native app only. For the website use another ad network or none.
- Paying creators out (RazorpayX) is allowed, but keep the records and follow tax rules in your country.

## 7. If you offer Google login
Apple may ask you to also offer "Sign in with Apple" for apps that use other social logins. Add it before submitting to Apple.

## 8. Growth links (already built)
Share link for every post (`?post=`) and profile (`?u=`) opens the app straight to it; the invite link counts joined friends. The phone's share sheet lets people send these to any chat app. Rich link previews per post need a small server later; until then links show the generic Vingup card.

## 9. Speed note for hosting
Choose a host that serves files compressed (gzip or brotli; Netlify, Vercel and Cloudflare Pages do by default). Compression cuts the first download to roughly a quarter. Cold first visit measured here without compression: 2.0 s on Slow 4G, 6.8 s on Weak 3G; a repeat visit takes 0.1 to 0.2 s because the app is saved on the phone. The sign-in library loads from a public network (adds a little); you can copy it into your own site later to remove that dependency.

## 10. Music and video
Music, Trending and video uploads start switched off (Coming soon). Many stores' reviewers will try to post content: confirm what they see is what you intend. Switch features on only after licences are in place.
