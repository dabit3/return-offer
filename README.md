# Return Offer

Play as Miles, a software engineering intern in San Francisco. Follow 25 story missions from the first interview to ringing the ceremonial bell at the Golden Gate, or open the map to explore the city.

**Act I (1–9)** ends at The Lead Investor. Slide both meeting bots together with WASD, arrows, the left stick or a swipe. Each bot stops at a wall or the other bot. An untimed two-move warm-up teaches this before the one-minute board. If you stop making progress, the board shows one useful next move. Undo with E, gamepad A or the Undo button. Bid bonuses start only when you open the bidding. Switch offers with A/D or Left/Right.

**Act II (10–13)** starts after the raise:

| Mission | What you do |
| --- | --- |
| 10 · Headcount of One | Herd three meeting bots into a conference room at Ferry Plaza so Kim can finish a rollback. |
| 11 · Controlled Launch | Load three server carts in South Park: pull back to the parked cart, steer to the slow one, then hit the outline ahead of the fast one. Use A/D to aim, S to pull back for range and W to ease off (or arrows, stick or drag). Launch with E, gamepad A or ACT. A miss outlines where the current cart will be. Three misses retry the current cart. |
| 12 · The Board Has Notes | Run three service windows at the Palace. Serve the first rush by hand, hire for the longest lines, and save the last credit for the tour bus. The ending counts who got served. |
| 13 · Everything Is Fine | Stop the Warming Hut ticket printer or pull the rollback switch between bursts. |

**Act III: Find the customer (14–17)** picks up the morning after the outage:

| Mission | What you do |
| --- | --- |
| 14 · The Morning After | A customer got yesterday’s lunch, twice, and no reply. Read the boards and robots at Ferry Plaza and photograph what caused each problem, in any order. Photographing something that checks out counts as an error. |
| 15 · Paid Pilot | Catch Kim in South Park, match her stride while she signs, then beat a duplicate delivery through or around the coffee line. |
| 16 · The Renewal | Run between three phones and stay in a crew’s ring until its bar fills. Then bank 30 days at Toni’s desk, or answer the second crew and risk it for 90. The invoice is optional. |
| 17 · Not a Feature | Fly Mei’s drone over the bay. Stop a duplicate dispatch, escort a relief boat or stream a $120k buyer demo. Return to the H pad to ship two tests. |

**Act IV: Grow without breaking it (18–21)** follows the sprint at Crissy Field:

| Mission | What you do |
| --- | --- |
| 18 · Runway Weather | Run between Dispatch, Support and Shift with A/D or ←/→; standing at a counter serves its line. Hire a helper for Support, or keep the cash and rent cloud bursts with E. Crews left over from the sprint start in line, and the fix you deferred slows its counter. Three walkouts end the quarter. |
| 19 · The Second Shift | Unplug pager posts on Torpedo Wharf, trace lost alerts and run backup cables before shift change. |
| 20 · Show Your Work | Slide masks over a projected receipt, scrub forward 30 days and trace the backup that outlived the original. |
| 21 · Series A Room | Aim the projector with A/D, arrows, stick or drag. Hold the beam on each table and get both $4M paddles up at once. |

**Act V: The Return Offer (22–25)** closes out the founder arc after the Series A:

| Mission | What you do |
| --- | --- |
| 22 · Acqui-Hire Rumor | Race across Dolores Park to intercept three teammates before their Parallax shuttles leave. Each save stalls the next driver for six seconds. |
| 23 · The Keynote | Direct four live shots of the gold H-204 on the plaza runway, keeping its copy off the air: turn the tripod camera with A/D, arrows, stick or drag; run and block the copy out of the square; circle gold with a handheld camera; then hold E (A or ACT) while gold is alone and let go when the copy barges in. Your only backup tape (Space, gamepad X or TAPE) skips a shot and erases its latest miss, but scores the shot as its full time limit and airs both robots and yesterday’s date. Three misses drop the stream. |
| 24 · Term Sheet War | Pick a bigger cut or pay the team today, then run each bid across the lawn while the other side walks out. Time your crossings behind the lawyers, dodge their charges on the way back, then take the papers from Mei and chase down Series B or Apex to sign. |
| 25 · Return Offer | Outrun the robotaxi on Marine Drive, dance through its human check, return Asha’s laptop and ring the bell together. Both deals lead to free roam and replay. |

Existing Act I, Act II, Act III and Act IV saves continue at Missions 10, 14, 18 and 22 respectively; side gigs remain optional.

## Build and run

Use Node.js 24 and npm. Run these commands from the repository root. If you use nvm, run `nvm install` first.

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm start
```

Open http://localhost:3000 in a browser with WebGL 2. Use WASD or the arrow keys to move, Shift to sprint, X to walk and E to interact. Drag to look around, or use I and O to turn the camera and C to recenter. Press M for the map, J for the Campaign & SF Discovery Tracker, F to drive and B to change the camera. Career remains available from the pause menu.

In Photo Mode (P), use WASD or the arrow keys to pan and hold Shift with either to orbit. Drag to orbit, Shift-drag to pan, and scroll to zoom.

After failing a story mission, retry it and press E or Enter (A on a gamepad, ACT on touchscreens) when **Skip intro** appears. Ignore the prompt to watch the briefing again.

Press V (or use Weather under Controls in the pause menu) to cycle Golden Hour, Karl the Fog Roll-In, and Neon Dusk. The game remembers your selection; L still toggles dusk. To ride a cable car, use the map to travel to a line and board with E. On board, F switches between the cabin and running board, H rings the bell without changing your stop, and Space requests or cancels an automatic exit at the next stop.

While driving, use WASD or the arrow keys to steer and accelerate, Space to brake, and H to honk. Hold Space while turning for a handbrake slide. On touchscreens, the left stick steers and accelerates; drag on the right to look. With a standard gamepad, use the left stick to move or steer, RT/LT to accelerate or brake and reverse, the right stick to look, X to brake or jump, Y to enter or exit, B to change camera, A to interact, LB to honk, RB to sprint (or click the left stick once to keep running), and Start for the map. Hits and landings rumble the controller, or vibrate phones that support it.

Press T or tap **SF Tech Radio** while driving to tune in or switch off. Leaving the car switches the station off automatically.

In free roam, search the map for **AI Indie Film Premiere** to meet the Prompt Auteur outside the Castro Theatre. At **E-Scooter Slalom** on Valencia Street, press E to start, then sprint through the green markers in order. You have 20 seconds; your three fastest finishes are saved in this browser.

Free roam has its own cash, saved in this browser and separate from career earnings and verified scores. Reaching a new place on your own pays a finder’s fee, and timed routes pay more for faster finishes. Press Tab for the Founder Phone: **Rides** puts you on duty to drive passengers across the city, where time left and clean driving raise the tip, and **Garage** sells coupe paint and ride perks.

Open **Stunt Jumps** in the Tracker to fast travel to five SF hill approaches. Press F for a car and accelerate through the amber chevrons. Clear the landing without a collision to log your distance and raise your Virality Heat.

For development, run `npm run dev -- --port 5181 --strictPort`. Both Vite and the production build generate smaller mobile assets from the committed models and textures. The first run takes longer.

The Node server serves the game, the fundraising API and public receipt links at `/raise/:id`. Set `PORT` to change the port. Set `FUNDRAISE_DB` to choose a persistent SQLite file. The default is `~/.local/share/return-offer/raises.sqlite`. Use `FUNDRAISE_DB=:memory: npm start` for a temporary test database.

## Restart or erase gameplay history

Choose **Restart game…** at the top of the pause menu. This opens the options without changing your save.

- **Keyboard:** Esc or M → N → Enter.
- **Touch:** MENU → Restart game… → Restart game.
- **Gamepad:** Menu → Y → A. Use D-pad down to select **Erase history…** instead.

**Restart game** starts Mission 1 in a separate save, even without score verification. In **Career**, use **Return to original career** and **Resume run** to switch saves. Restarting mid-mission interrupts that attempt just like reloading. **Restart mission** (R) still retries only the current mission.

**Erase history… → Erase and restart** permanently removes every career, score run, recovery checkpoint and personal best for this site in the current browser profile. It also deletes campaigns and fundraising records linked to the current player cookie on the game server, so those receipt links stop working. Already shared signed score links are self-contained and remain valid. Settings, other sites and other browser profiles are untouched.

People sharing a browser profile share one player. Erasing requires a connection to the game server; the browser waits for confirmation before clearing its saves. Choose **Cancel** or press Escape to back out before confirming.

## Verified campaign finishes

Already have story progress? Open **Map → Career → Start verified run** while between missions. The game checks that verification is available, then starts Mission 1 in a separate save. Reloading keeps the selected save. Use **Career → Return to original career** to switch back, or **Resume run** there to reopen a saved run. On a controller, press Menu, use D-pad left/right for Career, then up/down to choose a save and A to confirm. Switching during a score run interrupts the current mission just like reloading. Previous clears and receipts stay with their original career and never count toward the new score.

Each first clear earns points based on active time, with 10 seconds added per error. The game divides 30 billion by 30 plus the adjusted seconds, then rounds to the nearest point (minimum one). A clean 60.000s earns 333,333,333 points; 60.001s earns 333,329,630. Scores depend only on the recorded clears, so ties are possible. The cash bonus still uses the previous rounding and payout rate.

The score also counts 15 side jobs: eight with characters and seven timed runs. The server replays the first finish of each one. Finishing all 15 adds 39,000,000,000 points, enough to beat any run that skipped one. You can play them before or after the last mission. Finishing more after it creates a new link with a higher score and the same run ID, and the earlier link keeps working. Restarting or leaving a side job partway keeps its time and adds an error.

Older saves use the recorded times and errors automatically. Previously shared links still show the original score. To share an older verified finish on the new scale, reopen **Career** and copy its link again. The run ID and finish date stay the same.

After a verified finish, choose **Share score** or open **Career** to view or copy the public link. Anyone with the full link can see the points, performance bonus, active time, errors, mission count, finish time and random run ID. It proves the game accepted that playthrough, not who played it or whether the inputs were automated. Local scores, incomplete saves and campaigns that lost verification cannot mint links.

The game server needs `SCORE_PRIVATE_KEY` (Ed25519 PKCS#8 DER, base64) and `SCORE_VIEWER_ORIGIN` (the public HTTPS origin, without a path). Configure the [separate read-only viewer](score-viewer/README.md) with the matching public key only. Keep the signing key in server secrets, never in Vite client variables or the viewer. Without both server settings, scoring still works locally. Keep the signing pair stable: changing the viewer's verification key invalidates old links.

Run `npm run build` before starting the Node server. Keep the resulting `.replay/` worker beside `dist/` and the game’s `public/city/` data. Use a single long-running server with persistent SQLite storage for `SCORE_DB` (default `~/.local/share/return-offer/scores.sqlite`) and `FUNDRAISE_DB`. An interrupted server or evicted live simulation may require restarting the current mission. Committed counters and first clears survive restarts; unfinished campaigns expire after 90 days of inactivity.

The worker keeps up to 64 live simulations. At capacity it asks new starts to retry (HTTP 429) rather than displacing active players. It can reclaim a slot after ten minutes without an upload. The displaced player keeps their time and errors, and that forced restart adds no error. Voluntarily restarting during play still costs an error.

### Separate scoring for a static game

Build `server/scorer.Dockerfile` from the repository root at the same revision as the game. Use one replica and a dedicated Railway volume, mounted at runtime (for example, `/data`). Do not supply another installation's signing key or database paths. Deploy a separate Node 24 viewer from `score-viewer/` with `SCORE_VIEWER_HOST=0.0.0.0`.

1. Set `SCORE_GAME_ORIGIN` and `SCORE_VIEWER_ORIGIN` to exact HTTPS origins without trailing slashes. If the same game is served on a second host, set `SCORE_GAME_ALIAS_ORIGIN` to that exact origin. Don't include redirect-only hosts. On a fresh volume the scorer creates its issuer under `public-scorer/`. Until pinned, `GET /api/scoring/status` returns 503 with the build, viewer origin and public key; play is disabled.
2. Check the build against the game and set that `SCORE_PUBLIC_KEY` on the scorer and its new viewer. A missing or mismatched issuer stops startup. Keep the volume: it also holds both SQLite databases.
3. For a limited rehearsal set `SCORE_AUDIENCE` to a space-delimited user-agent token of the form `AutomatedNonEntrant/<32 lowercase hex digits>` and `SCORE_TEST_UNTIL` to an ISO timestamp. This is a rollout filter, not player authentication. Mirror the filter at the proxy. Expiry stops play, not the service. Use `SCORE_AUDIENCE=public` only when opening to everyone.
4. Proxy the campaign, fundraising, history erase, scoring status and raise receipt paths separately on each game host. Require any supplied Origin to match the requested game host. Preserve Origin, replay headers and host-only cookies. Saves stay separate per browser origin. Check status on each host again after a restart. To roll back, remove the proxy routes and stop the scorer, keeping its volume and the independent viewer so existing links still work.

### Updating the game under open tabs

`npm run build` stamps the page with a hash of the replay worker, scoring rules and city data. Each upload names that build. If a gameplay update changes that build while a tab is open, the server commits nothing from the old page and the game offers a reload. Verified missions stay, and the current mission starts again with its time kept. A server restart within ten minutes of the last upload doesn’t count as an error. Changes to art, sound or menus alone keep the same build.

Players can choose **Keep playing** instead. The browser saves those clears, and after a reload the run replays them in order from the first one the server is missing. Later missions stay unlocked. Always build the page and worker together and restart the server afterwards; a page and worker from different builds can’t verify.

The browser submits ordered controls, not mission results. The worker replays the shared story at 60 ticks per second, with a server-clock budget, mission obstacles, dialogue gates and the owner's actual bid history. Only the server’s 25 first clears can issue a signed record. The private campaign handle in the save is not the public ID or proof. The game stores checkpoints, not the input tape.

For an isolated end-to-end check after building, run `npm run test:campaign -- verified --verify`. This starts the game and viewer on loopback with in-memory databases and a throwaway key pair. It plays at real-time pace, checks that the public link survives reload and practice, rejects edited links, and tests that rewinding a save cannot replace the record.

## Voice and dialogue

The game ships its ElevenLabs performances in `public/audio`. No speech service or API key is needed to play. Rhubarb mouth tracks in `src/visemes.json` use one character per 20 ms and supply subtitle timing even when audio is unavailable.

Group a setup and its replies in one `sound.say(...lines)` call. Each column of `src/retakes.ts` is one alternate exchange, with matching `-2.mp3` and `-3.mp3` takes. The game exhausts the choices before reshuffling and keeps the previous choice across retries. Mission cameras still see the original cue ID. Walk-up pitches introduce the product first, then shuffle the follow-ups. In Residence casts its exchange up front so the upcoming captions and single-line retries match the recording.

Keep the base cue when re-recording scripted lines. For scene-local dialogue, `spoken(speaker, text)` derives the cue from both fields, so edits need a new recording and track. Run `npm test -- tests/voice.test.ts` to check the local bank and retry behavior.

Published MP3 paths are immutable so open tabs keep their matching performances. If the sample's own URL is already in use, `--replace` writes a content-hashed filename and maps the sample to it in `src/voice-files.json`. When a new base cue keeps an existing alternate unchanged, map its new sample ID to the original file stem there and copy its mouth track.

### City sound, effects and music

`src/soundscape.ts` picks an ambience bed from the current district, fades in crickets at dusk and schedules passing sounds such as sirens and trolley buses. `Sound` mixes voice, music, world and effects on separate buses and lowers the others while someone speaks.

`scripts/soundscape.json` records the source, prompt or license of each built sound. With the source recordings in a local folder, `python3 scripts/soundscape.py /path/to/sources [name ...]` rebuilds them and the loop points in `src/loop-points.json`. It needs NumPy, SciPy and FFmpeg, and never uses the network.

### Author a voice line

`scripts/voice-cast.json` records the actual ElevenLabs voice IDs and library names for this pass, the model (`eleven_v4`), English, seed 488, stability 0.5, similarity boost 0.85 and the 44.1 kHz / 192 kbps source format. IDs, not library names, identify a voice. The settings were checked against the synthesis requests; a seed does not guarantee identical future provider output. The previous recordings’ cast is unknown.

Use the exact role name. `Stealth Founder` is the Twin Peaks tourist; `Demo Founder` is the South Park presenter. `chat0`–`chat9` follow the order of `overheard` in `src/street-banter.ts`. The manifest maps these aliases back to their in-game speaker names. Radio uses the bulletin’s kind. The podcast playback is an edit, not another actor.

The Python tool **does not access the network, use credentials or spend credits**. Without `--source` it only prints the cue, normalized text and request settings. ElevenLabs synthesis itself is hosted: for new words, obtain a dry MP3 separately through an approved production session. To repeat the local build exactly, keep the original dry exports outside the repository.

```sh
# Plan a scene-local cue, or an alternate of a known base cue.
python3 scripts/voice.py Priya "Meet Mei at the lab."
python3 scripts/voice.py Miles "Where do I sit?" --cue driver02 --take 2

# With a local dry export: audition the MP3 and inspect the track in shots/voices/.
python3 scripts/voice.py Priya "Meet Mei at the lab." --source /path/to/dry.mp3
# Install a new recording and its track. Only add --replace to replace a known voice.
python3 scripts/voice.py Priya "Meet Mei at the lab." --source /path/to/dry.mp3 --install
```

Planning needs Python 3.10+. Import also needs NumPy, FFmpeg with libmp3lame and [Rhubarb Lip Sync 1.14.0](https://github.com/DanielSWolf/rhubarb-lip-sync/releases/tag/v1.14.0) on PATH. It applies the voice mix, encodes mono MP3 and samples Rhubarb’s phonetic cues at 50 Hz. Individual mouth shapes can differ slightly from the original batched alignment. Update the subtitle and its paired takes in the game too, then run the voice tests. Never pass an already-mastered clip through the mix a second time.

In **In Residence** (mission 8), steer the boom with A/D, left/right arrows, a stick or a drag. Hold on Miles for “Our first customer is”, swing left to the coffee grinder for the name, then back to Toni. An unscored practice pass teaches those three moves first, and its tape waits for each one. No line starts until the mic is on its speaker. Missing a line retakes just that line.

`podcast20` and `podcast-cut` are protected from single-line installation. For a new answer, edit the **same** mastered performance, measure the new name boundaries, replace the name with a tone, and update both tracks and the pickup window in `src/podcast.ts` together. The current 960 Hz bleep runs from 1.23 to 2.52 seconds.

## Record gameplay

Install Google Chrome with WebGL 2 and H.264 encoding support. Put FFmpeg on your PATH. The recorder uses Playwright Core from `npm ci`. It uses the local Chrome debugging service on port 29229 when available. Otherwise it starts installed Chrome in headless mode. Set `CDP_URL` to select a running browser.

Keep `npm start` running on port 3000. In a second terminal, run one of these commands.

```sh
# Walk through the gate at Fort Point without the HUD.
npm run record -- ultracinemafortwalk_gate 60 1920 10.5 3000

# Chase the robotaxi with keyboard or emulated touch input.
npm run record -- opening 60 1920 60 3000
npm run record -- thumb 60 1920 60 3000

# Restart the waterfront mission twice and verify three different briefings.
npm run record -- retries-driver 24 1280 34 3000

# Slide the meeting bots into seats, bid and sign the verified seed round.
npm run record -- mission-pitch 24 1280 73 3000
# Solve the board using only its in-game hints.
npm run record -- hint-pitch 24 1280 110 3000

# Start chasing the whiteboard late, as a newcomer would, by keyboard or touch.
npm run record -- late-whiteboard 30 1280 40 3000
npm run record -- late_thumb-whiteboard 30 1280 40 3000

# Visit South Park and try both pop-up conversations.
npm run record -- southpark 60 1920 24 3000

# Catch the fourth Demo Day slide and its investor response.
npm run record -- arrdemo 30 1280 31 3000

# Ride the California cable car into dusk and ring its bell.
npm run record -- duskride-california 60 1920 15 3000

# Walk on Folsom Street and take a car out near the bike lane.
npm run record -- streetlife 60 1920 25 3000

# Record a hill launch, clean landing, and Tracker evidence (Vite dev server).
npm run record -- stunt 30 1280 8 5181

# Drive all five Lombard gates and check for collisions (Vite dev server).
npm run record -- lombardtrial 24 1440 20 5181

# Visit the Castro premiere and race the Valencia slalom.
npm run record -- castroslalom 30 1280 30 3000

# Allow for the longest voiced takes in each reel.
npm run record -- actii 30 1280 95 3000
npm run record -- mission-firsthire 30 1280 30 3000
npm run record -- mission-publicbeta 30 1280 32 3000
npm run record -- mission-boardbudget 30 1280 52 3000
# Hire for the short line first, keep the last credit and lose customers.
npm run record -- split-boardbudget 30 1280 52 3000
npm run record -- mission-incidentreview 30 1280 23 3000
npm run record -- safe-incidentreview 30 1280 26 3000
npm run record -- jam-incidentreview 30 1280 28 3000

# Record Act III gameplay with one named screenshot per mission.
npm run record -- actiii 30 1280 130 3000
npm run record -- mission-paidpilot 30 1280 23 3000
npm run record -- retry-paidpilot 30 1280 32 3000
npm run record -- mission-notafeature 30 1280 30 3000
npm run record -- relay-notafeature 30 1280 30 3000

# Mission 16: the same three phones, three different outcomes
npm run record -- mission-renewal 30 1280 28 3000
npm run record -- bridge-renewal 30 1280 25 3000
npm run record -- miss-renewal 30 1280 34 3000

# Record Act IV gameplay with one named screenshot per mission.
npm run record -- activ 30 1280 130 3000
npm run record -- buyer-runwayweather 30 1280 38 3000

# Record Act V finale gameplay with one named screenshot per mission.
npm run record -- actv 30 1280 145 3000

# The Keynote: cover a missed pickup shot or save the tape for dropoff.
npm run record -- cover-thekeynote 30 1280 40 3000
npm run record -- save-thekeynote 30 1280 40 3000

# Compare all four deals: each side, with either extension.
npm run record -- mission-termsheetwar 30 1280 80 3000
npm run record -- founder-termsheetwar 30 1280 80 3000
npm run record -- acquired-termsheetwar 30 1280 80 3000
npm run record -- acquiredteam-termsheetwar 30 1280 80 3000
npm run record -- mission-returnoffer 30 1280 43 3000
npm run record -- acquired-returnoffer 30 1280 43 3000

# Capture one draft JPEG per second and the audio track.
npm run record -- checkultracinemafortwalk_gate 15 832 10.5 3000
```

The arguments are scene, frames per second, width in pixels, duration in seconds and server port. The recorder advances the simulation one frame at a time. Each full capture writes `shots/<scene>/gameplay.mp4` with stereo game audio. It also saves stills, `video.h264` and `audio.f32`. A new capture of the same scene replaces those outputs.

If Chrome runs out of memory loading desktop assets, prefix the recorder or campaign command with `COMPACT_ASSETS=1`. It uses the existing mobile art and models without switching the viewport or input mode.

For a 1080p60 edit, install Python 3 and FFprobe. Use seconds for the start and end of each segment.

```sh
python3 scripts/cut.py gate-short ultracinemafortwalk_gate,0.4,2.8 ultracinemafortwalk_gate,6.7,10.3
```

The editor writes `shots/gate-short.mp4` and decodes the result to catch errors. The optional contact sheet and model comparison scripts also use Pillow and NumPy.

## Run gameplay tests

Keep the production server running for these tests. The first two commands test map travel and model loading in mobile and desktop browser layouts. The campaign test plays through all 25 story missions, retries the pitch and launch, opens the fundraising receipt in a second browser context, and checks that Act I, Act II, Act III and Act IV saves resume at Missions 10, 14, 18 and 22.

```sh
npm run test:smoke
npm run test:smoke -- desktop 3000 desktop steiner,hut,wharf,fort,obscura,steiner
npm run test:campaign
npm run test:campaign -- --branches
```

The branch check captures both sides of the renewal decision, defers shift coverage on each route and reloads the sprint before playing Runway Weather. It also tests the dispatch outage after a shift escort, then signs both deals and reloads each before ringing the bell. The screenshots go in `shots/branches`.

`npm run perf` measures cold load, frame pacing along three fixed routes, and memory. Compare builds on the same machine with no other game tab open. The phone profile emulates a touch screen, loads the compact assets and slows the CPU by `CPU_RATE` (4 by default).

```sh
npm run perf -- 3000 desktop
CPU_RATE=2 npm run perf -- 3000 phone
```

For walking routes, collision tests and screenshots, run the development server on port 5181. Run these commands in another terminal.

```sh
npm run probe -- fort/walk all 896
npm run probe -- wharfwalk all 896
npm run probe -- steiner-steps test 896
npm run probe -- cliff-scene test 896
npm run probe -- gate all 896
npm run probe -- fort/frames all 1280
npm run probe -- street-life all 896
npm run probe -- street-detail all 1152
# Save every frame of a matched walk (24 fps, three seconds per route).
npm run probe -- street-detail garden,pagoda,doors,landmark:frames 1440
TOUCH=1 HEIGHT=393 npm run probe -- resident initial,steiner,hut,wharf,fort 852
```

The probes load the development modules through Vite. See `scripts/probes/` for more cases. The individual mission tests in `scripts/` also use the development server on port 5181.
