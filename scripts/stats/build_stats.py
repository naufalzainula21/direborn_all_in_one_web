"""Turn one league's OpenDota match files into a compact stats JSON for the site.

Usage: python3 build_stats.py <matches_dir> <heroes.json> <league_matches.json> <out.json>
"""
import collections
import glob
import json
import sys

mdir, heroes_path, list_path, out = sys.argv[1:5]
matches = [json.load(open(f)) for f in glob.glob(f"{mdir}/*.json")]
matches.sort(key=lambda m: m["start_time"])
heroes = {h["id"]: h for h in json.load(open(heroes_path))}

ATTR = {"str": "Strength", "agi": "Agility", "int": "Intelligence", "all": "Universal"}


def team_name(m, radiant):
    t = m.get("radiant_team" if radiant else "dire_team") or {}
    return t.get("name") or m.get("radiant_name" if radiant else "dire_name") or "Unknown"


hs = collections.defaultdict(lambda: {
    "picks": 0, "wins": 0, "bans": 0, "rad_picks": 0, "rad_wins": 0, "dire_picks": 0, "dire_wins": 0,
    "first_picks": 0, "first_bans": 0, "pos": collections.Counter(), "pos_wins": collections.Counter(),
    "k": 0, "d": 0, "a": 0, "gpm": 0, "xpm": 0, "dur": 0, "teams": collections.Counter(),
})
teams = collections.defaultdict(lambda: {"games": 0, "wins": 0, "heroes": collections.Counter(), "hero_wins": collections.Counter(), "bans": collections.Counter(), "rad_games": 0, "rad_wins": 0, "dur": 0})
pairs = collections.defaultdict(lambda: [0, 0])      # same team: games, wins
vs = collections.defaultdict(lambda: [0, 0])         # (a, b): games a faced b, a's wins
games = []
radiant_wins = 0
total_dur = 0

for m in matches:
    rw = m["radiant_win"]
    radiant_wins += rw
    total_dur += m["duration"]
    names = {True: team_name(m, True), False: team_name(m, False)}
    for side in (True, False):
        t = teams[names[side]]
        t["games"] += 1
        t["dur"] += m["duration"]
        won = rw == side
        t["wins"] += won
        if side:
            t["rad_games"] += 1
            t["rad_wins"] += won
    pb = sorted(m.get("picks_bans") or [], key=lambda x: x["order"])
    first_pick = next((x for x in pb if x["is_pick"]), None)
    first_ban = next((x for x in pb if not x["is_pick"]), None)
    if first_pick:
        hs[first_pick["hero_id"]]["first_picks"] += 1
    if first_ban:
        hs[first_ban["hero_id"]]["first_bans"] += 1
    for x in pb:
        if not x["is_pick"]:
            hs[x["hero_id"]]["bans"] += 1
            # team 0 = radiant in OpenDota picks_bans
            teams[names[x["team"] == 0]]["bans"][x["hero_id"]] += 1
    side_heroes = {True: [], False: []}
    for p in m["players"]:
        hid, rad = p["hero_id"], p["isRadiant"]
        won = rw == rad
        h = hs[hid]
        h["picks"] += 1
        h["wins"] += won
        h["rad_picks" if rad else "dire_picks"] += 1
        h["rad_wins" if rad else "dire_wins"] += won
        pos = p.get("position_est")
        if pos:
            h["pos"][pos] += 1
            h["pos_wins"][pos] += won
        h["k"] += p["kills"]; h["d"] += p["deaths"]; h["a"] += p["assists"]
        h["gpm"] += p["gold_per_min"]; h["xpm"] += p["xp_per_min"]; h["dur"] += m["duration"]
        h["teams"][names[rad]] += 1
        t = teams[names[rad]]
        t["heroes"][hid] += 1
        t["hero_wins"][hid] += won
        side_heroes[rad].append(hid)
    for rad in (True, False):
        won = rw == rad
        hh = sorted(side_heroes[rad])
        for i in range(len(hh)):
            for j in range(i + 1, len(hh)):
                pairs[(hh[i], hh[j])][0] += 1
                pairs[(hh[i], hh[j])][1] += won
            for e in side_heroes[not rad]:
                vs[(hh[i], e)][0] += 1
                vs[(hh[i], e)][1] += won
    games.append({
        "id": m["match_id"], "t": m["start_time"], "dur": m["duration"],
        "r": names[True], "d": names[False], "rw": rw,
        "rs": m["radiant_score"], "ds": m["dire_score"], "series": m.get("series_id"),
        "rh": [p["hero_id"] for p in m["players"] if p["isRadiant"]],
        "dh": [p["hero_id"] for p in m["players"] if not p["isRadiant"]],
        # full Captains Mode order: [hero id, 1 = pick / 0 = ban, 0 = Radiant / 1 = Dire]
        "pb": [[x["hero_id"], 1 if x["is_pick"] else 0, x["team"]] for x in sorted(m.get("picks_bans") or [], key=lambda x: x["order"])],
    })

n = len(matches)
hero_rows = []
for hid, h in heroes.items():
    s = hs.get(hid)
    if not s:
        hero_rows.append({"id": hid, "name": h["localized_name"], "attr": h["primary_attr"], "picks": 0, "bans": 0, "wins": 0})
        continue
    p = s["picks"] or 1
    pos = [{"pos": k, "games": v, "wins": s["pos_wins"][k]} for k, v in s["pos"].most_common()]
    hero_rows.append({
        "id": hid, "name": h["localized_name"], "attr": h["primary_attr"],
        "picks": s["picks"], "wins": s["wins"], "bans": s["bans"],
        "radPicks": s["rad_picks"], "radWins": s["rad_wins"], "direPicks": s["dire_picks"], "direWins": s["dire_wins"],
        "firstPicks": s["first_picks"], "firstBans": s["first_bans"], "pos": pos,
        "kda": [round(s["k"] / p, 1), round(s["d"] / p, 1), round(s["a"] / p, 1)],
        "gpm": round(s["gpm"] / p), "xpm": round(s["xpm"] / p),
        "teams": [[k, v] for k, v in s["teams"].most_common(5)],
    })

team_rows = []
for name, t in teams.items():
    top = [{"id": h, "games": g, "wins": t["hero_wins"][h]} for h, g in t["heroes"].most_common(8)]
    team_rows.append({"name": name, "games": t["games"], "wins": t["wins"], "radGames": t["rad_games"], "radWins": t["rad_wins"],
                      "avgDur": round(t["dur"] / t["games"]), "heroes": top,
                      "bans": [[h, c] for h, c in t["bans"].most_common(6)]})
team_rows.sort(key=lambda r: (-r["games"], -r["wins"]))

pair_rows = [{"a": a, "b": b, "games": g, "wins": w} for (a, b), (g, w) in pairs.items() if g >= 3]
pair_rows.sort(key=lambda r: (-r["games"], -r["wins"]))
vs_rows = [{"a": a, "b": b, "games": g, "wins": w} for (a, b), (g, w) in vs.items() if g >= 3]

league = matches[0].get("league") or {}
out_data = {
    "league": {"id": league.get("leagueid"), "name": league.get("name"), "tier": league.get("tier")},
    "source": "OpenDota",
    "builtAt": __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat(timespec="seconds"),
    "patch": collections.Counter(m.get("patch") for m in matches).most_common(1)[0][0],
    "games": n, "first": matches[0]["start_time"], "last": matches[-1]["start_time"],
    "radiantWins": radiant_wins, "avgDur": round(total_dur / n),
    "heroes": hero_rows, "teams": team_rows, "pairs": pair_rows[:200], "matchups": vs_rows, "matches": games,
}
json.dump(out_data, open(out, "w"), separators=(",", ":"))
print(n, "games,", len([h for h in hero_rows if h["picks"] or h["bans"]]), "heroes contested,", len(team_rows), "teams")
