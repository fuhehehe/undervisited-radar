# Undervisited Radar

[![License: MIT](https://img.shields.io/github/license/fuhehehe/undervisited-radar)](https://github.com/fuhehehe/undervisited-radar/blob/main/LICENSE)
[![Node](https://img.shields.io/badge/node-22.x-brightgreen.svg)](https://nodejs.org/)
[![make.fun bounty](https://img.shields.io/badge/make.fun-Undervisited_Radar-blue.svg)](https://make.fun/c/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)

Rank the Roblox games most likely to pass 100,000 visits in the next 30 days —
an offline, deterministic Node 22 program (stdlib only) for the
[Undervisited Radar](https://make.fun/c/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
bounty on make.fun.

## Usage

```sh
node main.ts            # reads /input/<id>.in, writes /output/<id>.out
node main.ts in.json out.json   # explicit paths (local testing)
```

Input is one JSON snapshot, `{"snapshot_date": "...", "games": [...]}`,
each game carrying `id`, `name`, `creator`, `visits`, `favorites`,
`avg_session_min`, `days_since_release` and 14 `daily_visits` (oldest first).
Output is `{"ranked": ["g123", ...]}`, at most 10 ids, all under 25,000 visits.

## How it ranks

Per eligible game, a weighted score of six signals, all fitted on the
12 public practice snapshots:

- **Growth** — Theil-Sen slope of log daily visits over the *non-zero* days,
  saturated at 0.15/day. Fitting only non-zero days keeps a launch jump
  (0 → hundreds) from masquerading as sustained growth.
- **Level** — log of the recent level `R` (median of the last ≤ 5 non-zero
  daily visits), capped at 1500. The median makes one spike day unable to
  set the level.
- **Quality** — favorites share and average session length (staying power).
- **Age** — linear to 0 at 60 days; no practice breakout was 60+ days old.
- **Spike penalty** — the worst day relative to a Theil-Sen trend fitted on
  log1p of all 14 days; a one-day spike the trend cannot explain is penalised.
- **Need penalty** — `(100000 − visits) / R`, the days at the recent level
  needed to reach 100k, log-scaled.

Games 60+ days old, with `R ≥ 2000`, or with no non-zero day are excluded
outright (none of those broke out in practice).

The week itself is classified from platform drift: total last-half /
first-half daily visits over all games (`D_all`) and the median per-game
last/first-half ratio over eligible games. When both are slow
(`D_all < 1.075` and median ratio `< 0.95`) the week had no breakouts, so
the program outputs an empty list (worth full points; any pick scores 0).
Otherwise it outputs 3 picks (quiet week), 6 (normal) or 10 (viral).

## Validation

Against the kit's own checker on all 13 public examples:

- **100/100 dev points, 13/13 pass** (ex1 1.000; p01–p09 0.469–0.794;
  p10–p12 1.000 empty), mean score **0.737**
- Two runs byte-identical; ~0.2 s per case (cap 2 s)

## License

MIT. See [LICENSE](LICENSE).
