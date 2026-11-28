#!/usr/bin/env python3
"""Download Marvel's official release calendar, one release week at a time.

Source: https://www.marvel.com/comics/calendar (the "Comics" tab, variants off).
Each week (Monday to Sunday) is saved as raw HTML in .cache/weeks/ so the
parser can be re-run without hitting marvel.com again.

Usage: python scripts/fetch_calendar.py [--start 2012-10-08] [--end 2024-06-09]
"""
import argparse
import datetime as dt
import pathlib
import re
import sys
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache" / "weeks"
URL = ("https://www.marvel.com/comics/calendar?dateStart={start}&dateEnd={end}"
       "&tab=comic&variants=false")
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/120 Safari/537.36")


def fetch(start: dt.date, end: dt.date) -> str:
    req = urllib.request.Request(URL.format(start=start, end=end),
                                 headers={"User-Agent": UA})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:  # network hiccup: back off and retry
            print(f"  retry {attempt + 1} for {start}: {e}", file=sys.stderr)
            time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"could not fetch {start}")


def counts(html: str):
    m = re.search(r"Showing (\d+) of (\d+)", html)
    return (int(m.group(1)), int(m.group(2))) if m else (0, 0)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", default="2012-10-08")  # Monday of Uncanny Avengers #1 week
    ap.add_argument("--end", default="2024-06-09")    # Sunday of Uncanny X-Men #700 week
    ap.add_argument("--delay", type=float, default=1.0)
    a = ap.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    day = dt.date.fromisoformat(a.start)
    last = dt.date.fromisoformat(a.end)
    while day <= last:
        week_end = day + dt.timedelta(days=6)
        out = CACHE / f"{day}.html"
        if not out.exists():
            html = fetch(day, week_end)
            shown, total = counts(html)
            if shown < total:
                # Page holds 35 cards; split a crowded week into single days.
                for i in range(7):
                    d = day + dt.timedelta(days=i)
                    h = fetch(d, d)
                    s, t = counts(h)
                    if s < t:
                        print(f"WARNING {d}: only {s} of {t} listed", file=sys.stderr)
                    (CACHE / f"{day}.day{i}.html").write_text(h)
                    time.sleep(a.delay)
            out.write_text(html)
            print(f"{day}: {shown}/{total}")
            time.sleep(a.delay)
        day += dt.timedelta(days=7)


if __name__ == "__main__":
    main()
