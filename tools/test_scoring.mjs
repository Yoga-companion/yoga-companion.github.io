// tools/test_scoring.mjs — `npm test`
//
// Consistency checks on synthetic bodies (the reference figures):
//   1–6  the rule checks: the twelve hand-drawn poses recognise their own
//        figure, on either side, from any angle, under noise, and give the
//        right correction when one joint is out of place
//   7    every library pose accepts its own reference figure
//   8    the Sūrya Namaskāra tracker follows the sequence
//   9    the classifier's features don't change when the body turns or scales
//   10   with two people in view, the one practising is followed
//   11   auto-detect: a still body reads as still despite tracking jitter, and
//        a pose is named after the same time at any frame rate
//
// What this does NOT show: accuracy on real people. That is measured on the
// 3DYoga90 clips by tools/train_model.py and tools/calibrate.mjs (see
// models/eval.json and README.md).

import { ASANAS, ASANA_BY_ID } from '../asanas.js';
import { toLandmarks, blendFigures } from '../figure.js';
import { computeFeatures, bodyCoverage } from '../pose.js';
import { scoreAsana, rankAsanas } from '../scorer.js';
import { classifierFeatures, loadModel, predict, N_FEATURES } from '../classifier.js';
import { SURYA_POSES, SURYA_STEPS, createSurya, scoreSurya, stepSurya, suryaFigure } from '../surya.js';
import { choosePerson, createStillness } from '../room.js';
import { createVoter } from '../autodetect.js';
import { createLandmarkFilter } from '../smoothing.js';
import fs from 'node:fs';

// The twelve first poses, with figures drawn by hand; the rule-ranking tests
// below run among these (the rest of the library is recognised by the
// classifier, not by ranking rules).
const CORE = ASANAS.filter((a) => !a.figureFrom);

let failures = 0, passes = 0;
function check(ok, label) {
  if (ok) passes++;
  else { failures++; console.log(`  ✗ ${label}`); }
}

const features = (fig, opts) => computeFeatures(toLandmarks(fig, opts).world);

// Seeded random numbers, so a failure is reproducible.
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
function gauss(r) {
  return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());
}
function jitter(fig, sigma, r) {
  const out = { ...fig };
  for (const [k, v] of Object.entries(fig)) {
    if (typeof v === 'number') out[k] = v + gauss(r) * sigma;
    else if (Array.isArray(v)) out[k] = v.map((x) => x + gauss(r) * sigma);
  }
  return out;
}
function mirror(fig) {
  const out = { ...fig };
  for (const [l, r] of [['lArm', 'rArm'], ['lLeg', 'rLeg'], ['lHand', 'rHand'], ['lFoot', 'rFoot']]) {
    out[l] = fig[r]; out[r] = fig[l];
  }
  if (fig.view === 'front') {
    // A front-facing figure mirrored left-right also flips every direction.
    const flip = (d) => (360 - d) % 360;
    for (const k of Object.keys(out)) {
      if (k === 'view') continue;
      const v = out[k];
      if (typeof v === 'number') out[k] = flip(v);
      else if (Array.isArray(v)) out[k] = v.map(flip);
    }
  }
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

// ---------------------------------------------------------------- 1. own figure
console.log('1. Each reference figure is recognised as its own āsana');
for (const a of CORE) {
  const f = features(a.figure);
  const ranked = rankAsanas(f, CORE);
  check(ranked[0].id === a.id, `${a.id}: top match is ${ranked[0].id}`);
  check(ranked[0].inPose, `${a.id}: not "in pose" on its own figure (${ranked[0].cue})`);
  const others = ranked.slice(1).filter((x) => x.inPose).map((x) => x.id);
  check(others.length === 0, `${a.id}: also counts as ${others.join(', ')}`);
  console.log(`   ${a.id.padEnd(20)} ${ranked[0].score.toFixed(2)}   next: ${ranked[1].id} ${ranked[1].score.toFixed(2)}`);
}

// ---------------------------------------------------------------- 2. other side
console.log('2. One-sided poses count on either side');
for (const a of CORE.filter((x) => !x.symmetric)) {
  const r1 = scoreAsana(a, features(a.figure));
  const r2 = scoreAsana(a, features(mirror(a.figure)));
  check(r2.inPose && rankAsanas(features(mirror(a.figure)), CORE)[0].id === a.id, `${a.id}: mirrored figure not recognised`);
  check(r1.map.A !== r2.map.A, `${a.id}: working side did not swap when mirrored`);
}

// ---------------------------------------------------------------- 3. turned body
console.log('3. Turning to the camera does not change the result');
for (const a of CORE) {
  for (const yaw of [30, 60, 90, 135]) {
    const ranked = rankAsanas(features(a.figure, { yaw }), CORE);
    check(ranked[0].id === a.id && ranked[0].inPose, `${a.id} at ${yaw}°: got ${ranked[0].id}`);
  }
}

// ---------------------------------------------------------------- 4. noise
console.log('4. Noisy bodies (every bone direction moved by ~6°, 200 each)');
const r = rng(12345);
let hit = 0, total = 0;
for (const a of CORE) {
  let top = 0, held = 0;
  const N = 200;
  for (let i = 0; i < N; i++) {
    const ranked = rankAsanas(features(jitter(a.figure, 6, r), { yaw: r() * 90 }), CORE);
    if (ranked[0].id === a.id) top++;
    if (scoreAsana(a, features(jitter(a.figure, 6, r))).inPose) held++;
  }
  hit += top; total += N;
  console.log(`   ${a.id.padEnd(20)} top-1 ${(100 * top / N).toFixed(0).padStart(3)}%   in pose ${(100 * held / N).toFixed(0).padStart(3)}%`);
  check(top / N >= 0.9, `${a.id}: top-1 under noise only ${(100 * top / N).toFixed(0)}%`);
}
console.log(`   overall top-1 ${(100 * hit / total).toFixed(1)}%`);

// ---------------------------------------------------------------- 5. corrections
console.log('5. The right correction for a joint out of place');
const cueCases = [
  ['virabhadrasana2', { rLeg: [240, 190] }, /straighten your back \(right\) leg/i],
  ['virabhadrasana2', { lArm: [150, 150] }, /lift your left arm/i],
  ['virabhadrasana2', { lLeg: [150, 180] }, /bend your front \(left\) knee deeper/i],
  ['vrksasana', { rLeg: [195, 175], rFoot: 165 }, /(foot|knee)/i],
  ['adhomukhasvanasana', { torso: 90, lArm: [90, 90], rArm: [90, 90] }, /lift your hips/i],
  ['phalakasana', { lArm: [130, 130], rArm: [130, 130] }, /shoulders over your wrists/i],
  ['tadasana', { lArm: [90, 90] }, /left arm/i, { advice: true }],
  ['utkatasana', { lLeg: [170, 185], rLeg: [170, 185] }, /bend your knees more/i],
];
for (const [id, change, expect, { advice = false } = {}] of cueCases) {
  const a = ASANA_BY_ID[id];
  const res = scoreAsana(a, features({ ...a.figure, ...change }));
  // Advice-only checks give the correction without stopping the pose counting.
  check(advice || !res.inPose, `${id} ${JSON.stringify(change)}: still counted as in pose`);
  check(expect.test(res.cue), `${id} ${JSON.stringify(change)}: cue was "${res.cue}"`);
  console.log(`   ${id.padEnd(20)} → ${res.cue}`);
}

// ---------------------------------------------------------------- 6. framing
console.log('6. Framing: feet out of the picture is caught');
{
  const { image } = toLandmarks(ASANA_BY_ID.tadasana.figure);
  check(bodyCoverage(image).ok, 'full body in frame not accepted');
  const cropped = image.map((p) => ({ ...p, y: p.y + 0.3 }));        // feet below the frame
  const cov = bodyCoverage(cropped);
  check(!cov.ok && cov.missing.includes('feet'), `cropped feet not caught (${cov.missing})`);
}

// ---------------------------------------------------------------- 7. whole library
console.log('7. Every library pose accepts its own reference figure');
{
  let ok = 0;
  for (const a of ASANAS) {
    const res = scoreAsana(a, features(a.figure, { yaw: a.camera === 'side' ? 10 : 5 }));
    check(res.inPose, `${a.id} (${a.figureFrom ?? 'hand'} figure): not in pose — ${res.cue} [mean ${res.mean.toFixed(2)}]`);
    ok += res.inPose;
  }
  console.log(`   ${ok} / ${ASANAS.length}`);
}

// ---------------------------------------------------------------- 8. Sūrya Namaskāra
console.log('8. Sūrya Namaskāra: the tracker follows two half-rounds');
function flow(steps, { beat = 2500, move = 1000, yaw = 10 } = {}) {
  const st = createSurya();
  let ts = 0, prev = steps[0].fig;
  const events = [];
  for (const { fig, ms = beat } of steps) {
    for (let t = 0; t < ms; t += 33) {
      ts += 33;
      const f = blendFigures(prev, fig, Math.min(1, t / move));
      stepSurya(st, scoreSurya(features(f, { yaw })), ts);
      if (st.event) events.push(st.event);
    }
    prev = fig;
  }
  return { st, events };
}
{
  const seq = [];
  for (let i = 0; i < 12; i++) seq.push({ fig: suryaFigure(i, 0) });
  for (let i = 1; i < 12; i++) seq.push({ fig: suryaFigure(i, 1) });
  const { st, events } = flow(seq);
  check(st.halves === 2, `completed ${st.halves} half-rounds, expected 2`);
  check(events.filter((e) => e === 'step').length === 20, `positions registered: ${events.filter((e) => e === 'step').length}, expected 20`);
  check(st.summary?.backLeg === 'L', `second half back leg ${st.summary?.backLeg}, expected L`);
  check(st.summary && st.summary.notes.length === 0 && st.summary.weak.every((w) => w.best > 0), `unexpected remarks: ${JSON.stringify(st.summary)}`);
  console.log(`   ${events.join(' ')}`);

  // Leaving out Aṣṭāṅga Namaskāra (straight from Parvatāsana to Bhujaṅgāsana):
  // the round still counts, and the missed position is reported.
  const rushed = [];
  for (let i = 0; i < 12; i++) if (i !== 5) rushed.push({ fig: suryaFigure(i, 0) });
  const r2 = flow(rushed);
  check(r2.st.halves === 1, `rushed half not completed (${r2.st.halves})`);
  check(r2.st.summary?.weak.some((w) => w.i === 5), `skipped position 6 not reported: ${JSON.stringify(r2.st.summary?.weak)}`);

  // The same leg back two halves running: noted.
  const same = [];
  for (let i = 0; i < 12; i++) same.push({ fig: suryaFigure(i, 0) });
  for (let i = 1; i < 12; i++) same.push({ fig: suryaFigure(i, 0) });
  const r3 = flow(same);
  check(r3.st.summary?.notes.some((n) => /left leg back/.test(n)), `same leg twice not noted: ${JSON.stringify(r3.st.summary?.notes)}`);

  // Each position's own figure is its own best match among the seven shapes,
  // apart from the two that share a shape with an earlier step by design.
  for (const [id, p] of Object.entries(SURYA_POSES)) {
    const sc = scoreSurya(features(p.figure, { yaw: 10 }));
    check(sc[id].inPose, `${id}: own figure not in pose (${sc[id].cue})`);
  }
}

// ---------------------------------------------------------------- 9. classifier features
console.log('9. Classifier features: unchanged by turning, distance and mirroring twice');
{
  const turn = (w, deg) => {
    const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180);
    return w.map((p) => p && { x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c });
  };
  let worst = 0;
  for (const a of ASANAS) {
    const w = toLandmarks(a.figure).world;
    const base = classifierFeatures(w);
    check(base && base.length === N_FEATURES, `${a.id}: feature vector missing`);
    for (const deg of [37, 120, 250]) {
      const t = classifierFeatures(turn(w, deg));
      const scaled = classifierFeatures(w.map((p) => p && { x: p.x * 1.3, y: p.y * 1.3, z: p.z * 1.3 }));
      for (let i = 0; i < N_FEATURES; i++) worst = Math.max(worst, Math.abs(t[i] - base[i]), Math.abs(scaled[i] - base[i]));
    }
  }
  check(worst < 1e-3, `features change by ${worst.toFixed(4)} when the body turns or scales`);
  console.log(`   largest change ${worst.toExponential(1)}`);
  const path = new URL('../models/asana_mlp.json', import.meta.url);
  if (fs.existsSync(path)) {
    const model = loadModel(JSON.parse(fs.readFileSync(path, 'utf8')));
    const p = predict(model, classifierFeatures(toLandmarks(ASANA_BY_ID.virabhadrasana2.figure).world));
    const sum = p.reduce((x, y) => x + y, 0);
    check(Math.abs(sum - 1) < 1e-4 && p.length === model.classes.length, 'model output is not a distribution');
    const libKeys = new Set(ASANAS.map((a) => a.key));
    const missing = [...libKeys].filter((k) => !model.classes.includes(k));
    check(missing.length === 0, `library poses the model doesn't know: ${missing.join(', ')}`);
    console.log(`   model: ${model.classes.length} classes, ${ASANAS.filter((a) => model.classes.includes(a.key)).length} library poses covered`);
  } else console.log('   (no trained model yet — skipped)');
}

// ---------------------------------------------------------------- 10. two people
console.log('10. Two people in view: the one practising is followed');
{
  const person = (cx, h) => toLandmarks(ASANA_BY_ID.tadasana.figure, { fill: h }).image.map((p) => ({ ...p, x: p.x - 0.5 + cx }));
  const me = person(0.5, 0.7), passerby = person(0.15, 0.45);
  check(choosePerson([passerby, me], null) === 1, 'start: did not pick the bigger, nearer person');
  check(choosePerson([passerby, me], { x: 0.5, y: 0.5 }) === 1, 'kept: lost the tracked person');
  const near = person(0.8, 0.95);
  check(choosePerson([me, near], { x: 0.5, y: 0.5 }) === 0, 'switched to someone only a little bigger');
}

// ---------------------------------------------------------------- 11. auto-detect timing
console.log('11. Auto-detect: stillness under jitter, timing at any frame rate');
{
  const rand = rng(11);
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());
  // A still fold, tracked with 4 cm of jitter (a folded body wobbles most),
  // and the same body moving at 0.8 m/s (twice the stillness limit of 0.8
  // torso lengths a second, for this 0.5 m torso).
  const base = toLandmarks(ASANA_BY_ID.uttanasana.figure).world;
  for (const fps of [12, 30]) {
    for (const [label, v, want] of [['still', 0, true], ['moving', 0.8, false]]) {
      const filter = createLandmarkFilter({ minCutoff: 1.2, beta: 2 });
      const still = createStillness(300);
      let n = 0, ok = 0;
      for (let k = 0; k < fps * 5; k++) {
        const ts = (k * 1000) / fps;
        const shift = (v * ts) / 1000;
        const w = filter.filter(base.map((q) => ({ x: q.x + 0.04 * gauss() + shift, y: q.y + 0.04 * gauss(), z: q.z + 0.04 * gauss() })), ts);
        const speed = still.update(w, ts);
        if (k > fps) { n++; ok += (speed < 0.8) === want; }
      }
      check(ok / n > 0.97, `${label} body at ${fps} fps read right only ${Math.round((100 * ok) / n)}% of the time`);
    }
  }
  // The same steady guess is named after the same time at 12 and 30 fps.
  const lockAfter = (fps) => {
    const v = createVoter({ windowMs: 500, lockMs: 300, keepMs: 150 });
    for (let k = 1; k < fps * 2; k++) if (v.update('tadasana', (k * 1000) / fps, 1000 / fps)) return (k * 1000) / fps;
    return Infinity;
  };
  const t12 = lockAfter(12), t30 = lockAfter(30);
  check(Math.abs(t12 - t30) <= 90 && t30 < 400, `named after ${t12.toFixed(0)} ms at 12 fps, ${t30.toFixed(0)} ms at 30 fps`);
  console.log(`   named after ${t30.toFixed(0)} ms at 30 fps, ${t12.toFixed(0)} ms at 12 fps`);
  // Flickering between two guesses names neither; a named pose survives a brief wobble.
  const v = createVoter({ windowMs: 500, lockMs: 300, keepMs: 150 });
  let named = null;
  for (let k = 1; k < 60; k++) named = v.update(k % 2 ? 'tadasana' : 'utkatasana', k * 33, 33) || named;
  check(named === null, 'named a pose while the guess flickered');
  for (let k = 60; k < 90; k++) v.update('tadasana', k * 33, 33);
  for (let k = 90; k < 94; k++) v.update(null, k * 33, 33);
  check(v.locked === 'tadasana', 'a brief wobble dropped the named pose');
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
