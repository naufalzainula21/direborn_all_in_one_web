"""Build public/data/direborn-games.json from OpenDota: every official Direborn game.

Finds games two ways, because some leagues (EPL) are hidden from OpenDota's
team and league lists but are still stored in full:
  1. the team's match list (/teams/{id}/matches)
  2. each player's recent practice-lobby games (/players/{id}/matches)
Then opens every game (/matches/{id}) and keeps those that belong to a
tournament in sources.json. Only finished series are written, so a series that
is still being played shows up once it ends.

Usage:  python3 scripts/results/build_games.py [--days 400] [--cache /tmp/od-cache]
Free OpenDota limits: ~60 calls a minute, 2,000 a day. Opened games are cached.
"""
import argparse, datetime, json, os, sys, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = json.load(open(os.path.join(os.path.dirname(__file__), 'sources.json')))
OUT = os.path.join(ROOT, 'public', 'data', 'direborn-games.json')
API = 'https://api.opendota.com/api'

ap = argparse.ArgumentParser()
ap.add_argument('--days', type=int, default=400)
ap.add_argument('--cache', default='/tmp/od-cache')
args = ap.parse_args()
os.makedirs(args.cache, exist_ok=True)

_last = [0.0]
def get(path, cache_name=None):
    if cache_name:
        p = os.path.join(args.cache, cache_name)
        if os.path.exists(p):
            return json.load(open(p))
    for attempt in range(4):
        wait = 1.1 - (time.time() - _last[0])
        if wait > 0: time.sleep(wait)
        _last[0] = time.time()
        try:
            req = urllib.request.Request(API + path, headers={'User-Agent': 'DirebornTeamHub/1.0'})
            data = json.load(urllib.request.urlopen(req, timeout=60))
            if cache_name:
                json.dump(data, open(os.path.join(args.cache, cache_name), 'w'))
            return data
        except Exception as e:  # rate limit or network: back off and retry
            print(f'  retry {path}: {e}', file=sys.stderr); time.sleep(5 * (attempt + 1))
    raise SystemExit(f'Failed: {path}')

TEAM = SRC['team_id']
PLAYERS = {int(k): v for k, v in SRC['players'].items()}
NAMES = {n.lower() for n in SRC['team_names']}

# ---- constants ----
heroes = get('/constants/heroes', 'c_heroes.json')
HERO = {h['id']: (h['localized_name'], h['name'].replace('npc_dota_hero_', '')) for h in heroes.values()}
item_ids = get('/constants/item_ids', 'c_item_ids.json')
items = get('/constants/items', 'c_items.json')
def item(i):
    if not i: return None
    k = item_ids.get(str(i))
    if not k: return None
    return {'n': (items.get(k) or {}).get('dname') or k.replace('_', ' ').title(), 'k': k}

# ---- 1. find candidate games ----
since = time.time() - args.days * 86400
ids = set()
for m in get(f'/teams/{TEAM}/matches'):
    if m['start_time'] >= since: ids.add(m['match_id'])
for acc in PLAYERS:
    # Practice lobbies (league games are lobbies too). The list doesn't say which
    # league a game is in, so each one is opened below and checked.
    for m in get(f'/players/{acc}/matches?date={args.days}&lobby_type=1&significant=0'):
        ids.add(m['match_id'])
print(len(ids), 'candidate games')

# ---- 2. open each game, keep official Direborn games ----
def wib_day(t):
    return datetime.datetime.fromtimestamp(t + 7 * 3600, datetime.UTC).strftime('%Y-%m-%d')

def tournament_for(d):
    day, lid = wib_day(d['start_time']), d.get('leagueid')
    lname = ((d.get('league') or {}).get('name') or '').strip()
    for t in SRC['tournaments']:
        if not (t['from'] <= day <= t['to']): continue
        if t['leagues'] and lid in t['leagues']: return t
        if not t['leagues'] and lname == t['key'].strip(): return t
    return None

def stage_for(t, day):
    st = None
    for first, label in t.get('stages', []):
        if day >= first: st = label
    return st

def line(p):
    acc = p.get('account_id')
    hn, hk = HERO.get(p['hero_id'], (f"Hero {p['hero_id']}", ''))
    return {
        'n': PLAYERS.get(acc) or p.get('name') or p.get('personaname') or 'Unknown',
        'h': hn, 'hk': hk, 'lv': p.get('level') or 0,
        'k': p.get('kills') or 0, 'd': p.get('deaths') or 0, 'a': p.get('assists') or 0,
        'nw': p.get('net_worth') or 0, 'lh': p.get('last_hits') or 0, 'dn': p.get('denies') or 0,
        'gpm': p.get('gold_per_min') or 0, 'xpm': p.get('xp_per_min') or 0,
        'hd': p.get('hero_damage') or 0, 'hh': p.get('hero_healing') or 0, 'td': p.get('tower_damage') or 0,
        'obs': p.get('obs_placed'), 'sen': p.get('sen_placed'),
        'it': [x for x in (item(p.get(f'item_{i}')) for i in range(6)) if x],
        'nt': item(p.get('item_neutral')),
    }

games = []
for mid in sorted(ids):
    d = get(f'/matches/{mid}', f'm_{mid}.json')
    if not d or 'players' not in d: continue
    t = tournament_for(d)
    if not t: continue
    if d['radiant_score'] + d['dire_score'] == 0: continue  # broken lobby record (no kills at all), not a real game
    rn, dn = (d.get('radiant_name') or '').lower(), (d.get('dire_name') or '').lower()
    if d.get('radiant_team_id') == TEAM or rn in NAMES: rad = True
    elif d.get('dire_team_id') == TEAM or dn in NAMES: rad = False
    else:  # untagged lobby: the side with more of our players
        r = sum(1 for p in d['players'] if p.get('account_id') in PLAYERS and p['player_slot'] < 128)
        di = sum(1 for p in d['players'] if p.get('account_id') in PLAYERS and p['player_slot'] >= 128)
        if max(r, di) < 3: continue
        rad = r > di
    us_p = [p for p in d['players'] if (p['player_slot'] < 128) == rad]
    them_p = [p for p in d['players'] if (p['player_slot'] < 128) != rad]
    sgn = 1 if rad else -1
    objs = []
    for o in d.get('objectives') or []:
        ty, tm = o.get('type'), o.get('time', 0)
        if ty == 'building_kill' and o.get('key'):
            k = o['key']
            radiant_building = 'goodguys' in k
            kind = 'barracks' if 'rax' in k else 'tower' if 'tower' in k else 'fort' if 'fort' in k else None
            if kind: objs.append({'t': tm, 'k': kind, 'us': radiant_building != rad})
        elif ty == 'CHAT_MESSAGE_ROSHAN_KILL':
            objs.append({'t': tm, 'k': 'roshan', 'us': (o.get('team') == 2) == rad})
    day = wib_day(d['start_time'])
    games.append({
        'id': mid, 't': d['start_time'], 'lg': t['key'],
        'opp': (d.get('dire_name') if rad else d.get('radiant_name')) or 'Unknown team',
        'w': d['radiant_win'] == rad, 'side': 'Radiant' if rad else 'Dire', 'dur': d['duration'],
        'ks': [d['radiant_score'], d['dire_score']] if rad else [d['dire_score'], d['radiant_score']],
        'us': [line(p) for p in us_p], 'them': [line(p) for p in them_p],
        'pb': [{'o': x['order'], 'p': x['is_pick'], 'us': (x['team'] == 0) == rad,
                'h': HERO.get(x['hero_id'], ('?', ''))[0], 'hk': HERO.get(x['hero_id'], ('?', ''))[1]}
               for x in d.get('picks_bans') or []],
        'st': stage_for(t, day),
        'bo': {0: 1, 1: 3, 2: 5}.get(d.get('series_type')),
        'sid': d.get('series_id') or None,
        'fb': d.get('first_blood_time'),
        'gl': [sgn * v for v in d['radiant_gold_adv']] if d.get('radiant_gold_adv') else None,
        'xl': [sgn * v for v in d['radiant_xp_adv']] if d.get('radiant_xp_adv') else None,
        'obj': objs or None,
    })

# ---- 3. drop series that aren't finished yet ----
games.sort(key=lambda g: g['t'])
series, out = [], []
for g in games:
    last = series[-1] if series else None
    if last and last[-1]['lg'] == g['lg'] and last[-1]['opp'] == g['opp'] and g['t'] - last[-1]['t'] < 4 * 3600: last.append(g)
    else: series.append([g])
for s in series:
    bo = s[0].get('bo') or 3
    w = sum(1 for g in s if g['w']); need = bo // 2 + 1
    ended = w >= need or len(s) - w >= need or bo == 1
    if not ended and time.time() - s[-1]['t'] < 12 * 3600:
        print('  skip unfinished series:', s[0]['lg'], 'vs', s[0]['opp'], f'{w}-{len(s) - w}')
        for g in s:  # re-check these next run
            p = os.path.join(args.cache, f"m_{g['id']}.json")
            if os.path.exists(p): os.remove(p)
        continue
    out.extend(s)

# Games older than --days weren't looked at in this run: keep them as they are in the file.
if os.path.exists(OUT):
    seen = {g['id'] for g in out}
    out += [g for g in json.load(open(OUT, encoding='utf-8')) if g['t'] < since and g['id'] not in seen]

out.sort(key=lambda g: g['t'])
for g in out:
    for k in [k for k, v in g.items() if v is None]: del g[k]
json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
from collections import Counter
print(len(out), 'games written to', os.path.relpath(OUT, ROOT))
for k, n in Counter(g['lg'] for g in out).items(): print(f'  {n:3d}  {k}')
