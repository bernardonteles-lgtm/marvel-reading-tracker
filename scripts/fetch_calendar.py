#!/usr/bin/env python3
"""Download Marvel's official release calendar data.

Source: the catalog API behind https://www.marvel.com/comics/calendar
(bifrost.marvel.com, issues only, variant covers excluded). It returns each issue's
on-sale date, series, format, creators and cover image. Results are cached as JSON
in .cache/api/ so the dataset can be rebuilt without re-downloading.

Usage: python scripts/fetch_calendar.py [--start 2012-10-08] [--end 2024-06-09]
"""
import argparse
import datetime as dt
import json
import pathlib
import sys
import time
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache" / "api"
API = "https://bifrost.marvel.com/v1/catalog/comics/calendar/"
UA = "Mozilla/5.0 (personal reading tracker)"
LIMIT = 100


def get(params):
    url = API + "?" + urllib.parse.urlencode(params)
    for attempt in range(5):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)["data"]
        except Exception as e:
            print(f"  retry {attempt + 1}: {e}", file=sys.stderr)
            time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"failed: {url}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", default="2012-10-08")  # Monday of Uncanny Avengers (2012) #1 week
    ap.add_argument("--end", default="2024-06-09")    # Sunday of Uncanny X-Men #700 week
    ap.add_argument("--delay", type=float, default=1.0)
    a = ap.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    start, end = dt.date.fromisoformat(a.start), dt.date.fromisoformat(a.end)
    # One calendar month per query keeps offsets small.
    m = dt.date(start.year, start.month, 1)
    while m <= end:
        nxt = dt.date(m.year + (m.month == 12), m.month % 12 + 1, 1)
        lo, hi = max(m, start), min(nxt - dt.timedelta(days=1), end)
        offset, total = 0, None
        while total is None or offset < total:
            out = CACHE / f"{lo}_{hi}_{offset:05d}.json"
            if out.exists():
                data = json.loads(out.read_text())
            else:
                data = get({
                    "byType": "date", "offset": offset, "limit": LIMIT,
                    "orderBy": "release_date+asc,title+asc", "variants": "false",
                    "formatType": "issue", "dateStart": lo, "dateEnd": hi,
                })
                out.write_text(json.dumps(data))
                time.sleep(a.delay)
            total = data["total"]
            offset += LIMIT
        print(f"{lo}..{hi}: {total} issues")
        m = nxt


if __name__ == "__main__":
    main()
