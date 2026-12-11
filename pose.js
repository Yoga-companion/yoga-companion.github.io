// pose.js
// Body measurements from MediaPipe Pose landmarks. Pure functions, shared by
// the browser and the Node tests.
//
// All angles are in degrees and computed in MediaPipe's 3D "world" space
// (metres, origin between the hips, y pointing down), so they do not depend on
// how far you stand from the camera, and turning your body to the camera
// changes them far less than flat 2D angles would.

export const LM = {
  NOSE: 0,
  L_SHOULDER: 11, R_SHOULDER: 12, L_ELBOW: 13, R_ELBOW: 14, L_WRIST: 15, R_WRIST: 16,
  L_HIP: 23, R_HIP: 24, L_KNEE: 25, R_KNEE: 26, L_ANKLE: 27, R_ANKLE: 28,
  L_HEEL: 29, R_HEEL: 30, L_FOOT: 31, R_FOOT: 32,
};

const SIDE = {
  L: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 },
  R: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28 },
};

// The bones drawn on the live overlay (face points left out on purpose).
export const BODY_CONNECTIONS = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31],
  [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
];
export const BODY_JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

const UP = [0, -1, 0];
const vec = (a, b) => [b.x - a.x, b.y - a.y, (b.z ?? 0) - (a.z ?? 0)];
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z ?? 0) + (b.z ?? 0)) / 2 });
const len = (u) => Math.hypot(u[0], u[1], u[2]);

function angle(u, w) {
  const d = len(u) * len(w);
  if (!d) return NaN;
  const c = (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / d;
  return Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI;
}

// What each feature means (also shown in the D debug panel).
//   elbow / knee    180 = straight limb
//   hip             180 = standing straight, 90 = sitting / folded
//   shoulder        0 = arm by the side, 90 = out, 180 = overhead (relative to torso)
//   armUp           direction shoulder→wrist vs straight up: 0 up, 90 level, 180 down
//   thighUp/shinUp  same, for hip→knee and knee→ankle (180 = hanging straight down)
//   torsoUp         hips→shoulders vs up: 0 upright, 90 horizontal, 180 head-down
//   legSpread       angle between the two legs (hip→ankle lines)
//   footLift        how much higher this ankle is than the other, in torso lengths
//   hipLift         how much higher the hips are than the ankles, in torso lengths
//   handReach       level distance from the hands to the feet, in torso lengths
//   handGap         distance between the two wrists, in torso lengths
//   handHeight      how far the hands are above the hips, in torso lengths
//                   (~0.8 at the chest, ~1.8 overhead, negative below the hips)
export function computeFeatures(w) {
  const f = {};
  const sm = mid(w[11], w[12]);
  const hm = mid(w[23], w[24]);
  const am = mid(w[27], w[28]);
  const torso = vec(hm, sm);
  const torsoLen = len(torso) || 1;
  f.torsoUp = angle(torso, UP);
  for (const s of ['L', 'R']) {
    const j = SIDE[s];
    const o = SIDE[s === 'L' ? 'R' : 'L'];
    f[`elbow_${s}`]    = angle(vec(w[j.elbow], w[j.shoulder]), vec(w[j.elbow], w[j.wrist]));
    f[`shoulder_${s}`] = angle(vec(w[j.shoulder], w[j.hip]), vec(w[j.shoulder], w[j.elbow]));
    f[`hip_${s}`]      = angle(vec(w[j.hip], w[j.shoulder]), vec(w[j.hip], w[j.knee]));
    f[`knee_${s}`]     = angle(vec(w[j.knee], w[j.hip]), vec(w[j.knee], w[j.ankle]));
    f[`armUp_${s}`]    = angle(vec(w[j.shoulder], w[j.wrist]), UP);
    f[`thighUp_${s}`]  = angle(vec(w[j.hip], w[j.knee]), UP);
    f[`shinUp_${s}`]   = angle(vec(w[j.knee], w[j.ankle]), UP);
    f[`footLift_${s}`] = (w[o.ankle].y - w[j.ankle].y) / torsoLen;
  }
  f.legSpread = angle(vec(w[23], w[27]), vec(w[24], w[28]));
  f.hipLift = (am.y - hm.y) / torsoLen;
  const wm = mid(w[15], w[16]);
  f.handReach = Math.hypot(wm.x - am.x, wm.z - am.z) / torsoLen;
  f.handGap = len(vec(w[15], w[16])) / torsoLen;
  f.handHeight = (hm.y - wm.y) / torsoLen;
  return f;
}

// Is enough of the body in the picture to judge a pose? A part counts as seen
// when at least one side of it is visible and inside the frame (in a side-on
// pose the far limbs are often hidden behind the near ones).
const GROUPS = { shoulders: [11, 12], hips: [23, 24], knees: [25, 26], feet: [27, 28], wrists: [15, 16] };
const NEEDED = ['shoulders', 'hips', 'knees', 'feet'];

export function bodyCoverage(img, minVis = 0.5) {
  const seen = (i) => {
    const p = img[i];
    return !!p && (p.visibility ?? 1) >= minVis &&
      p.x > -0.03 && p.x < 1.03 && p.y > -0.03 && p.y < 1.03;
  };
  const missing = Object.keys(GROUPS).filter((g) => !GROUPS[g].some(seen));
  return { ok: !NEEDED.some((g) => missing.includes(g)), missing };
}

// Landmark indices a feature is "about", so the overlay can mark the joint
// that needs attention.
export function jointsForFeature(key) {
  const [base, s] = key.split('_');
  const j = s ? SIDE[s] : null;
  switch (base) {
    case 'elbow':    return [j.elbow];
    case 'shoulder': return [j.shoulder];
    case 'hip':      return [j.hip];
    case 'knee':     return [j.knee];
    case 'armUp':    return [j.wrist];
    case 'thighUp':  return [j.knee];
    case 'shinUp':   return [j.ankle];
    case 'footLift': return [j.ankle];
    case 'torsoUp':  return [11, 12, 23, 24];
    case 'legSpread': return [27, 28];
    case 'hipLift':  return [23, 24];
    case 'handReach': return [15, 16];
    case 'handGap':   return [15, 16];
    case 'handHeight': return [15, 16];
    default:         return [];
  }
}
