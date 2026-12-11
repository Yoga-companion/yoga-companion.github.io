// tools/frames.mjs
// Reading the frames written by extract_3dyoga90.py: 17 body points per
// frame, MediaPipe world landmarks (metres, origin between the hips, y down,
// z the camera's depth).

export const KEEP = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];

export function unpack(flat) {
  const w = new Array(33);
  KEEP.forEach((i, k) => { w[i] = { x: flat[3 * k], y: flat[3 * k + 1], z: flat[3 * k + 2] }; });
  return w;
}

// From which side the camera saw the body: 0° facing it (or its back), 90°
// side-on. The landmarks are aligned with the camera, z being depth, so this
// is the angle between the body's left-right axis and the picture.
export function viewAngle(w) {
  const r = ['x', 'y', 'z'].map((k) => w[24][k] - w[23][k] + 0.5 * (w[12][k] - w[11][k]));
  const n = Math.hypot(...r) || 1;
  return Math.asin(Math.min(1, Math.abs(r[2]) / n)) * 180 / Math.PI;
}

// A clip's view: the median over its frames.
export function clipView(clip) {
  const v = clip.frames.map((f) => viewAngle(unpack(f))).sort((a, b) => a - b);
  return v[Math.floor(v.length / 2)] ?? 45;
}
