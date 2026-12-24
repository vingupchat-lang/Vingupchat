# Starter content for launch day (no paid licences)

This fills the feed with videos from 10 official "Vingup" curator accounts (Nature, Tech, AI Art, Food, Travel, Fitness, Music, City Life, Pets, DIY). The accounts are labelled as official curated accounts in their bios. The seeder never creates fake people, fake likes or fake comments.

## 1. Collect 30 to 50 vertical videos (about 20 minutes each batch)
- Free stock sites such as Pexels and Pixabay let you filter by "Portrait" orientation. Open each site's licence page and read it. Use only clips whose licence allows free use in an app. Do not use a clip if the page shows a restriction, a person's face used in a way that implies endorsement, or recognisable trademarks.
- Or make your own videos or AI-generated ones. For AI tools, read their terms: some free plans do not allow commercial use or require a credit.
- Download each MP4 into the folder `seed/videos/`. Keep each file under 50 MB (shorter than 30 seconds is best).

## 2. Describe them in `seed/videos.json`
Copy the example block once per video. Required for every entry: `file` (name of the MP4), `curator` (nature, tech, aiart, food, travel, fitness, music, city, pets or diy), `caption`, `license`, `license_url` (link to the video page or licence; not needed for "Own work"). Optional: `hashtags`, `credit` (shown under the caption). Entries without a licence are rejected, and entries whose file name contains REPLACE are ignored.

## Note: switches
Until you switch on Trending and Video uploads (Admin > Config), users cannot see these videos; only admins can. That is intended. Seed the videos now, then switch on when your licences are in place.

## Where the videos appear
They show in the Trending screen (Home > Watch Trending), full screen, one playing at a time with sound off until the viewer taps the speaker button. The next two videos are loaded ahead. The Home feed shows normal posts, so it fills as real people post.

## 3. Run it
Open a terminal in your project folder (the one that contains `www`, `supabase` and `seed`).

Practice run (changes nothing):
`SUPABASE_URL=https://YOUR-PROJECT.supabase.co SERVICE_KEY=YOUR-SERVICE-ROLE-KEY node seed/seed.mjs --dry-run`

Real run:
`SUPABASE_URL=https://YOUR-PROJECT.supabase.co SERVICE_KEY=YOUR-SERVICE-ROLE-KEY node seed/seed.mjs`

On Windows (PowerShell): `$env:SUPABASE_URL="https://YOUR-PROJECT.supabase.co"; $env:SERVICE_KEY="YOUR-SERVICE-ROLE-KEY"; node seed/seed.mjs`

Needs Node 18 or newer. The service key is in Supabase > Settings > API ("service_role"). Keep it on your computer only. Never put it in the app or share it.
Running it again is safe: videos already posted are skipped.

## 4. When real creators have joined
`SUPABASE_URL=... SERVICE_KEY=... node seed/seed.mjs --remove` deletes the curator accounts and all their posts. Many teams keep a few official accounts for tips and announcements.

## Why there are no fake likes, comments or users
Fake accounts that pretend to be real people and like and comment on posts mislead your users. They can also break the store and consumer-protection rules for fake engagement, and they would inflate the activity numbers you may later show investors. Your database also counts real likes from real accounts only. Better ways to make the feed feel alive: the 10 official accounts above, 20 to 50 real small creators invited before launch (GROWTH_AND_OPS.md), a welcome post from the team, and a small closed beta of real friends.
