"""Build drafting profiles per team from fetched OpenDota match files, for the Draft Simulator's AI opponent.

Usage: python3 build_teams.py <out.json> <label> <heroes.json> <match dir> [<match dir> ...]
(heroes.json = OpenDota /api/heroes, for hero names.)
Match dirs are filled by fetch_matches.py. Teams with fewer than 8 games are left out.

Per team: games, wins, and how often it picked / banned each hero (OpenDota hero ids), split into
early bans (first ban phase), later bans, early picks (first two picks of the team) and later picks,
plus the positions each hero was played in (position_est).
"""
import collections, glob, json, os, sys

out, label, heroes_path, dirs = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
hero_names = {h["id"]: h["localized_name"] for h in json.load(open(heroes_path))}
T = collections.defaultdict(lambda: {"games": 0, "wins": 0, "first": 0, "picks": collections.Counter(), "bans": collections.Counter(),
                                     "earlyBans": collections.Counter(), "earlyPicks": collections.Counter(),
                                     "pos": collections.defaultdict(collections.Counter)})
first_t, last_t, n = None, None, 0
for d in dirs:
    for f in glob.glob(os.path.join(d, "*.json")):
        m = json.load(open(f))
        pb = sorted(m.get("picks_bans") or [], key=lambda x: x["order"])
        if len(pb) < 24:
            continue
        n += 1
        t = m["start_time"]
        first_t = t if first_t is None else min(first_t, t)
        last_t = t if last_t is None else max(last_t, t)
        names = {0: (m.get("radiant_team") or {}).get("name"), 1: (m.get("dire_team") or {}).get("name")}
        for side in (0, 1):
            name = names[side]
            if not name:
                continue
            p = T[name]
            p["games"] += 1
            p["wins"] += 1 if (m["radiant_win"] == (side == 0)) else 0
            p["first"] += 1 if pb[0]["team"] == side else 0
            own_picks = 0
            for x in pb:
                if x["team"] != side:
                    continue
                if x["is_pick"]:
                    p["picks"][x["hero_id"]] += 1
                    own_picks += 1
                    if own_picks <= 2:
                        p["earlyPicks"][x["hero_id"]] += 1
                else:
                    p["bans"][x["hero_id"]] += 1
                    if x["order"] < 7:
                        p["earlyBans"][x["hero_id"]] += 1
            for pl in m.get("players", []):
                if (pl.get("isRadiant") == (side == 0)) and pl.get("position_est"):
                    p["pos"][pl["hero_id"]][pl["position_est"]] += 1

teams = {}
for name, p in sorted(T.items(), key=lambda x: -x[1]["games"]):
    if p["games"] < 8:
        continue
    teams[name] = {"games": p["games"], "wins": p["wins"], "firstPick": p["first"],
                   "picks": dict(p["picks"].most_common()), "bans": dict(p["bans"].most_common()),
                   "earlyBans": dict(p["earlyBans"].most_common()), "earlyPicks": dict(p["earlyPicks"].most_common()),
                   "pos": {h: dict(c) for h, c in p["pos"].items()}}
json.dump({"label": label, "heroes": hero_names, "games": n, "first": first_t, "last": last_t, "teams": teams}, open(out, "w"), separators=(",", ":"))
print(n, "games,", len(teams), "teams:", ", ".join(f"{k} ({v['games']})" for k, v in teams.items()))
