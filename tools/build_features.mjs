// Features for training the āsana classifier, computed with the very same
// code the browser runs (classifier.js / pose.js).
//
//   node tools/build_features.mjs <frames.jsonl> <out prefix> [copies=3]
//   VIEW_AUG=0 turns off the change of viewpoint (for comparison).
//
// Writes <prefix>.f32 (rows × N_FEATURES float32) and <prefix>.json (labels,
// clip ids, groups, whether each row is an augmented copy, and from which
// side the camera saw the clip — see frames.mjs, viewAngle).
//
// Augmentation imitates what differs between a recorded yoga video and a
// living room: the camera tilted up or down (phone on the floor, laptop on a
// table), tracking jitter, different body proportions, practising on the
// other side (mirror), and — half the copies — the camera on another side of
// the body (seenFrom). MediaPipe judges depth, the camera's z, far worse than
// left-right and up-down, so a pose filmed side-on and then practised facing
// the camera reaches the classifier with its front-back shape blurred.
//
// Each original frame also gets four STRESS copies that are never trained
// on, only tested (aug = 2, 3, 4, 5): a camera tilted further than training
// saw, heavy tracking jitter, one limb badly mis-tracked (as when it is
// hidden behind furniture or the body), and the body turned to face the
// camera with its depth flattened.

import fs from 'node:fs';
import readline from 'node:readline';
import { classifierFeatures, N_FEATURES } from '../classifier.js';
import { KEEP, unpack, clipView } from './frames.mjs';
const SWAP = { 11: 12, 12: 11, 13: 14, 14: 13, 15: 16, 16: 15, 23: 24, 24: 23, 25: 26, 26: 25, 27: 28, 28: 27, 29: 30, 30: 29, 31: 32, 32: 31 };

const [, , inPath, outPrefix, copiesArg] = process.argv;
const COPIES = Number(copiesArg ?? 3);
const VIEW_AUG = process.env.VIEW_AUG !== '0';

let seed = 12345;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());

const LIMBS = [[13, 15], [14, 16], [25, 27, 29, 31], [26, 28, 30, 32]];
function corruptLimb(w) {
  const limb = LIMBS[Math.floor(rand() * LIMBS.length)];
  const out = w.slice();
  for (const i of limb) out[i] = { x: w[i].x + 0.08 * gauss(), y: w[i].y + 0.08 * gauss(), z: w[i].z + 0.08 * gauss() };
  return out;
}

// The body seen by a camera on another side: turned by `yaw` about the
// vertical, then with depth judged as poorly as MediaPipe judges it —
// squashed (k), jittered, and one limb placed wrongly in depth (a bent knee
// read as pointing forward rather than out to the side).
function seenFrom(w, { yaw, k, noise, limb }) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const out = new Array(33);
  for (const i of KEEP) {
    const p = w[i];
    out[i] = { x: p.x * c + p.z * s, y: p.y, z: (-p.x * s + p.z * c) * k + noise * gauss() };
  }
  if (limb > 0) {
    const shift = limb * gauss();
    for (const i of LIMBS[Math.floor(rand() * LIMBS.length)]) out[i] = { ...out[i], z: out[i].z + shift };
  }
  return out;
}
// The yaw that turns the body to face the camera.
function faceYaw(w) {
  const rx = w[24].x - w[23].x + 0.5 * (w[12].x - w[11].x);
  const rz = w[24].z - w[23].z + 0.5 * (w[12].z - w[11].z);
  return Math.atan2(rz, rx);
}

function augment(w, { mirror, pitch, roll, noise, sx, sy, sz }) {
  const out = new Array(33);
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  for (const i of KEEP) {
    const src = w[mirror ? SWAP[i] ?? i : i];
    let x = (mirror ? -src.x : src.x) * sx, y = src.y * sy, z = src.z * sz;
    // pitch about x, then roll about z
    [y, z] = [y * cp - z * sp, y * sp + z * cp];
    [x, y] = [x * cr - y * sr, x * sr + y * cr];
    out[i] = { x: x + noise * gauss(), y: y + noise * gauss(), z: z + noise * gauss() };
  }
  return out;
}

const rows = [];
const meta = { classes: [], label: [], seq: [], group: [], video: [], aug: [], split: [], view: [] };
const classIndex = new Map();

const rl = readline.createInterface({ input: fs.createReadStream(inPath) });
for await (const line of rl) {
  if (!line.trim()) continue;
  const clip = JSON.parse(line);
  if (!classIndex.has(clip.cls)) { classIndex.set(clip.cls, meta.classes.length); meta.classes.push(clip.cls); }
  const label = classIndex.get(clip.cls);
  const view = Math.round(clipView(clip));
  for (const flat of clip.frames) {
    const w = unpack(flat);
    const variants = [{ w, aug: 0 }];
    for (let c = 0; c < COPIES; c++) {
      const base = VIEW_AUG && rand() < 0.5
        ? seenFrom(w, { yaw: rand() * 2 * Math.PI, k: 0.45 + 0.55 * rand(), noise: 0.04 * rand(), limb: rand() < 0.5 ? 0.08 * rand() : 0 })
        : w;
      variants.push({
        aug: 1,
        w: augment(base, {
          mirror: c % 2 === 0,
          pitch: (rand() * 2 - 1) * 15 * Math.PI / 180,
          roll: (rand() * 2 - 1) * 10 * Math.PI / 180,
          noise: 0.004 + 0.012 * rand(),
          sx: 0.92 + 0.16 * rand(), sy: 0.92 + 0.16 * rand(), sz: 0.85 + 0.3 * rand(),
        }),
      });
    }
    variants.push(
      { aug: 2, w: augment(w, { mirror: false, pitch: (rand() < 0.5 ? -1 : 1) * (15 + 10 * rand()) * Math.PI / 180, roll: (rand() * 2 - 1) * 8 * Math.PI / 180, noise: 0, sx: 1, sy: 1, sz: 1 }) },
      { aug: 3, w: augment(w, { mirror: false, pitch: 0, roll: 0, noise: 0.03, sx: 1, sy: 1, sz: 1 }) },
      { aug: 4, w: corruptLimb(w) },
      { aug: 5, w: seenFrom(w, { yaw: faceYaw(w), k: 0.5, noise: 0.02, limb: 0.05 }) },
    );
    for (const v of variants) {
      const x = classifierFeatures(v.w);
      if (!x) continue;
      rows.push(x);
      meta.label.push(label); meta.seq.push(clip.seq); meta.group.push(clip.source);
      meta.video.push(clip.video); meta.aug.push(v.aug); meta.split.push(clip.split); meta.view.push(view);
    }
  }
}

const buf = new Float32Array(rows.length * N_FEATURES);
rows.forEach((r, i) => buf.set(r, i * N_FEATURES));
fs.writeFileSync(`${outPrefix}.f32`, Buffer.from(buf.buffer));
fs.writeFileSync(`${outPrefix}.json`, JSON.stringify({ nFeatures: N_FEATURES, ...meta }));
console.error(`${rows.length} rows × ${N_FEATURES} features, ${meta.classes.length} classes`);
