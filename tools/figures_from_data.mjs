// Reference figures from real people: for each āsana, the most typical held
// frame of its dataset class, seen from the āsana's camera side, turned into
// the bone directions figure.js draws (so every figure shares one style and
// one set of proportions).
//
//   node tools/figures_from_data.mjs <frames.jsonl> <out.json> [id,id,...]

import fs from 'node:fs';
import { ASANAS } from '../asanas.js';
import { classifierFeatures } from '../classifier.js';

const KEEP = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];
const SWAP = { 11: 12, 12: 11, 13: 14, 14: 13, 15: 16, 16: 15, 23: 24, 24: 23, 25: 26, 26: 25, 27: 28, 28: 27, 29: 30, 30: 29, 31: 32, 32: 31 };
const unpack = (flat) => {
  const w = new Array(33);
  KEEP.forEach((i, k) => { w[i] = { x: flat[3 * k], y: flat[3 * k + 1], z: flat[3 * k + 2] }; });
  return w;
};
const mirror = (w) => {
  const o = new Array(33);
  for (const i of KEEP) { const p = w[SWAP[i] ?? i]; o[i] = { x: -p.x, y: p.y, z: p.z }; }
  return o;
};
const sub = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z];
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
const unit = (u) => { const n = Math.hypot(...u) || 1; return u.map((v) => v / n); };
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];

// Body axes in camera space: right (along the hips), up (along the spine), forward.
function axes(w) {
  const up = unit(sub(mid(w[11], w[12]), mid(w[23], w[24])));
  const h = sub(w[24], w[23]);
  const d = h[0] * up[0] + h[1] * up[1] + h[2] * up[2];
  const right = unit(h.map((v, i) => v - d * up[i]));
  return { up, right, fwd: cross(up, right) };
}

// How well a frame shows the pose from the wanted side: for "side", the hips
// point at the camera; for "front", across it. The spine should lie across
// the picture rather than point at the camera.
function viewScore(w, view) {
  const { up, right } = axes(w);
  const spine = 1 - Math.abs(up[2]);
  return (view === 'side' ? Math.abs(right[2]) : Math.abs(right[0])) * spine;
}

const deg = (a, b) => ((Math.atan2(b.x - a.x, -(b.y - a.y)) * 180 / Math.PI) + 360) % 360;
const r1 = (x) => Math.round(x);

function toFigure(w, view) {
  // Side figures have the body's right side nearer the camera (so a standing
  // body faces screen-right, and a body on its back lies head-left: choosing
  // by facing alone would rebuild a supine body face-down); front figures
  // face the camera.
  const { fwd, right } = axes(w);
  if (view === 'side' ? right[2] > 0 : fwd[2] > 0) w = mirror(w);
  const hm = mid(w[23], w[24]), sm = mid(w[11], w[12]);
  const fig = {
    view,
    torso: r1(deg(hm, sm)),
    head: r1(deg(sm, w[0])),
    lArm: [r1(deg(w[11], w[13])), r1(deg(w[13], w[15]))],
    rArm: [r1(deg(w[12], w[14])), r1(deg(w[14], w[16]))],
    lLeg: [r1(deg(w[23], w[25])), r1(deg(w[25], w[27]))],
    rLeg: [r1(deg(w[24], w[26])), r1(deg(w[26], w[28]))],
    lFoot: r1(deg(w[27], w[31])),
    rFoot: r1(deg(w[28], w[32])),
  };
  if (view === 'front') fig.pelvis = r1((deg(hm, w[23]) - 90 + 360) % 360);
  return fig;
}

const [, , inPath, outPath, only] = process.argv;
const want = only ? new Set(only.split(',')) : null;
const byClass = new Map();
for (const line of fs.readFileSync(inPath, 'utf8').split('\n')) {
  if (!line) continue;
  const c = JSON.parse(line);
  if (!byClass.has(c.cls)) byClass.set(c.cls, []);
  // Two frames per clip (late in the held stretch), so no clip dominates.
  const fr = c.frames;
  for (const k of [Math.floor(fr.length * 0.6), fr.length - 1]) if (fr[k]) byClass.get(c.cls).push(unpack(fr[k]));
}

const out = {};
for (const a of ASANAS) {
  if (!a.key || (want && !want.has(a.id))) continue;
  const frames = byClass.get(a.key) ?? [];
  if (!frames.length) continue;
  // Candidates: the frames best showing the wanted side.
  const scored = frames.map((w) => ({ w, v: viewScore(w, a.camera) })).sort((p, q) => q.v - p.v);
  const good = scored.filter((s) => s.v >= 0.75);
  const cand = (good.length >= 12 ? good : scored.slice(0, 12)).map((s) => s.w);
  // Medoid in the classifier's (view-independent) feature space.
  const feats = cand.map((w) => {
    const ww = axes(w).right[2] > 0 ? mirror(w) : w;
    return classifierFeatures(ww);
  });
  let best = 0, bestD = Infinity;
  feats.forEach((fi, i) => {
    if (!fi) return;
    let d = 0;
    for (const fj of feats) { if (!fj) continue; let s = 0; for (let k = 0; k < 48; k++) s += (fi[k] - fj[k]) ** 2; d += Math.sqrt(s); }
    if (d < bestD) { bestD = d; best = i; }
  });
  out[a.id] = { figure: toFigure(cand[best], a.camera), frames: frames.length, viewQuality: +viewScore(cand[best], a.camera).toFixed(2) };
}
fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
console.error(`${Object.keys(out).length} figures`);
