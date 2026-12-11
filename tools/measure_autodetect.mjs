// tools/measure_autodetect.mjs
// What auto-detect does on real clips of teachers the model never saw, split
// by the side the camera saw them from (facing it is the hard case: depth is
// what MediaPipe judges worst).
//
//   node tools/measure_autodetect.mjs <frames.jsonl> <oof.json>
//
// For each clip, the held-out classifier probabilities (train_model.py --oof,
// averaged over the clip's held frames) are pooled as in app.js. A library
// pose is named when the pooled top is at least AUTO_MIN_P; among pooled
// poses the rule checks pick (app.js, pickByRules); and with a rule guard G,
// only when the named pose's own checks agree — its rule score, median over
// the clip's frames, at least G. Reported per view and per G: the share of
// library-pose clips that get a name, the share of named clips named right,
// and the share of clips of poses NOT in the library that get a (wrong) name.

import fs from 'node:fs';
import { ASANAS } from '../asanas.js';
import { computeFeatures } from '../pose.js';
import { scoreAsana } from '../scorer.js';
import { POOL, poolProbs } from '../classifier.js';
import { unpack, clipView } from './frames.mjs';

const AUTO_MIN_P = 0.5;                 // as in app.js
const GUARDS = [0, 0.3, 0.4, 0.5, 0.6];

const [inPath, oofPath] = process.argv.slice(2);
const oof = JSON.parse(fs.readFileSync(oofPath, 'utf8'));
const byKey = new Map(ASANAS.map((a) => [a.key, a]));
const same = (k1, k2) => k1 === k2 || POOL[k1] === k2 || POOL[k2] === k1;
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

const clips = fs.readFileSync(inPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const VIEWS = [['facing the camera (<30°)', 0, 30], ['angled (30–60°)', 30, 60], ['side-on (>60°)', 60, 91], ['all', 0, 91]];
const tally = new Map();
for (const c of clips) {
  const raw = oof.clips[String(c.seq)];
  if (!raw) continue;
  const p = poolProbs(raw, oof.classes);
  let top = 0;
  for (let i = 1; i < p.length; i++) if (p[i] > p[top]) top = i;
  const feats = c.frames.map((fl) => computeFeatures(unpack(fl)));
  const ruleScore = (a) => median(feats.map((f) => scoreAsana(a, f).score));
  let named = null, score = 0;
  const a0 = byKey.get(oof.classes[top]);
  if (a0 && p[top] >= AUTO_MIN_P) {
    // Pooled poses: the rule checks choose (as pickByRules in app.js).
    const options = [a0, ...Object.entries(POOL).filter(([, to]) => to === a0.key).map(([from]) => byKey.get(from)).filter(Boolean)];
    const scored = options.map((a) => [a, ruleScore(a)]).sort((x, y) => y[1] - x[1]);
    [named, score] = scored[0];
  }
  const view = clipView(c);
  const inLib = byKey.has(c.cls) || byKey.has(POOL[c.cls]);
  for (const [vname, lo, hi] of VIEWS) {
    if (view < lo || view >= hi) continue;
    for (const g of GUARDS) {
      const k = `${vname}|${g}`;
      const t = tally.get(k) || { lib: 0, named: 0, right: 0, other: 0, otherNamed: 0 };
      const says = named && score >= g ? named : null;
      if (inLib) {
        t.lib++;
        if (says) { t.named++; t.right += same(says.key, c.cls); }
      } else {
        t.other++;
        if (says) t.otherNamed++;
      }
      tally.set(k, t);
    }
  }
}

const pct = (a, b) => (b ? `${(100 * a / b).toFixed(1)}%` : '–').padStart(7);
const report = {};
for (const [vname] of VIEWS) {
  console.log(`\n${vname}`);
  console.log('  rule guard   clips   named   right when named   other poses named');
  for (const g of GUARDS) {
    const t = tally.get(`${vname}|${g}`);
    if (!t) continue;
    console.log(`  ${String(g).padEnd(10)} ${String(t.lib).padStart(6)} ${pct(t.named, t.lib)} ${pct(t.right, t.named)}            ${pct(t.otherNamed, t.other)}`);
    report[`${vname}|${g}`] = { clips: t.lib, named: t.named / (t.lib || 1), precision: t.right / (t.named || 1), otherNamed: t.otherNamed / (t.other || 1) };
  }
}
if (process.argv[4]) fs.writeFileSync(process.argv[4], JSON.stringify(report, null, 1));
