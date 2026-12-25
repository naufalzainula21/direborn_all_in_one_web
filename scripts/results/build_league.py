"""Collect every game of one league (all teams), e.g. EPL SEA Season 21, from OpenDota.

EPL is hidden from OpenDota's league lists, so games are found through the
players: start from Direborn's games in the league, take every opponent's
players, read their recent practice-lobby games, open each one and keep the
games of this league. New teams found that way add their players too.

Usage:
  python3 scripts/results/build_league.py --key "EPL S21" --name "EPL SEA Season 21" \
      --leagues 20277 --from 2026-12-07 --to 2026-12-31 --out public/data/leagues/epl-s21.json
Writes a team-neutral file: each game has both teams, both scoreboards and the draft.
"""
import argparse, datetime, json, os, sys, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = json.load(open(os.path.join(os.path.dirname(__file__), 'sources.json')))
API = 'https://api.opendota.com/api'

ap = argparse.ArgumentParser()
ap.add_argument('--key', required=True)
ap.add_argument('--name', required=True)
ap.add_argument('--leagues', required=True, help='comma-separated OpenDota league ids')
ap.add_argument('--from', dest='frm', required=True)
ap.add_argument('--to', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--per-team', type=int, default=2, help='players per team whose history is read')
ap.add_argument('--seed', default='', help='extra account ids to start from (teams not linked yet), comma-separated')
ap.add_argument('--cache', default='/tmp/od-cache')
args = ap.parse_args()
LEAGUES = {int(x) for x in args.leagues.split(',')}
os.makedirs(args.cache, exist_ok=True)

_last = [0.0]
calls = [0]
def get(path, cache_name=None):
    if cache_name and os.path.exists(os.path.join(args.cache, cache_name)):
        return json.load(open(os.path.join(args.cache, cache_name)))
    for attempt in range(4):
        wait = 1.1 - (time.time() - _last[0])
        if wait > 0: time.sleep(wait)
        _last[0] = time.time(); calls[0] += 1
        try:
            req = urllib.request.Request(API + path, headers={'User-Agent': 'DirebornTeamHub/1.0'})
            data = json.load(urllib.request.urlopen(req, timeout=60))
            if cache_name: json.dump(data, open(os.path.join(args.cache, cache_name), 'w'))
            return data
        except Exception as e:
            print(f'  retry {path}: {e}', file=sys.stderr); time.sleep(5 * (attempt + 1))
    raise SystemExit(f'Failed: {path}')

def wib_day(t): return datetime.datetime.fromtimestamp(t + 7 * 3600, datetime.UTC).strftime('%Y-%m-%d')
start = datetime.datetime.fromisoformat(args.frm).replace(tzinfo=datetime.UTC).timestamp() - 7 * 3600
end = datetime.datetime.fromisoformat(args.to).replace(tzinfo=datetime.UTC).timestamp() + 17 * 3600  # end of the last day, WIB
days = max(1, int((time.time() - start) / 86400) + 1)
in_league = lambda d: d.get('leagueid') in LEAGUES and args.frm <= wib_day(d['start_time']) <= args.to

heroes = get('/constants/heroes', 'c_heroes.json')
HERO = {h['id']: (h['localized_name'], h['name'].replace('npc_dota_hero_', '')) for h in heroes.values()}
item_ids = get('/constants/item_ids', 'c_item_ids.json'); items = get('/constants/items', 'c_items.json')
def item(i):
    k = item_ids.get(str(i)) if i else None
    return {'n': (items.get(k) or {}).get('dname') or k, 'k': k} if k else None
NAMES = {int(k): v for k, v in SRC['players'].items()}

games, team_players, read = {}, {}, set()
def take(d):
    """Keep a league game and note each side's players."""
    if d['match_id'] in games or not in_league(d): return
    if d['radiant_score'] + d['dire_score'] == 0: return  # broken lobby record (no kills at all), not a real game
    games[d['match_id']] = d
    for p in d['players']:
        t = d.get('radiant_name') if p['player_slot'] < 128 else d.get('dire_name')
        if t and p.get('account_id'): team_players.setdefault(t, []).append(p['account_id'])

# seed: Direborn's players plus any extra accounts
for acc in list(NAMES)[:2] + [int(x) for x in args.seed.split(',') if x.strip()]:
    for m in get(f'/players/{acc}/matches?date={days}&lobby_type=1&significant=0'):
        if start <= m['start_time'] < end: take(get(f"/matches/{m['match_id']}", f"m_{m['match_id']}.json"))
    read.add(acc)
while True:
    todo = []
    for t, accs in team_players.items():
        common = sorted(set(accs), key=lambda a: -accs.count(a))  # regulars first
        done = [a for a in common if a in read]
        todo += [a for a in common if a not in read][:max(0, args.per_team - len(done))]
    if not todo: break
    for acc in todo:
        read.add(acc)
        for m in get(f'/players/{acc}/matches?date={days}&lobby_type=1&significant=0'):
            if start <= m['start_time'] < end and m['match_id'] not in games:
                take(get(f"/matches/{m['match_id']}", f"m_{m['match_id']}.json"))
    print(f'  {len(games)} games, {len(team_players)} teams, {calls[0]} calls so far')

def side(d, rad):
    ps = [p for p in d['players'] if (p['player_slot'] < 128) == rad]
    return [{
        'n': NAMES.get(p.get('account_id')) or p.get('name') or p.get('personaname') or 'Unknown',
        'h': HERO.get(p['hero_id'], ('?', ''))[0], 'hk': HERO.get(p['hero_id'], ('?', ''))[1], 'lv': p.get('level') or 0,
        'k': p.get('kills') or 0, 'd': p.get('deaths') or 0, 'a': p.get('assists') or 0, 'nw': p.get('net_worth') or 0,
        'lh': p.get('last_hits') or 0, 'dn': p.get('denies') or 0, 'gpm': p.get('gold_per_min') or 0, 'xpm': p.get('xp_per_min') or 0,
        'hd': p.get('hero_damage') or 0, 'hh': p.get('hero_healing') or 0, 'td': p.get('tower_damage') or 0,
        'obs': p.get('obs_placed'), 'sen': p.get('sen_placed'), 'pos': p.get('position_est'),
        'it': [x for x in (item(p.get(f'item_{i}')) for i in range(6)) if x], 'nt': item(p.get('item_neutral')),
    } for p in ps]

# One name per team: teams are matched by OpenDota team id (names vary, e.g. "CloudRising").
from collections import Counter
seen = {}
for d in games.values():
    for tid, n in ((d.get('radiant_team_id'), d.get('radiant_name')), (d.get('dire_team_id'), d.get('dire_name'))):
        if tid and n: seen.setdefault(tid, Counter())[n] += 1
TEAM = {tid: c.most_common(1)[0][0] for tid, c in seen.items()}
TEAM[SRC['team_id']] = 'Direborn'
# Same team under two ids or spellings ("CloudRising" / "Cloud Rising"): keep the spelling with spaces.
squash = lambda n: ''.join(ch for ch in n.lower() if ch.isalnum())
best = {}
for n in TEAM.values():
    k = squash(n)
    if k not in best or n.count(' ') > best[k].count(' '): best[k] = n
tname = lambda tid, n: best.get(squash(TEAM.get(tid) or n), TEAM.get(tid) or n)

out = []
for d in sorted(games.values(), key=lambda d: d['start_time']):
    out.append({
        'id': d['match_id'], 't': d['start_time'], 'dur': d['duration'],
        'rad': tname(d.get('radiant_team_id'), d.get('radiant_name') or 'Radiant'),
        'dire': tname(d.get('dire_team_id'), d.get('dire_name') or 'Dire'),
        'rw': d['radiant_win'], 'ks': [d['radiant_score'], d['dire_score']],
        'bo': {0: 1, 1: 3, 2: 5}.get(d.get('series_type')),
        'pb': [{'o': x['order'], 'p': x['is_pick'], 'r': x['team'] == 0,
                'h': HERO.get(x['hero_id'], ('?', ''))[0], 'hk': HERO.get(x['hero_id'], ('?', ''))[1]} for x in d.get('picks_bans') or []],
        'rp': side(d, True), 'dp': side(d, False),
    })
os.makedirs(os.path.dirname(os.path.join(ROOT, args.out)), exist_ok=True)
# Team tag and logo (Steam CDN link from OpenDota). A team's logo link can go dead
# when it changes its logo, so every link seen for it (this league first, then other
# cached games, newest first) is tried and the first that loads is kept.
import glob
cands, info = {}, {}
def note(d, newest_first_rank):
    for side in ('radiant', 'dire'):
        t = (d or {}).get(f'{side}_team') or {}
        n = tname(d.get(f'{side}_team_id'), d.get(f'{side}_name') or t.get('name') or '')
        if not n: continue
        if t.get('tag', '').strip(): info.setdefault(n, {}).setdefault('tag', t['tag'].strip())
        if t.get('logo_url'): cands.setdefault(n, []).append((newest_first_rank, -d.get('start_time', 0), t['logo_url']))
for d in games.values(): note(d, 0)
names = {squash(n) for n in TEAM.values()} | {squash(g['rad']) for g in out} | {squash(g['dire']) for g in out}
for f in glob.glob(os.path.join(args.cache, 'm_*.json')):
    try: d = json.load(open(f))
    except Exception: continue
    if not isinstance(d, dict) or d.get('match_id') in games: continue
    if squash(d.get('radiant_name') or '') in names or squash(d.get('dire_name') or '') in names: note(d, 1)
def loads(u):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, method='HEAD', headers={'User-Agent': 'DirebornTeamHub/1.0'}), timeout=20)
        return r.status == 200
    except Exception: return False
for n in {g['rad'] for g in out} | {g['dire'] for g in out}:
    info.setdefault(n, {})
    for _, _, u in sorted(set(cands.get(n, []))):
        if loads(u): info[n]['logo'] = u; break
    print(f"  logo {'ok  ' if info[n].get('logo') else 'none'} {n}")
json.dump({'key': args.key, 'name': args.name, 'updated': int(time.time()), 'teams': {k: v for k, v in info.items() if k in {g['rad'] for g in out} | {g['dire'] for g in out}}, 'games': out},
          open(os.path.join(ROOT, args.out), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
c = Counter(); [c.update([g['rad'], g['dire']]) for g in out]
print(len(out), 'games ->', args.out, f'({calls[0]} OpenDota calls)')
for t, n in c.most_common(): print(f'  {n:3d}  {t}')
