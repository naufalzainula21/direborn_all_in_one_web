# Direborn team hub — project context for Claude Code

This file carries over everything from the claude.ai project "Direborn All in One Apps"
(as of 19 Dec 2026). Put it in the repo root so Claude Code reads it on every start.

- Repo: `naufalzainula21/direborn_all_in_one_web` (React + Vite, Cloudflare Worker + D1)
- Live site: https://direborn-all-in-one-web.naufalzainula21.workers.dev
- Owner: Naufal. Coach shares the admin login.
- Design mockup: https://claude.ai/artifact/XHsjqBApJFpbRKT4K3zBQB
- Local checkout: `C:\direborn\direborn_app\direborn_all_in_one_web` (work on `main`).

## Commands
- `npm run dev`: Vite dev server for the React app. `npm run dev:api`: Worker + D1 locally
  (`wrangler dev --port 8787`).
- `npm run build`: `tsc -b && vite build` into `dist/` (the Worker serves `dist/` as assets;
  `/api/*` goes to the Worker first). `npm run lint`: oxlint.
- Routes (`src/App.tsx`): `/`, `/results`, `/schedule`, `/circuit`, `/stats`, `/calendar`
  (admin), `/tournaments` (Choose tournaments, admin), `/tournaments/:id`, `/login`; anything
  else goes to `/`. `/draft/` is static, from `public/draft/`.

## Standing rules (from Naufal)
- Two kinds of people only: **visitor** (read-only, no login) and **admin** (one ID + password).
- **No emoji** anywhere in the app or in Google Calendar titles (1 Dec 2026).
- **The app is the source of truth; Google Calendar is a copy.** One-way sync, nothing read back.
- **Draft Simulator is open to everyone, no login, for now** (9 Dec 2026).
- Team uses **24-inch (1920 px) screens**: popups and wide views should use the space (14 Dec 2026).
- **Draft Simulator "Our data" is never changed or filled in by Claude** (14 Dec 2026).
- Tier 1 data = **Tier 1 tournaments only** (14 Dec 2026). EPL is its own choice next to it, never mixed in
  (25 Dec 2026).
- **Attending** tournaments is chosen by Naufal / coach only; Claude doesn't mark them.
- The old six-role / per-person-login plan (`role-based-app-spec`) is dropped. The
  `roles-and-logins` branch is unmerged and unused.

## Commit history (all on `main`)
Rebuild `8261122` (16 Nov); team calendar `3cc923a`, Google sync `3c25120`/`753b114`, new home
page `70ffca6` (28 Nov); tournaments `2ecb08e`, Choose tournaments / Attending `a7a997f`, no emoji
`7905b23`, schedule reset `d69464e`, Liquipedia-style table `d73ac97`, calendar bars/dots/month
cards `835517e`–`dba5bce`, one-way Google sync `d6d0a81`, free-plan limits fix `78f9348` (1 Dec);
Draft Simulator `aea3d16` (9 Dec); Draft top bar, /stats test page, DreamLeague S30 pro data
`a796c51`–`cc3f1a7` (10 Dec); EPL S21 schedule `8428f3e` (11 Dec); Results tournament picker +
EPL S19–S21 game data `a8df0d7`, large match popup `43f8c2c`, Draft History tab `dbdff8b`, ban
numbers + first/second pick `5b3ab9f`, every EPL S21 team + Team picker `85bbbf3` (14 Dec);
Draft tab / Pro data `bf4303c`, `1678364`, `ff0c851`, `ac6fd9a`, `3b49f3f`, `de07029`, `d95899a`,
`45f46ce`, `202b31f`, `6763f0f`; draft boards `513c169`, Play vs AI `30b7fc6`, Nemesis `0e36ade`;
Data switch moved to Heroes page `eb18f2b`, bar label under logo `acc7cef`, Saved drafts `2c8f1f1`, rename saved `d3915c5`,
Tier 1 bans after a pick `5a87ce9`, saved-draft summary card + phone fix `edb2ed1` (15 Dec).

## Visitor pages
- **Home**: next-match hero (Direborn vs opponent, WIB + SGT, Bo, live countdown, "Live now";
  falls back to latest result), stats strip (last-5 form, last-10 record, latest title typed by
  hand — currently "EPL SEA S19 Champions"; **S20 is newer and should replace it**), Coming up +
  Latest results cards, Road ahead (next 3 circuit steps).
- **Results** (`/results`): stats strip, Tournaments panel (one button per tournament: name,
  dates, series record, placing badge; chosen one has red border; choice in URL `?t=EPL%20S20`;
  default = newest with matches; swipeable row on phones). Match popup up to 1680 px wide: series
  facts, game tabs, per game result, kills, first blood, towers/barracks/Roshan, max leads,
  gold/XP lead graph (switch, hover), draft (24 picks/bans), both scoreboards.
- **Schedule** (`/schedule`): next match banner, Our tournaments cards, Other tournaments on the
  circuit table (admin only), upcoming matches by month, coming later, earlier tournaments.
- **Tournament page** (`/tournaments/:id`): status, "Direborn · Attending" badge, tier, dates,
  format, prize, location, link, W–L or placing, next-match strip, matches by stage.
- **Pro Circuit** (`/circuit`): Direborn's path, then 2026–27 calendar with filters
  (hand-written data in `src/data/upcoming.ts`).
- **Stats** (`/stats`, test): DreamLeague S30 hero/team/match stats
  (`public/data/stats/dreamleague-s30.json`, built by `scripts/stats/*.py`).
- **Draft** (`/draft/`): Draft Simulator, below.

## Tournaments
- Admin **Add tournament** (Schedule, Calendar or Choose tournaments page): name, attending
  switch, first/last day, tier, format, prize, where, link, notes, public switch, list of matches
  (stage, opponent or empty = TBD, date, time or TBD, Bo).
- Table format like Liquipedia "Upcoming": Tier | Tournament | Date | Prize pool | Location.
  Organisers as text badges (BLAST, PGL, DL, ESL, EPT, FIS, ENC, EPL, 1W, CLV), not logos.
- `tier`: Tier 1–4 or Qualifier (17 filled from published info 1 Dec; rest show a dash).
- Matches are ordinary match events with `tournament_id`, title = tournament name (auto-linked).
- `direborn_status`: `watching` = not attending, `registered` = attending, `playing` = attending
  with Direborn matches (automatic). Switch on `/tournaments`, tournament page, calendar day
  panel, or tournament form. Visitors only see attended ones (or with matches / placing).
- Google: attended = "Direborn · Name" in tomato, others plain "Name" in graphite; all-day
  multi-day events shown as free.

### Schedule reset (1 Dec 2026)
- Done once by `resetToPicture` in `worker/seed.ts` from the community calendar picture
  (@xnick123, 29 Nov). Backups: `events_backup_20261201`, `tournaments_backup_20261201` in D1.
- Deleted all events and tournaments except EPL SEA Season 21 and its matches; added the 39
  tournaments exactly as in the picture (ids `pic-…`, "??" dates as TBA ranges).
- "DreamLeague Season 31 Qualifiers" is attending.

## Team calendar (admin + coach, `/calendar`)
- Header: Choose tournaments, Add tournament, Add event.
- Month view (default): "Tournaments in <month>" cards; grid has only Direborn matches, scrims,
  practice, team events; tournament dots bottom-right of each day (red = attending, gold = other);
  clicking a day lists tournaments (with Attend switch) and events in side panel.
- "Show tournaments on calendar" switch (per browser): tournaments as bars (Direborn's first, up
  to 3 rows then "+n more"). Week view and List view (next 60 days).
- Event types: Match, Scrim, Practice, Team event; "Show on the public site" switch; optional
  duration; edit/delete.
- On load failure: retries twice quickly, then every 20 s, shows error + "Try again".

## Google Calendar sync (one-way)
- Calendar `faf8ba789b132009f296ca249ef7ffbda40e7c82e15e860d85d35a0bfee3a84c@group.calendar.google.com`
  (`GOOGLE_CALENDAR_ID` in `wrangler.jsonc`). Service account key in Cloudflare secret
  `GOOGLE_SERVICE_ACCOUNT`.
- App → Google on every add/edit/delete; failures retried by cron. `PULL_FROM_GOOGLE = false` in
  `worker/google.ts` (old pull code kept).
- Match titles in Google: "Tournament | vs Opponent"; app-only details in private extended properties.
- View-only `.ics` link exists for Apple/Outlook — don't also subscribe it in Google.

## Hosting limits (Cloudflare Workers free plan)
- ~50 DB calls and ~50 outgoing requests per request. Startup checks stored `schema_version`
  (`SCHEMA_VERSION` in `worker/index.ts`, now `'2026-12-11a'` — **bump it when schema or
  one-time data steps change**).
- Google sync batches: 8 deletes, 6 tournaments, 6 events per run; cron every minute.

## Admin
- `/login` with ID `admin` (secret `ADMIN_ID` can change it). Password = Cloudflare secret
  `ADMIN_PASSWORD`, else `TEAM_KEY` (currently only `TEAM_KEY` exists). `POST /api/login` gives a
  signed token; changes need `Authorization: Bearer <token>`.
- Other API routes (`worker/index.ts`): `/api/session`, `/api/events[/id]`,
  `/api/tournaments[/id]`, `/api/google` (status) and `/api/google/sync`, `/api/feed` (admin gets
  the `.ics` link), `/api/calendar.ics?k=<key>`, `/api/draft/*`.
- Claude desktop app is linked to Windows PC **pc-coachstream** (folder `C:\direborn\Draft_direborn`).

## Draft Simulator (`public/draft/`)
- Separate static app copied from `C:\direborn\Draft_direborn\draft-simulator`
  (index.html, config.js, assets/portraits.webp, assets/logo.png). Its `server.js` is not used.
- Tabs: `#heroes`, `#input` (counter / countered by / synergy / combo), `#draft`, `#intel`
  (second screen following live draft), `#history`.
- Top: main site top bar, then "Draft Simulator" bar (label left, lined up under the Direborn
  logo; tabs centred; sync status + light/dark button right).
- **Our data | Tier 1 | EPL** switch, tournament dropdown and (EPL only) team dropdown are in a "Data" options row at the top
  of the Heroes page (moved off the bar 15 Dec); the Tips sidebar has its own. Pro data never mixed
  into Our data. Samples < 6 games weighted down.
- Shared data: Worker routes `/api/draft/state`, `/heroes/{id}`, `/links/{id}`, `/saved/{id}`,
  `/draft[/{2|3}]` in `worker/draft.ts`; D1 table `draft_data` (kind = hero / link / draft / saved /
  rev), created on first use. DELETE only for links and saved.
- Pages poll every 3 s; `/state` uses ETag from `rev` → 304 when unchanged.
- No login: anyone can edit. To make admin-only later: check `authorized()` for PUT/DELETE in
  `handleDraft`, reply 401 (app shows read-only notice).

### Draft tab (`#draft`) — Captains Mode layout
- Three columns: Tips sidebar | hero wall | draft order.
- Title: "Waiting for side and pick to be set…" until Direborn side (Radiant/Dire) and First pick
  (Direborn/enemy) chosen (gold pulsing outline); then "Step N of 24 · <team> pick/ban".
- Hero wall: Strength | Agility, Intelligence | Universal; used heroes greyed.
- Right column: Radiant and Dire, 12 steps each (small = bans, big = picks). Verified on all 90 games:
  `CM_ORDER` = F b,b · S b,b · F b · S b,b · F p · S p · F b,b · S b · S p · F p,p · S p,p · F p · F b · S b · F b · S b · F p · S p (F = first-pick team).
- Heroes fill next step automatically. Click filled slot to swap; Esc cancels. Undo; Reset (keeps
  side, first pick, enemy name; "Sure?" confirm).
- Type anywhere to search; Enter places first match, Backspace edits, Esc clears.
- Draft state has `side` ("radiant"/"dire") and `first` ("us"/"them").

### Draft boards
- **Draft 1 | Draft 2 | Draft 3** on the same link (no per-person links). Browser remembers its
  board (`direborn-board`); same board = shared live. **Copy to Draft N** (confirm if not empty).
- Board 1 = `kind 'draft'`, id `''`; boards 2–3 = ids `'2'`, `'3'`; `PUT /api/draft/draft/{2|3}`;
  `/state` returns them in `drafts`.

### Saved drafts
- Draft tab **Save** stores a named copy of the board (or a Play vs AI result) as `kind 'saved'`,
  shared with the team; `/state` returns them in `saved`.
- Saved drafts list: load into Draft N, delete (click twice to confirm), rename (Rename button or
  click the name; Enter saves, Esc cancels). Each shows a match-summary card: per team name, side,
  1st pick, picks and bans with step numbers.

### Play vs AI
- Opponent quick buttons Team Liquid (44 games), Team Yandex (38), Team Nemesis (14); other 21
  Tier 1 teams in dropdown. Side Radiant/Dire/Random; first pick Direborn/opponent/coin flip.
- Private board "vs <team>" (not saved/shared); Copy to Draft 1–3 keeps result; "End simulation".
- AI moves after ~1–1.6 s. Pick score: team pick rate (+ early-pick rate for first two), win rate
  with own picks and vs Direborn's picks, Tier 1 win rate, open positions. Ban score: team ban rate
  (+ early-ban in phase 1), heroes good with Direborn's picks or vs AI's picks, contest rate.
  Picks among top 4 with randomness. Undo takes back AI moves + player's last move.
- Team profiles: `public/data/stats/teams-7-42.json` from
  `scripts/stats/build_teams.py <out> <label> <heroes.json> <match dirs…>` (teams with 8+ games).
  `config.js` → `teams`.

### Tips sidebar
- Sticky. Top: Our/Pro data switch + tournament dropdown, Pos 1–5 filter. Tabs
  **Pick | Ban | Heroes (count) | Tier 1** (remembered in `direborn-tiptab`).
- Pick/Ban: ranked suggestions with reasons; click places. Heroes: Our data = notes, counters,
  synergy; Pro data = picks, win %, contest %, main position. Tier 1: combination records per side,
  5 closest real lineups, "Those teams also picked (still open)".
- Pro data: "banned after" lists (what the other team bans once a hero is picked, in the chosen
  Tier 1 games) per hero, as expected enemy bans, and as answers to the enemy's picks. Also on hero
  pages. Stats files carry the pick/ban order for this (`build_stats.py`).
- Widths: 400 px at 1920; 330 px under 1600 px; under 1150 px tips go below; under 1000 px one column.
- Pro mode position tags (gold): every position with ≥ 25% of the hero's picks.

### History tab (`#history`, `#history-<match id>`)
- Team and Tournament pop-outs, then every game listed side by side (25 Dec 2026): chosen team's draft |
  opposing draft, grouped by series, winner's half green, picks and bans with step numbers.
- Pressing a game opens a popup (`#hDlg`; Previous / Next, arrow keys, Esc) with game tabs, picks (player, K/D/A) and bans with step numbers, 24-step order, side, First/Second pick,
  first ban, kills; most picked by / banned against. Shown from chosen team's side (red).
- Direborn = `/data/direborn-games.json` + league games not in it; others = league files only.
  Unfinished series "In progress". Read-only.
- League files in `config.js` → `leagues` (`/data/leagues/epl-s21.json`, `epl-s20.json`, `epl-s19.json`).

### EPL data (25 Dec 2026)
- `config.js` → `pro` entries with `epl: [league keys]` (S21, S20, S19, all). Worked out in the page by
  `buildEpl` from the `leagues` files, the same ones the History tab uses, so no separate stats file.
- Team filter: that team's picks, wins, own bans, and bans used against it. Pairs/matchups need 2+ games
  for one team, 3+ for all EPL. Choices kept in `direborn-pro` and `direborn-epl-team`.
- Hero wall greys out heroes the chosen team / season never picked or banned; role filter uses the
  positions actually played. Play vs AI always uses Tier 1 data.

### Pro data sets (`config.js` → `pro`, first = default; choice in `localStorage direborn-pro`)
- Patch 7.42 released 18 Nov 2026.
- `patch-7-42.json`: "Tier 1 7.42" = DreamLeague S30 + BLAST SLAM IX, 241 games (default)
- `dreamleague-s30.json`: 204 games, league 20635
- `blast-slam-9.json`: 37 games, league 20208
- EPL Masters 2026 (league 19944) dropped — not Tier 1.
- Build: `scripts/stats/fetch_matches.py <list.json> <dir>` then
  `build_stats.py <dir> heroes.json <list> <out>`; lists from OpenDota `/proMatches`. Combined
  file's `league` field set by hand.

## Match data from OpenDota
- Direborn team ID **10150434**. Free tier ~60 calls/min, 2,000/day, no key.
- EPL games are hidden from league/team lists (tier "excluded") but stored in full; found via
  players' practice-lobby history `/players/{id}/matches?lobby_type=1`, then opened by ID.
- EPL league IDs: 18865 (S16, S19 group 26–31 Oct) and 20277 (S19 playoffs, S20, S21) →
  tournaments told apart by **date range**.
- `scripts/results/build_games.py` (settings `scripts/results/sources.json`) →
  `public/data/direborn-games.json`; skips unfinished series; cache `/tmp/od-cache`; use `--days 30`
  (games older than that are kept as they are in the file).
- `scripts/results/build_league.py`: every team's games in one league (`--per-team`, `--seed`).
  EPL S21 run: `--key "EPL S21" --name "EPL SEA Season 21" --leagues 20277 --from 2026-12-07 --to 2026-12-31 --out public/data/leagues/epl-s21.json --seed 191597529,265416168`.
  S20: `--leagues 20277,18865 --from 2026-11-12 --to 2026-11-30`; S19: `--from 2026-10-19 --to 2026-11-08`.
- **Nightly run**: `.github/workflows/nightly-matches.yml` (00:07 WIB, or "Run workflow" on the GitHub
  Actions tab) runs `scripts/results/nightly.py` and commits changed `public/data` files to `main`, so
  `git pull` before local work. It never drops saved games and keeps the old file if a step fails.
  New season: add it to `tournaments` and `leagues` in `sources.json` and to `leagues`/`pro` in
  `public/draft/config.js`. Tier 1 stats files are not updated by it.
- On Windows set `PYTHONUTF8=1`. Games opened before OpenDota has parsed them have no positions: delete
  their `m_<id>.json` from the cache and run again.
- Both skip broken 0–0 kill lobby records (8 Dec Yangon vs Su4: OpenDota 2–0, Liquipedia 2–1).
- Game file: 101 games (S19 22, S20 23, S21 15, S16 16, qualifiers 30); extra fields `st`, `bo`,
  `fb`, `gl`/`xl`, `obj`; ~650 KB.
- Typed schedule entries hidden once same date + opponent arrives from game data (`teamKey` in
  `src/data/events.tsx` ignores "Team", "Esports", "Gaming").
- Player account IDs per S21 team: RyVex 104512126, 162274034, 196400041, 242835570, 349495318,
  377594124; Nemesis Academy 265416168, 881155636, 1004763817, 1063172115, 1079630693; Yangon
  160708663, 318286721, 360648679, 1125296112, 1129118044; Su4 135492698, 136177710, 141833801,
  247134320, 294387499; Resp 97822451, 137895298, 152095304, 165178538, 303615577, 1101855381;
  Cloud Rising 191597529, 307291170, 355409883, 373667079, 435460860; Execration 103045129,
  173378701, 337575662, 389022189, 399862798.
- Other APIs: STRATZ (free token, 10k/day, one fixed IP only); Steam Web API (free key,
  `GetLiveLeagueGames` for live draft); Liquipedia (1 req/2 s, parse 1/30 s, identifying
  User-Agent; gave 429 from cloud); PandaScore (schedules free, details paid). Dotabuff and
  Dota2ProTracker don't allow scraping.

## Data notes
- EPL SEA S19: champions, 3–0 vs Royal Bear (6 Nov). 2 Nov group vs ZENITH 2–0.
- EPL SEA S20 (12–28 Nov): champions, 3–1 vs RyVex in grand final, $5,000; group 6–1.
- EPL SEA S21 (7–27 Dec, playoffs from 24 Dec): 2–0 Resp (9 Dec), 2–0 Su4 (10 Dec), vs Yangon
  14 Dec 1–1 at 13:30 WIB (last known).
- Stand-in "SAWIT BOYZ" (331999484) for wota2 on 9–10 Dec; wota2 played DreamLeague S30 for RISE.

## Not built yet / known gaps
- Editing circuit events in the app.
- Live draft feed.
- Direborn page on /stats.
- **Bex & Bogg** (newest hero) missing from Draft Simulator hero list and portrait sprite.
- Home "latest title" should say EPL SEA S20 Champions (typed in `src/pages/Home.tsx`).
- Old code comments still say "two-way" Google sync (`worker/index.ts` header, `wrangler.jsonc`)
  and "every 5 minutes" (header); the code is one-way and the cron runs every minute.
