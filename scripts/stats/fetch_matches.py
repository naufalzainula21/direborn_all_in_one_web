"""Fetch full match details for one OpenDota league, politely (~1 request/second).

Usage: python3 fetch_matches.py <league_matches.json> <out_dir>
Skips matches already saved, so it can be re-run.
"""
import json
import os
import sys
import time
import urllib.request

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
matches = json.load(open(src))
done = failed = 0
for m in matches:
    mid = m["match_id"]
    path = os.path.join(out, f"{mid}.json")
    if os.path.exists(path):
        continue
    for attempt in range(3):
        try:
            req = urllib.request.Request(f"https://api.opendota.com/api/matches/{mid}",
                                         headers={"User-Agent": "direborn-stats-test"})
            with urllib.request.urlopen(req, timeout=30) as r:
                data = r.read()
            json.loads(data)
            open(path, "wb").write(data)
            done += 1
            break
        except Exception as e:  # 429 or a timeout: wait and retry
            print(mid, "retry", attempt, e, flush=True)
            time.sleep(5 * (attempt + 1))
    else:
        failed += 1
    time.sleep(1.1)
print("fetched", done, "failed", failed)
