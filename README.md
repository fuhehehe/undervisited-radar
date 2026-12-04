# Undervisited Radar — Rank the Next Roblox Breakout

[![make.fun](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![rank](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/fuhehehe/undervisited-radar/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![reward](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/fuhehehe/undervisited-radar/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)

An offline program that reads one snapshot of Roblox game records and ranks
the new titles under 25,000 visits most likely to pass 100,000 visits within
the next 30 days, for the make.fun bounty
[Undervisited Radar: Rank the Next Roblox Breakout](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
($500, top 15 share the prize).

## How it works

`main.ts` (Node 22, standard library only, deterministic) reads the snapshot
from `/input/<id>.in` and writes `{"ranked": [...]}` to `/output/<id>.out`.

Per game it measures:

- **Recent level** — the median of the last five non-zero daily visits, so a
  one-day spike cannot inflate it.
- **Real growth** — a Theil-Sen slope on log daily visits, robust to spike
  days, blended toward the last seven days.
- **Spike check** — worst actual-vs-trend daily visits; a one-day blowup that
  the trend does not explain is discounted, while steady exponential growth
  is not.
- **Staying power** — the share of visits that became favorites and the
  average session length.
- **Age** — no breakout in the practice data was 60 days old or older.
- **Need** — `(100000 - visits) / recent level`, the multiple of the recent
  level the next 30 days must deliver.

Then it reads the week itself: total platform drift plus the median
per-game last-week/first-week ratio. A week where both are weak is a
no-breakout week, where the empty list scores 1 and any pick scores 0.
Otherwise the list length follows the kind of week — quiet 3, normal 6,
viral 10 — because a long list on a quiet week dilutes the score and a short
list on a viral week leaves correct picks unmade.

## Local check

On the kit's 13 public examples (the brief's example plus 12 practice
snapshots) the program scores **100/100 dev points**: every example passes
at bar 0.4, mean checker score 0.749, and the three no-breakout weeks all
answer with the empty list.

```sh
node main.ts <snapshot.in> <answer.out>
node <kit>/examples/reference/checker/pack/main.ts <snapshot.in> <reference.out> <answer.out>
```
