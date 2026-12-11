// classifier.js
// Which āsana is this? A small neural network trained on MediaPipe world
// landmarks of real people (the 3DYoga90 dataset: ~5,500 clips from public
// yoga videos, 90 poses). Shared by the browser and the training tools, so
// both compute exactly the same features.
//
// The features describe the body in its own frame of reference, so they do
// not change when you turn towards or away from the camera:
//   - 15 joints in a body-fixed frame (origin between the hips, "up" along
//     the spine, "right" along the hips), in torso lengths
//   - which way gravity points in that frame (standing vs lying vs upside down)
//   - the joint angles from pose.js

import { computeFeatures } from './pose.js';

// Classes the model can't tell apart, pooled into one (app.js and the
// measuring tools): the dataset's "half-way lift" clips are mostly full
// forward folds (see the calibrateNote in tools/data/content.json). Which of
// the pooled poses it is, the rule checks decide.
export const POOL = { 'half-way-lift': 'standing-forward-bend' };

// Probabilities with each pooled class added into the one it joins.
export function poolProbs(p, classes) {
  const out = Array.from(p);
  for (const [from, to] of Object.entries(POOL)) {
    const i = classes.indexOf(from), j = classes.indexOf(to);
    if (i >= 0 && j >= 0) { out[j] += out[i]; out[i] = 0; }
  }
  return out;
}

export const CLS_POINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 31, 32];
const ANGLE_KEYS = [
  'torsoUp', 'legSpread',
  'elbow_L', 'elbow_R', 'shoulder_L', 'shoulder_R', 'hip_L', 'hip_R', 'knee_L', 'knee_R',
  'armUp_L', 'armUp_R', 'thighUp_L', 'thighUp_R', 'shinUp_L', 'shinUp_R',
];
const RATIO_KEYS = ['footLift_L', 'footLift_R', 'hipLift', 'handReach'];
export const N_FEATURES = CLS_POINTS.length * 3 + 3 + ANGLE_KEYS.length + RATIO_KEYS.length;

const sub = (a, b) => [a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0)];
const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const scale = (u, k) => [u[0] * k, u[1] * k, u[2] * k];
const norm = (u) => Math.hypot(u[0], u[1], u[2]);
const unit = (u) => { const n = norm(u) || 1; return scale(u, 1 / n); };
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// `w`: 33 world landmarks {x, y, z} (metres, y down). Returns a Float32Array,
// or null when the body is too degenerate to describe.
export function classifierFeatures(w, f = computeFeatures(w)) {
  const hm = { x: (w[23].x + w[24].x) / 2, y: (w[23].y + w[24].y) / 2, z: ((w[23].z ?? 0) + (w[24].z ?? 0)) / 2 };
  const sm = { x: (w[11].x + w[12].x) / 2, y: (w[11].y + w[12].y) / 2, z: ((w[11].z ?? 0) + (w[12].z ?? 0)) / 2 };
  const spine = sub(sm, hm);
  const torso = norm(spine);
  if (!(torso > 1e-3)) return null;
  const up = scale(spine, 1 / torso);
  // "Right" from the hips and shoulders together, made perpendicular to the spine.
  const hips = sub(w[24], w[23]), shoulders = sub(w[12], w[11]);
  const across = [0, 1, 2].map((i) => hips[i] + 0.5 * shoulders[i]);
  const along = dot(across, up);
  const r0 = [0, 1, 2].map((i) => across[i] - up[i] * along);
  if (!(norm(r0) > 1e-4)) return null;
  const right = unit(r0);
  const fwd = cross(up, right);

  const out = new Float32Array(N_FEATURES);
  let k = 0;
  for (const i of CLS_POINTS) {
    const d = sub(w[i], hm);
    out[k++] = clamp(dot(d, right) / torso, -4, 4);
    out[k++] = clamp(dot(d, up) / torso, -4, 4);
    out[k++] = clamp(dot(d, fwd) / torso, -4, 4);
  }
  const g = [0, -1, 0];                       // world "up" (y points down)
  out[k++] = dot(g, right); out[k++] = dot(g, up); out[k++] = dot(g, fwd);
  for (const key of ANGLE_KEYS) out[k++] = Number.isFinite(f[key]) ? f[key] / 180 : 0.5;
  for (const key of RATIO_KEYS) out[k++] = Number.isFinite(f[key]) ? clamp(f[key], -3, 3) : 0;
  return out;
}

// ------------------------------------------------------------------ model
// models/asana_mlp.json: { classes, mean, std, layers: [{ w, b, rows, cols }] }
// with weights stored as base64 little-endian float32.
function b64ToF32(s) {
  const bin = typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('binary');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

export function loadModel(json) {
  return {
    classes: json.classes,
    mean: Float32Array.from(json.mean),
    std: Float32Array.from(json.std),
    layers: json.layers.map((l) => ({ w: b64ToF32(l.w), b: b64ToF32(l.b), rows: l.rows, cols: l.cols })),
    meta: json.meta ?? {},
  };
}

// Class probabilities for one feature vector.
export function predict(model, x) {
  let h = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) h[i] = (x[i] - model.mean[i]) / model.std[i];
  model.layers.forEach((L, li) => {
    const o = new Float32Array(L.rows);
    for (let r = 0; r < L.rows; r++) {
      let s = L.b[r];
      const off = r * L.cols;
      for (let c = 0; c < L.cols; c++) s += L.w[off + c] * h[c];
      o[r] = li < model.layers.length - 1 ? Math.max(0, s) : s;
    }
    h = o;
  });
  let m = -Infinity;
  for (const v of h) m = Math.max(m, v);
  let z = 0;
  const p = new Float32Array(h.length);
  for (let i = 0; i < h.length; i++) { p[i] = Math.exp(h[i] - m); z += p[i]; }
  for (let i = 0; i < h.length; i++) p[i] /= z;
  return p;
}
