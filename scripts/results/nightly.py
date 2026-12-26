"""Nightly match update: runs build_games.py and build_league.py safely, unattended.

GitHub runs it every midnight WIB (.github/workflows/nightly-matches.yml).
By hand:  python scripts/results/nightly.py [--cache DIR] [--days 14]

- Leagues come from "leagues" in sources.json. One is read until GRACE days after
  its last day, then left alone.
- A saved game is never lost: games missing from a new run are put back.
- A file is only touched when its games or teams changed. If a step fails, its
  old file is kept, the other steps still run, and the exit code is 1.
"""
import argparse, datetime, glob, json, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SRC = json.load(open(os.path.join(HERE, 'sources.json'), encoding='utf-8'))
GRACE = 3

ap = argparse.ArgumentParser()
ap.add_argument('--days', type=int, default=14, help='how far back to look for Direborn games')
ap.add_argument('--cache', default='/tmp/od-cache')
args = ap.parse_args()
os.makedirs(args.cache, exist_ok=True)

def tidy_cache():
    """Drop what must be downloaded again: hero/item lists, broken files, and games OpenDota hadn't parsed yet."""
    for f in glob.glob(os.path.join(args.cache, '*.json')):
        name, stale = os.path.basename(f), False
        if name.startswith('c_'): stale = True
        elif name.startswith('m_'):
            try:
                with open(f, encoding='utf-8') as fh: d = json.load(fh)
                # "version" is only set once the replay is parsed. Old games never parsed are left alone.
                stale = not d.get('version') and time.time() - d.get('start_time', 0) < args.days * 86400
            except Exception: stale = True
        if stale: os.remove(f)

def games_of(data): return data['games'] if isinstance(data, dict) else data

def step(label, out, cmd):
    """Run one build script, then check its file against the one before. True if all went well."""
    print(f'\n== {label}', flush=True)
    path = os.path.join(ROOT, out)
    before = open(path, 'rb').read() if os.path.exists(path) else None
    def restore():
        if before is not None: open(path, 'wb').write(before)
        elif os.path.exists(path): os.remove(path)
    try:
        subprocess.run([sys.executable, *cmd, '--cache', args.cache], cwd=ROOT, check=True,
                       env={**os.environ, 'PYTHONUTF8': '1'})
        new = json.load(open(path, encoding='utf-8'))
        old = json.loads(before) if before else ([] if isinstance(new, list) else {'games': [], 'teams': {}})
        have = {g['id'] for g in games_of(new)}
        added = len(have - {g['id'] for g in games_of(old)})
        lost = [g for g in games_of(old) if g['id'] not in have]
        if lost:
            print(f'  put back {len(lost)} saved games this run did not find')
            games_of(new).extend(lost)
            games_of(new).sort(key=lambda g: g['t'])
        same = games_of(new) == games_of(old)
        if isinstance(new, dict):
            for team, info in old.get('teams', {}).items():  # a logo that didn't load tonight keeps its old link
                new['teams'][team] = {**info, **new['teams'].get(team, {})}
            same = same and new['teams'] == old.get('teams')
        if same:
            restore()
            print('  no change')
        else:
            with open(path, 'w', encoding='utf-8') as fh: json.dump(new, fh, ensure_ascii=False, separators=(',', ':'))
            print(f'  updated: {added} new games, {len(games_of(new))} in total')
        return True
    except Exception as e:
        restore()
        print(f'  FAILED, old file kept: {e}', file=sys.stderr)
        return False

tidy_cache()
ok = step('Direborn games', 'public/data/direborn-games.json',
          ['scripts/results/build_games.py', '--days', str(args.days)])
today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=7))).date()
for lg in SRC['leagues']:
    first, last = (datetime.date.fromisoformat(lg[k]) for k in ('from', 'to'))
    if not first <= today <= last + datetime.timedelta(days=GRACE):
        print(f"\n== {lg['key']}: not running now, skipped")
        continue
    ok = step(lg['key'], lg['out'], [
        'scripts/results/build_league.py', '--key', lg['key'], '--name', lg['name'],
        '--leagues', ','.join(map(str, lg['ids'])), '--from', lg['from'], '--to', lg['to'], '--out', lg['out'],
        '--seed', ','.join(map(str, lg.get('seed', [])))]) and ok
sys.exit(0 if ok else 1)
