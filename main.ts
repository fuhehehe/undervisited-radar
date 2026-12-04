// Undervisited Radar: rank the Roblox games most likely to pass 100k visits
// in the next 30 days. Offline, Node 22 stdlib only, deterministic.
//
// Idea (fitted on the 12 public practice snapshots):
//  - Recent level R = median of the last <= 5 non-zero daily visits. A single
//    spike day must not set the level, so the median is taken over non-zero
//    days only.
//  - Growth = Theil-Sen slope of log daily visits over the non-zero days,
//    saturated at 0.15/day. Fitting only non-zero days keeps a launch jump
//    (0 -> hundreds) from masquerading as sustained growth, and keeps a
//    2-3 day old launcher's noisy first days from looking like a trend.
//  - Quality = favorites share + session length (staying power).
//  - Age factor: linear to 0 at 60 days (no practice breakout was 60+ days).
//  - Spike penalty: the biggest daily count relative to a Theil-Sen trend
//    fitted on log1p of ALL 14 days. A one-day spike that the trend cannot
//    explain is penalised; a genuine launch ramp is not.
//  - Need penalty: (100k - visits) / R, i.e. how many days at the recent
//    level it would take to reach 100k, log-scaled.
//  - Week kind from platform drift: D_all (total last-half / first-half
//    daily visits over all games) and medElig (median per-game last/first
//    half ratio over eligible games). A week with no breakouts is slow on
//    both signals, so output an empty list (worth 1 point, any pick is 0).
//    Otherwise list length: quiet 3, normal 6, viral 10.
//  - Hard exclusions: age >= 60 days, R >= 2000 (both never broke out in
//    practice), R == 0 (no history at all).
//
// Usage: node main.ts [input] [output]
//  Defaults: scan /input for the single *.in file, write /output/<id>.out.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

// ---- small numeric helpers -------------------------------------------------

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return 0;
  return n % 2 === 1 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

/** Median of all pairwise slopes (Theil-Sen). xs strictly increasing. */
function theilSen(xs: number[], ys: number[]): number {
  const slopes: number[] = [];
  for (let i = 0; i < xs.length; i++) {
    for (let j = i + 1; j < xs.length; j++) {
      slopes.push((ys[j] - ys[i]) / (xs[j] - xs[i]));
    }
  }
  return slopes.length === 0 ? 0 : median(slopes);
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

// ---- per-game features ------------------------------------------------------

interface Game {
  id: string;
  visits: number;
  favorites: number;
  avg_session_min: number;
  days_since_release: number;
  daily_visits: number[];
}

interface Scored {
  id: string;
  score: number;
}

// Tuned weights (grid search on the 12 public practice snapshots).
const W_GROWTH = 1.8;
const W_LEVEL = 1.6;
const W_QUAL = 0.9;
const W_AGE = 0.25;
const W_SPIKE = 1.5;
const W_NEED = 0.8;

function scoreGame(g: Game): number | null {
  const d = g.daily_visits;
  const n = d.length;
  if (n === 0) return null;

  // Non-zero days, in time order.
  const nzIdx: number[] = [];
  for (let t = 0; t < n; t++) if (d[t] > 0) nzIdx.push(t);
  if (nzIdx.length === 0) return null; // no history at all
  const nz = nzIdx.map((t) => d[t]);

  // Recent level R: median of the last <= 5 non-zero daily visits.
  const R = median(nz.slice(-5));
  if (R <= 0) return null;
  if (R >= 2000) return null; // never broke out in practice
  if (g.days_since_release >= 60) return null; // never broke out in practice

  // Growth: Theil-Sen slope of log daily visits over non-zero days.
  let slope = 0;
  if (nzIdx.length >= 2) {
    slope = theilSen(nzIdx, nz.map((v) => Math.log(v)));
  }
  const growth = clamp(slope, 0, 0.15) / 0.15;

  // Level: log recent level, capped at 1500, scaled to [0, 1].
  const level = clamp(Math.log(Math.min(R, 1500) / 50) / Math.log(30), 0, 1);

  // Quality: favorites share and session length.
  const favRatio = g.favorites / Math.max(g.visits, 1);
  const quality =
    0.5 * Math.min(favRatio / 0.07, 1) +
    0.5 * Math.min(g.avg_session_min / 17, 1);

  // Age factor: 1 at release, 0 at 60 days.
  const age = Math.max(0, 1 - g.days_since_release / 60);

  // Spike penalty: worst day vs the all-days log1p trend fit.
  const slopeAll = theilSen(
    d.map((_, t) => t),
    d.map((v) => Math.log1p(v)),
  );
  const interAll = median(d.map((v, t) => Math.log1p(v) - slopeAll * t));
  let spikeRatio = 1;
  for (let t = 0; t < n; t++) {
    const pred = Math.exp(slopeAll * t + interAll) - 1;
    const r = (d[t] + 1) / (pred + 1);
    if (r > spikeRatio) spikeRatio = r;
  }
  const spike = Math.min(1, Math.log(Math.max(spikeRatio, 1)) / Math.log(5));

  // Need penalty: days at the recent level to reach 100k, log-scaled.
  const need = (100000 - g.visits) / R;
  const needPen = Math.min(1, Math.log(Math.max(need, 1)) / Math.log(100));

  return (
    W_GROWTH * growth +
    W_LEVEL * level +
    W_QUAL * quality +
    W_AGE * age -
    W_SPIKE * spike -
    W_NEED * needPen
  );
}

// ---- week kind from platform drift ------------------------------------------

function weekListLength(games: Game[]): number {
  let totFirst = 0;
  let totLast = 0;
  const ratios: number[] = [];
  for (const g of games) {
    const d = g.daily_visits;
    const h = Math.floor(d.length / 2);
    const first = d.slice(0, h).reduce((a, b) => a + b, 0);
    const last = d.slice(h).reduce((a, b) => a + b, 0);
    totFirst += first;
    totLast += last;
    if (g.visits < 25000 && first > 0) ratios.push(last / first);
  }
  const dAll = totFirst > 0 ? totLast / totFirst : 1;
  const medElig = ratios.length > 0 ? median(ratios) : 1;

  // No-breakout week: platform drift and the median game both slow.
  // Thresholds sit at the midpoints of the gaps seen in practice
  // (D_all 1.061 vs 1.088; medElig 0.930 vs 0.973).
  if (dAll < 1.075 && medElig < 0.95) return 0;

  // List length by week kind (medElig gaps: quiet <= 0.985,
  // normal 1.054-1.132, viral >= 1.259).
  if (medElig < 1.02) return 3; // quiet week
  if (medElig < 1.2) return 6; // normal week
  return 10; // viral week
}

// ---- main ---------------------------------------------------------------------

function findInput(): { path: string; id: string } {
  const arg = process.argv[2];
  if (arg) return { path: arg, id: basename(arg).replace(/\.in$/, '') };
  // The server sandbox mounts the case at /input; the kit's local
  // process driver stands that mount in as $MAKEFUN_INPUT_DIR.
  const dirs = [process.env.MAKEFUN_INPUT_DIR ?? '/input', './input'];
  for (const dir of dirs) {
    try {
      const files = readdirSync(dir)
        .filter((f) => f.endsWith('.in'))
        .sort();
      if (files.length > 0) {
        return { path: join(dir, files[0]), id: files[0].replace(/\.in$/, '') };
      }
    } catch {
      // directory missing; try the next candidate
    }
  }
  throw new Error('no input snapshot found (expected /input/<id>.in)');
}

const { path: inPath, id } = findInput();
const snap = JSON.parse(readFileSync(inPath, 'utf8')) as {
  games: Game[];
};
const games: Game[] = Array.isArray(snap.games) ? snap.games : [];

const k = weekListLength(games);
let ranked: string[] = [];
if (k > 0) {
  const scored: Scored[] = [];
  for (const g of games) {
    if (g.visits >= 25000) continue; // only games under 25k visits
    const s = scoreGame(g);
    if (s === null) continue;
    scored.push({ id: g.id, score: s });
  }
  // Highest score first; id breaks ties so output is deterministic.
  scored.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  ranked = scored.slice(0, k).map((s) => s.id);
}

const outPath =
  process.argv[3] ??
  join(process.env.MAKEFUN_OUTPUT_DIR ?? '/output', `${id}.out`);
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify({ ranked })}\n`, 'utf8');
