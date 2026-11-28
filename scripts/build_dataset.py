#!/usr/bin/env python3
"""Turn the cached calendar pages into site/data/issues.json.

Run scripts/fetch_calendar.py first. Every issue keeps Marvel's own on-sale date.
Some issues are flagged as hidden by default (see RULES below); the site lists
them under "Removed" where any of them can be restored with one click.
"""
import datetime as dt
import html as htmllib
import json
import pathlib
import re
from collections import Counter

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache" / "weeks"
OUT = ROOT / "site" / "data" / "issues.json"
FIRST_WEEK = dt.date(2012, 10, 8)   # week of Uncanny Avengers (2012) #1, on sale 2012-10-10
LAST_WEEK_END = dt.date(2024, 6, 9)  # week of X-Men (2021) #35 = Uncanny X-Men #700, on sale 2024-06-05

CARD = re.compile(r'data-testid="comic_card-\d+"(.*?)(?=data-testid="comic_card-\d+"|ModuleHeader|$)', re.S)
SECTION = re.compile(r'ON SALE: (\d\d)/(\d\d)/(\d{4})')
HREF = re.compile(r'href="https://www\.marvel\.com/comics/issue/(\d+)/[^"]*"')
IMG = re.compile(r'<img[^>]*src="(https://[^"]+)"')
TITLE = re.compile(r'comic_card_title"><a[^>]*>([^<]*)</a>')
CREATOR = re.compile(r'Creators_List_Item_Anchor"[^>]*>([^<]*)</a>')
NAME = re.compile(r'^(?P<series>.+?) \((?P<year>\d{4})\)(?: #(?P<num>[\w.\-/½]+))?\s*$')

# Titles Marvel lists that were not Marvel single issues at the time, or are reprints.
# Each rule: (reason, test(issue) -> bool). These issues start hidden.
def _title(i):
    return i["title"].lower()

RULES = [
    ("Dark Horse (Star Wars before Marvel's 2015 relaunch)",
     lambda i: i["date"] < "2015-01-01" and re.search(r"star wars|darth|jedi|sith|boba fett", _title(i))),
    ("Dark Horse (Conan before Marvel's 2019 relaunch)",
     lambda i: i["date"] < "2019-01-01" and re.search(r"conan|kull|king conan", _title(i))),
    ("Reprint (facsimile / True Believers / reprint line)",
     lambda i: re.search(r"facsimile|true believers|marvel tales|must have|reprint|"
                         r"2nd printing|second printing|marvel's greatest|classic edition|"
                         r"rerelease|re-release|gallery edition|marvel legacy primer|"
                         r"\bcheckpoint\b|marvel previews|marvel select|mighty marvel masterworks", _title(i))),
    ("Digital only (Infinity / digital comic)",
     lambda i: re.search(r"infinity comic|digital comic|\bdigital\b|marvel unlimited", _title(i))),
]


def parse_file(path: pathlib.Path):
    text = path.read_text()
    # Split the page into "ON SALE" sections so each card gets its own date.
    parts = SECTION.split(text)
    # parts = [before, mm, dd, yyyy, body, mm, dd, yyyy, body, ...]
    for k in range(1, len(parts) - 3, 4):
        mm, dd, yyyy, body = parts[k], parts[k + 1], parts[k + 2], parts[k + 3]
        date = f"{yyyy}-{mm}-{dd}"
        for c in CARD.finditer(body):
            chunk = c.group(1)
            h, t = HREF.search(chunk), TITLE.search(chunk)
            if not (h and t):
                continue
            img = IMG.search(chunk)
            yield {
                "id": int(h.group(1)),
                "title": htmllib.unescape(t.group(1)).strip(),
                "date": date,
                "cover": img.group(1) if img else "",
                "creators": [htmllib.unescape(x).strip() for x in CREATOR.findall(chunk)],
            }


def week_of(date: str) -> str:
    d = dt.date.fromisoformat(date)
    return str(d - dt.timedelta(days=d.weekday()))


def main():
    issues = {}
    for f in sorted(CACHE.glob("*.html")):
        for i in parse_file(f):
            issues.setdefault(i["id"], i)
    out = []
    for i in issues.values():
        d = dt.date.fromisoformat(i["date"])
        if not (FIRST_WEEK <= d <= LAST_WEEK_END):
            continue
        m = NAME.match(i["title"])
        if m:
            i["series"] = f'{m.group("series")} ({m.group("year")})'
            i["number"] = m.group("num") or ""
        else:
            i["series"], i["number"] = i["title"], ""
        i["week"] = week_of(i["date"])
        # Cover: keep the image path without its size suffix, the site picks a size.
        cov = re.match(r"(.*)/portrait_\w+\.(\w+)$", i["cover"])
        if cov:
            i["cover"] = f"{cov.group(1)}/portrait_{{size}}.{cov.group(2)}"
        if "image_not_available" in i["cover"]:
            i["cover"] = ""
        for reason, test in RULES:
            if test(i):
                i["hidden"] = reason
                break
        out.append(i)
    out.sort(key=lambda i: (i["date"], i["title"].lower()))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    meta = {
        "source": "Marvel.com release calendar (marvel.com/comics/calendar), variants excluded",
        "first_week": str(FIRST_WEEK), "last_week_end": str(LAST_WEEK_END),
        "built": dt.date.today().isoformat(), "count": len(out),
    }
    OUT.write_text(json.dumps({"meta": meta, "issues": out}, ensure_ascii=False, separators=(",", ":")))
    print(f"{len(out)} issues, {sum('hidden' in i for i in out)} hidden by default")
    print(Counter(i.get("hidden", "shown") for i in out))


if __name__ == "__main__":
    main()
