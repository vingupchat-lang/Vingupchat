# Music in Vingup Chat: licensing guide

## Music is switched off for users until you turn it on
Music, Trending videos and video uploads all start as "Coming soon". When your licences are ready, open Admin > Config > "Not launched yet" and switch on Music and songs, Trending short videos, and/or Video uploads. The database enforces the same switches, so they cannot be bypassed. Switch off again at any time.
A music licence for songs you add does not cover audio that users record inside their own videos. Before enabling Video uploads, either hold a licence that covers user-generated content, or run the audio scan (supabase function audio-scan) and be ready to remove claims quickly using the strike tools.

## What is already in the app
32 original instrumental tracks in many styles (lofi, house, jazz, bossa, devotional, dhol, chiptune, cinematic and more; about 30 seconds each) composed for this project. You own them; they are marked "Original work for Vingup Chat (CC0)" and need no attribution. They are simple computer-made tracks, so listen to them and replace or add professionally made music when you can.

## Three kinds of tracks (Admin > Music)
1. Original / own work: music you made or bought outright.
2. Free: music under a free licence (for example CC0, CC-BY, or a royalty-free site licence). Required before approval: a licence link. If the licence needs credit (CC-BY), type the credit in Attribution; it appears in Settings > Legal > Music credits and licences.
3. Commercial B2B: music you license from a music company, label or publisher. It can be added at any time but stays hidden until you press Approve licence. Approval is refused unless you filled in licensor, licence or contract reference, and expiry date.

## Rules the app enforces for you
- A new track is always inactive and pending. Users never see it.
- A track cannot go live unless its licence is approved (the database refuses it).
- A track disappears from the picker, and from existing posts, on the day its licence expires, or when you deactivate, reject or delete it.
- Users can only attach tracks that are live.
- Every admin action is written to the activity log.

## Before approving any track
- Free tracks: read the licence. Do NOT use "NonCommercial" (NC) licences. "NoDerivatives" (ND) is risky because users put the music under their own videos; avoid it. Check the licence allows use inside an app and that you may redistribute the audio file. Some free sites forbid re-uploading their files as a library; read their licence page.
- Commercial tracks: the contract must cover (a) use of the recording AND the song, (b) use by your users in videos they post (user-generated content), (c) streaming inside your app, (d) the countries you operate in, (e) the time period. Ask for this as an "in-app music licence for user-generated content". Keep the signed contract; write its reference and expiry in the admin form.
- Never upload songs from film, popular artists, video sites or streaming apps without a written licence. That is copyright infringement even if you credit the artist.

## Limits of this version
- The music is attached to a post and plays when a viewer taps the song button. It is not mixed into the recorded video file.
- Territories are recorded for your records; the app does not block by country.

## Adding a commercial track (step by step)
1. Sign the licence. 2. Admin > Music > fill the form, choose "Commercial B2B", upload the audio file (up to 15 MB) or paste a link. 3. Fill licensor, reference, expiry. 4. Add track. 5. Approve licence. 6. Activate.
