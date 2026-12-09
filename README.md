# Direborn Esport Division — Team hub

Public site for Direborn's Dota 2 division. Visitors (anyone with the link) see three sections: **Results**, **Schedule** and **Dota 2 Pro Circuit**. One admin signs in with an ID and password to add matches and enter results. It works on desktop and phone, and can be saved to the iPhone home screen from Safari.

**Stack:** React 19 + TypeScript + Vite for the app, a Cloudflare Worker for the API, and Cloudflare D1 (SQLite) for admin-added matches.

## Run locally

```bash
npm install
npm run dev      # app on http://localhost:5173 (calls /api on :8787)
npm run dev:api  # Worker + local D1 database on http://localhost:8787
npm run build    # production build into dist/
```

Run `npm run build` once before `npm run dev:api`; the Worker serves `dist/` too. Without the API running, the app falls back to sample data.

## Deploy to Cloudflare (Workers static assets)

The Worker is set up in the Cloudflare dashboard (Workers & Pages → connected to this repo):

- Build command: `npm run build`
- Deploy command: `npx wrangler deploy`
- Root directory: `/`

`wrangler.jsonc` sets up:

- `worker/index.ts` handles `/api/*`; everything else is the React app from `dist/` (unknown paths serve `index.html`).
- A D1 database bound as `DB` (name `direborn`). Wrangler creates it on the first deploy and reuses it after. The `events` table is created automatically on first use.

Every push to `main` redeploys automatically.

### Admin login

Set two secrets in the Cloudflare dashboard → the Worker → **Settings → Variables and Secrets**:

- `ADMIN_ID` (optional, defaults to `admin`)
- `ADMIN_PASSWORD`

If `ADMIN_PASSWORD` isn't set, the older `TEAM_KEY` secret is used as the password. Signing in at `/login` gives the browser a signed token that lasts 30 days. Without a valid token the API is read-only. For local testing put the two values in `.dev.vars`.

## API

| Method | Path | Body / notes |
|---|---|---|
| GET | `/api/events` | Optional `?from=YYYY-MM-DD&to=YYYY-MM-DD` |
| POST | `/api/events` | `{ type, date, time, title, detail, opponent?, status?, notes? }`; `type` is `tournament`, `scrim`, `practice` or `other`; `time` is `HH:MM` or `TBD` |
| PATCH | `/api/events/:id` | Any of `{ status, scoreUs, scoreThem, matchIds, notes }`; `null` clears. Used for scrim results |
| DELETE | `/api/events/:id` | |

| POST | `/api/login` | `{ id, password }` → `{ token, expires }` |
| GET | `/api/session` | `{ admin: true/false }` for the sent token |

POST, PATCH and DELETE on events need `Authorization: Bearer <token>`.

## Add to the iPhone home screen

Open the site in Safari → Share → **Add to Home Screen**. The app uses the Direborn logo as its icon and opens full screen without the Safari bar.

## Project layout

```
src/
  pages/Home.tsx           Visitor home: three cards (Results, Schedule, Pro Circuit)
  pages/Results.tsx        Results grouped by tournament (/results)
  pages/Schedule.tsx       Upcoming matches (/schedule)
  pages/Circuit.tsx        Direborn's path + season calendar (/circuit)
  pages/Login.tsx          Admin login (/login)
  lib/auth.tsx             Admin session (visitor vs admin)
  lib/board.ts             Shared results / upcoming logic
  lib/circuit.ts           Circuit helpers
  data/events.tsx          Events context: API + official matches, dialog state
  data/official.ts         Official matches as series (EPL S19 entered by hand)
  data/tournaments.ts      Tournament list and placements
  data/upcoming.ts         2026–27 circuit events
  components/events/       Add, details and result dialogs (admin controls hidden for visitors)
  components/tournaments/  Match popup and scoreboard
  components/layout/       Site header
  styles/                  tokens.css (palette), app.css
worker/index.ts            API Worker (D1), admin login, static assets
public/data/direborn-games.json  Official games from OpenDota (team 10150434)
```

## Palette

| Role | Hex |
|---|---|
| Dire red (primary) | `#D81F28` |
| Blood maroon | `#90262C` |
| Aegis gold | `#C29F42` |
| Gold text on white | `#8A6418` |
| Page background | `#F4F1EC` |
| Text | `#1A1416` |
| Muted text | `#6E635E` |

## Next steps

- Admin: edit an existing match, edit circuit events from the app
- Nightly sync: new official games from OpenDota

## Draft Simulator (`/draft/`)

A separate static app in `public/draft/` (hero knowledge base, counters/synergies input, live pick/ban board, Intel view).
It is linked as **Draft** in the site menu and is open to everyone, no login (for now).

- Team data is shared through the Worker at `/api/draft/*` (`worker/draft.ts`), stored in the D1 table `draft_data`
  (`kind` = hero / link / draft / rev). The table is created on first use.
- Pages poll `/api/draft/state` every 3 s; replies carry an ETag, so unchanged polls get a 304 (one tiny read).
- To make editing admin-only later, check `authorized(request, env)` for PUT/DELETE in `handleDraft` and reply 401;
  the app then shows a read-only notice.
- Hero list and portraits: see `HERO_DATA` in `public/draft/index.html` and `public/draft/assets/portraits.webp`.
