# Marvel Reading Tracker

A personal website for tracking every Marvel single issue released from the week of
**Uncanny Avengers (2012) #1** (on sale October 10, 2012) through the week of
**Uncanny X-Men #700** (published as X-Men (2021) #35, on sale June 5, 2024).

**Live site:** https://bernardonteles-lgtm.github.io/marvel-reading-tracker/

## Using it

- **Click a cover** to cycle its status: not read → read → maybe read → not read.
- **⋯ on a cover**: set a status directly, remove the issue, remove its whole series, or open it on marvel.com.
- **Series tab**: every series with its progress. *Mark all read*, *Clear*, or *Remove*. Click a series name to see its issues.
- **Removed tab**: everything you removed, plus issues left out by default (see below). Anything can be restored.
- The big number at the top is the share of issues on your list that you've marked **read**. Removed issues don't count.

## Where progress is saved

- Every click is saved instantly in your browser (localStorage).
- **Save & sync → Connect GitHub** also saves it as `progress.json` on the `progress` branch of this repo,
  so it survives clearing browser data and follows you to other devices. You need a
  [fine-grained token](https://github.com/settings/personal-access-tokens/new) limited to this repo with
  *Contents: Read and write*. The token is kept only in your browser.
- **Download backup** saves a file you can restore from at any time.

## Data

`scripts/fetch_calendar.py` downloads Marvel's own release calendar
(`marvel.com/comics/calendar`, Comics tab, variants off) one Monday–Sunday week at a time.
`scripts/build_dataset.py` turns it into `site/data/issues.json`.

```
python3 scripts/fetch_calendar.py      # about 15–25 minutes, cached in .cache/
python3 scripts/build_dataset.py
```

Left out by default (restorable from the Removed tab): Star Wars issues before Marvel's 2015 relaunch and
Conan issues before its 2019 relaunch (Marvel's calendar lists those Dark Horse issues, but Marvel didn't
publish them), and reprints such as facsimile editions and True Believers. Variant covers are never listed
as separate issues. Marvel's calendar doesn't list original graphic novels, trades or Infinity Comics.
