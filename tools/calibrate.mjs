// Calibrate each āsana's check ranges from real people, and measure how well
// the checks then work.
//
//   node tools/calibrate.mjs <frames.jsonl> [out.json] [--oof oof.json]
//
// For every āsana linked to a dataset class (`key` in asanas.js):
//   - each check's value is taken per clip (median over the held frames,
//     sides oriented the way the scorer orients them),
//   - a suggested range keeps ~90% of real clips inside it (10th/90th
//     percentile, plus a small margin),
//   - "pass rate": share of the pose's own clips that the checks accept as
//     in the pose, before and after the suggestion,
//   - "false pass": share of OTHER poses' clips the checks accept.
// Ranges are only suggestions: a human decides, so a class whose dataset
// definition differs (e.g. arms overhead in "mountain") doesn't redefine a pose.
//
// With --oof (held-out classifier probabilities per clip, from
// train_model.py --oof), it also measures what guided practice actually does:
// "in pose" needs the checks to pass AND the classifier to agree it's this
// pose (app.js: probability ≥ AGREE_P or the top guess). Every clip's
// probabilities come from a model that never saw that clip's teacher.

import fs from 'node:fs';
import { ASANAS } from '../asanas.js';
import { computeFeatures } from '../pose.js';
import { scoreAsana } from '../scorer.js';
import { poolProbs } from '../classifier.js';

const KEEP = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
const unpack = (flat) => {
  const w = new Array(33);
  KEEP.forEach((i, k) => { w[i] = { x: flat[3 * k], y: flat[3 * k + 1], z: flat[3 * k + 2] }; });
  return w;
};
const q = (arr, p) => {
  const s = arr.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))] : NaN;
};
const median = (a) => q(a, 0.5);
const isRatio = (k) => /Lift|Reach|hand/.test(k);

const args = process.argv.slice(2);
const oofAt = args.indexOf('--oof');
const oof = oofAt >= 0 ? JSON.parse(fs.readFileSync(args.splice(oofAt, 2)[1], 'utf8')) : null;
const [inPath, outPath] = args;
const AGREE_P = 0.12;   // as in app.js
const clips = fs.readFileSync(inPath, 'utf8').split('\n').filter(Boolean).map((l) => {
  const c = JSON.parse(l);
  return { cls: c.cls, seq: c.seq, feats: c.frames.map((fl) => computeFeatures(unpack(fl))) };
});
const agrees = (key, clip) => {
  const raw = oof?.clips[String(clip.seq)];
  if (!raw) return false;
  const p = poolProbs(raw, oof.classes);   // as app.js does
  const i = oof.classes.indexOf(key);
  if (i < 0 || ASANAS.find((a) => a.key === key)?.trustModel === false) return true;   // rules alone
  return p[i] >= AGREE_P || p.indexOf(Math.max(...p)) === i;
};

// Per clip: a pose counts as held if at least half the held frames pass.
const passes = (asana, clip) => clip.feats.filter((f) => scoreAsana(asana, f).inPose).length >= clip.feats.length / 2;

const report = {};
for (const a of ASANAS.filter((x) => x.key)) {
  const own = clips.filter((c) => c.cls === a.key);
  if (!own.length) { report[a.id] = { clips: 0 }; continue; }
  const others = clips.filter((c) => c.cls !== a.key);
  // Values per check, per clip, with the side orientation the scorer picks.
  const values = a.checks.map(() => []);
  for (const clip of own) {
    const per = a.checks.map(() => []);
    for (const f of clip.feats) {
      const r = scoreAsana(a, f);
      r.checks.forEach((c, i) => per[i].push(c.value));
    }
    per.forEach((v, i) => values[i].push(median(v)));
  }
  const suggested = a.checks.map((c, i) => {
    const v = values[i];
    const pad = isRatio(c.f) ? 0.05 : 5;
    const round = (x) => (isRatio(c.f) ? Math.round(x * 100) / 100 : Math.round(x));
    const out = { f: c.f, min: c.min, max: c.max, p10: round(q(v, 0.1)), p50: round(q(v, 0.5)), p90: round(q(v, 0.9)) };
    if (c.min != null) out.newMin = round(q(v, 0.1) - pad);
    if (c.max != null) out.newMax = round(q(v, 0.9) + pad);
    out.inside = v.filter((x) => (c.min == null || x >= c.min) && (c.max == null || x <= c.max)).length / v.length;
    return out;
  });
  const tuned = {
    ...a,
    checks: a.checks.map((c, i) => ({
      ...c,
      ...(suggested[i].newMin != null ? { min: suggested[i].newMin } : {}),
      ...(suggested[i].newMax != null ? { max: suggested[i].newMax } : {}),
    })),
  };
  const sample = oof ? others : others.filter((_, i) => i % 3 === 0);   // a third is plenty for a quick look
  const rate = (asana, set) => set.filter((c) => passes(asana, c)).length / (set.length || 1);
  report[a.id] = {
    key: a.key, clips: own.length,
    passBefore: rate(a, own), passAfter: rate(tuned, own),
    falseBefore: rate(a, sample), falseAfter: rate(tuned, sample),
    checks: suggested,
  };
  const r = report[a.id];
  let app = '';
  if (oof) {
    const both = (set) => set.filter((c) => agrees(a.key, c) && passes(a, c)).length / (set.length || 1);
    r.appPass = both(own);
    r.appFalse = both(others);
    app = `   app: in pose ${(r.appPass * 100).toFixed(0).padStart(3)}%  false ${(r.appFalse * 100).toFixed(2)}%`;
  }
  console.error(`${a.id.padEnd(24)} ${String(own.length).padStart(4)} clips   pass ${(r.passBefore * 100).toFixed(0).padStart(3)}% → ${(r.passAfter * 100).toFixed(0).padStart(3)}%   false pass ${(r.falseBefore * 100).toFixed(1)}% → ${(r.falseAfter * 100).toFixed(1)}%${app}`);
}
if (oof) {
  const rows = Object.values(report).filter((r) => r.clips);
  const avg = (k) => rows.reduce((x, r) => x + r[k], 0) / rows.length;
  const tot = rows.reduce((x, r) => x + r.clips, 0);
  const wavg = (k) => rows.reduce((x, r) => x + r[k] * r.clips, 0) / tot;
  console.error(`\nall ${rows.length} poses: own clips judged in pose ${(wavg('appPass') * 100).toFixed(1)}% (per-pose mean ${(avg('appPass') * 100).toFixed(1)}%), other poses' clips wrongly in pose ${(avg('appFalse') * 100).toFixed(2)}%; checks alone ${(wavg('passBefore') * 100).toFixed(1)}% / ${(avg('falseBefore') * 100).toFixed(2)}%`);
  report._summary = { poses: rows.length, clips: tot, appPass: wavg('appPass'), appPassPerPose: avg('appPass'), appFalse: avg('appFalse'), rulesPass: wavg('passBefore'), rulesFalse: avg('falseBefore') };
}
if (outPath) fs.writeFileSync(outPath, JSON.stringify(report, null, 1));
