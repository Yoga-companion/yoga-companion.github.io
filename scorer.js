// scorer.js
// How closely a body matches an āsana, and the one correction that matters
// most. Pure; shared by the browser and the tests.

import { ASANAS } from './asanas.js';
import { jointsForFeature } from './pose.js';

// How far outside its range a measurement may drift before that check scores
// zero: degrees for angles, torso lengths for footLift / hipLift.
const SOFT = { footLift: 0.3, hipLift: 0.3, handReach: 0.4, handGap: 0.3, handHeight: 0.4 };
const DEFAULT_SOFT = 25;

// "In the pose": a high overall match and no single check badly off.
export const PASS = { overall: 0.85, check: 0.6 };

const MAPS = [{ A: 'L', B: 'R' }, { A: 'R', B: 'L' }];
const WORD = { L: 'left', R: 'right' };

// A joint the camera can barely see (MediaPipe still guesses where it is):
// its checks count for little and never drive the correction.
// A check marked `gate: false` is advice only: real people disagree on it too
// much (measured on 3DYoga90) for it to decide whether you are in the pose,
// but it still gives its correction when it is the main thing off.
const HIDDEN_VIS = 0.3;

function scoreWith(asana, f, map, vis) {
  let sum = 0, weight = 0, minS = 1;
  const checks = [];
  for (const c of asana.checks) {
    const key = c.f.replace(/_(A|B)$/, (_, s) => `_${map[s]}`);
    const value = f[key];
    const soft = c.soft ?? SOFT[c.f.split('_')[0]] ?? DEFAULT_SOFT;
    let d = 0, dir = 0;
    if (!Number.isFinite(value)) { d = Infinity; }
    else if (c.min != null && value < c.min) { d = c.min - value; dir = -1; }
    else if (c.max != null && value > c.max) { d = value - c.max; dir = 1; }
    const s = Math.max(0, 1 - d / soft);
    const joints = jointsForFeature(key);
    const hidden = !!vis && joints.length > 0 && joints.every((j) => (vis[j]?.visibility ?? 1) < HIDDEN_VIS);
    const w = (c.w ?? 1) * (hidden ? 0.3 : 1);
    sum += s * w; weight += w;
    if (!hidden && c.gate !== false) minS = Math.min(minS, s);
    checks.push({ check: c, key, value, s, w, dir, joints, hidden });
  }
  const mean = weight ? sum / weight : 0;
  const inPose = mean >= PASS.overall && minS >= PASS.check;
  // The match shown and ranked: one joint far out of place halves it, so a
  // plank never passes for a mountain pose just because the knees are straight.
  const score = mean * (0.5 + 0.5 * minS);
  // The correction to give: the check costing the most score.
  let worst = null;
  for (const x of checks) {
    if (x.s >= 1 || x.hidden) continue;
    if (!worst || (1 - x.s) * x.w > (1 - worst.s) * worst.w) worst = x;
  }
  const cue = worst
    ? fillSides((worst.dir < 0 ? worst.check.lo : worst.check.hi) || worst.check.lo || worst.check.hi || '', map)
    : '';
  return { id: asana.id, score, mean, inPose, map, checks, worst, cue };
}

export function fillSides(text, map) {
  return text.replace(/\{(A|B)\}/g, (_, s) => WORD[map[s]]);
}

// Score one āsana, trying both sides for one-sided poses. `vis`: the image
// landmarks, for their visibility (optional).
export function scoreAsana(asana, f, vis = null) {
  const a = scoreWith(asana, f, MAPS[0], vis);
  if (asana.symmetric) return a;
  const b = scoreWith(asana, f, MAPS[1], vis);
  return b.score > a.score ? b : a;
}

// Every āsana, best match first.
export function rankAsanas(f, asanas = ASANAS, vis = null) {
  return asanas.map((a) => scoreAsana(a, f, vis)).sort((x, y) => y.score - x.score);
}
