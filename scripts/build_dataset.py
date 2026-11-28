#!/usr/bin/env python3
"""Turn the cached Marvel calendar data into site/data/issues.json.

Run scripts/fetch_calendar.py first. Every issue keeps Marvel's own on-sale date.
Issues matching RULES are kept in the file but flagged "hidden"; the site lists
them under "Removed" where any of them can be brought back with one click.
"""
import datetime as dt
import json
import pathlib
import re
from collections import Counter

ROOT = pathlib.Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache" / "api"
OUT = ROOT / "site" / "data" / "issues.json"
FIRST_WEEK = dt.date(2012, 10, 8)    # Mon of the week Uncanny Avengers (2012) #1 went on sale (Wed 2012-10-10)
LAST_WEEK_END = dt.date(2024, 6, 9)  # Sun of the week X-Men (2021) #35 / Uncanny X-Men #700 went on sale (Wed 2024-06-05)
LEGACY = {"X-Men (2021) #35": "Uncanny X-Men #700"}


def low(i):
    return i["title"].lower()


RULES = [
    ("Digital only (Infinite / Infinity / digital comics)",
     lambda i, r: r["metadata"].get("format") == "Infinite Comic"
     or re.search(r"infinit[ey] comic|digital comic|\binfinite\b.*comic", low(i))),
    ("Dark Horse issue (Star Wars before Marvel's January 2015 relaunch)",
     lambda i, r: i["date"] < "2015-01-01" and re.search(r"star wars|darth|jedi|\bsith\b|boba fett", low(i))),
    ("Dark Horse issue (Conan before Marvel's January 2019 relaunch)",
     lambda i, r: i["date"] < "2019-01-01" and re.search(r"conan|\bkull\b|savage sword", low(i))),
    ("Reprint (True Believers, facsimiles, Marvel Tales, Director's Cuts and other reprints)",
     lambda i, r: re.search(r"true believers|facsimile|marvel tales|director'?s cut|comic reader|\bfirsts\b", low(i))
     or re.match(r"\s*(reprinting|collecting|reprints|collects)\b", (r["metadata"].get("description") or "").lower())),
    # Issues filed under a pre-2000 series but released from 2018 on are facsimile reprints.
    ("Reprint (True Believers, facsimiles, Marvel Tales, Director's Cuts and other reprints)",
     lambda i, r: i["date"] >= "2018-01-01" and (m := re.search(r"\((\d{4})", i["series"])) and int(m.group(1)) < 2000),
    ("Previews catalog", lambda i, r: re.search(r"^marvel previews|^marvel now! previews", low(i))),
]


def main():
    raw = {}
    for f in sorted(CACHE.glob("*.json")):
        for r in json.loads(f.read_text())["results"]:
            raw.setdefault(r["id"], r)
    out = []
    for r in raw.values():
        md = r["metadata"]
        d = dt.date.fromisoformat(r["release_date"])
        if not (FIRST_WEEK <= d <= LAST_WEEK_END) or md.get("is_variant"):
            continue
        writers = [c["full_name"] for c in (md.get("creators") or {}).get("Writer", [])]
        artists = [c["full_name"] for c in (md.get("creators") or {}).get("Penciller", [])] or \
                  [c["full_name"] for c in (md.get("creators") or {}).get("Artist", [])]
        img = md.get("image_url") or ""
        i = {
            "id": int(r["id"]),
            "title": r["title"].strip(),
            "series": (md.get("series") or {}).get("title") or r["title"],
            "number": r.get("issue_number") or "",
            "date": r["release_date"],
            "week": str(d - dt.timedelta(days=d.weekday())),
            "cover": f"{img}/portrait_{{size}}.{md.get('image_extension') or 'jpg'}"
                     if img and "image_not_available" not in img else "",
            "creators": writers + [a for a in artists if a not in writers],
        }
        if i["title"] in LEGACY:
            i["alias"] = LEGACY[i["title"]]
        for reason, test in RULES:
            if test(i, r):
                i["hidden"] = reason
                break
        out.append(i)
    out.sort(key=lambda i: (i["date"], i["title"].lower()))
    meta = {
        "source": "Marvel.com release calendar data (variant covers excluded)",
        "first_week": str(FIRST_WEEK), "last_week_end": str(LAST_WEEK_END),
        "built": dt.date.today().isoformat(), "count": len(out),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"meta": meta, "issues": out}, ensure_ascii=False, separators=(",", ":")))
    print(f"{len(out)} issues; shown by default: {sum('hidden' not in i for i in out)}")
    for k, v in Counter(i.get("hidden") for i in out if "hidden" in i).items():
        print(f"  {v:5d}  {k}")


if __name__ == "__main__":
    main()
