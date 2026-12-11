// figure.js
// Reference bodies for each āsana. A pose is written as a handful of bone
// directions (forward kinematics on an average adult's proportions) and is
// used three ways:
//   figureSVG()    an ink silhouette on parchment for the Learn cards
//   toLandmarks()  MediaPipe-shaped landmarks, for the tests and the demo
//   solveFigure()  the joint positions themselves
//
// Directions are screen degrees: 0 = up, 90 = right, 180 = down, 270 = left.
// "front" figures face the camera (the person's left is on the image's right);
// "side" figures face screen-right (their right side is nearer the camera).
// Optional: armsIn (0–1) draws the hands in to the midline in side views;
// lean (degrees) tips a front view's torso toward the camera, for forward
// bends seen from the front (drawn foreshortened).

const SEG = {
  shoulderHalf: 0.19, hipHalf: 0.11, torso: 0.50, neck: 0.25,
  upperArm: 0.29, foreArm: 0.26, hand: 0.09,
  thigh: 0.44, shin: 0.43, foot: 0.16,
};

export function dir(deg) {
  const r = deg * Math.PI / 180;
  return [Math.sin(r), -Math.cos(r)];
}
const add = (p, d, k) => ({ x: p.x + d[0] * k, y: p.y + d[1] * k, z: p.z });

export function solveFigure(fig) {
  const side = fig.view === 'side';
  const hip = { x: 0, y: 0, z: 0 };
  const lean = !side && fig.lean ? fig.lean * Math.PI / 180 : 0;
  const td = dir(fig.torso);
  // MediaPipe world z: smaller is nearer the camera.
  const sh = { x: td[0] * SEG.torso * Math.cos(lean), y: td[1] * SEG.torso * Math.cos(lean), z: -SEG.torso * Math.sin(lean) };
  const P = { hipMid: hip, shoulderMid: sh, head: add(sh, dir(fig.head ?? fig.torso), SEG.neck) };
  if (side) {
    // MediaPipe world z: smaller is nearer the camera.
    P.lShoulder = { ...sh, z: SEG.shoulderHalf };
    P.rShoulder = { ...sh, z: -SEG.shoulderHalf };
    P.lHip = { ...hip, z: SEG.hipHalf };
    P.rHip = { ...hip, z: -SEG.hipHalf };
  } else {
    const across = dir(fig.torso + 90);
    P.lShoulder = add(sh, across, SEG.shoulderHalf);
    P.rShoulder = add(sh, across, -SEG.shoulderHalf);
    const pelvis = dir((fig.pelvis ?? 0) + 90);
    P.lHip = add(hip, pelvis, SEG.hipHalf);
    P.rHip = add(hip, pelvis, -SEG.hipHalf);
  }
  for (const s of ['l', 'r']) {
    const [upper, fore] = fig[`${s}Arm`];
    const [thigh, shin] = fig[`${s}Leg`];
    P[`${s}Elbow`] = add(P[`${s}Shoulder`], dir(upper), SEG.upperArm);
    P[`${s}Wrist`] = add(P[`${s}Elbow`], dir(fore), SEG.foreArm);
    P[`${s}Hand`]  = add(P[`${s}Wrist`], dir(fig[`${s}Hand`] ?? fore), SEG.hand);
    if (side && fig.armsIn) {
      // Hands drawn in toward the midline (palms together, hands clasped).
      P[`${s}Elbow`].z *= 1 - 0.4 * fig.armsIn;
      P[`${s}Wrist`].z *= 1 - 0.9 * fig.armsIn;
      P[`${s}Hand`].z *= 1 - 0.9 * fig.armsIn;
    }
    P[`${s}Knee`]  = add(P[`${s}Hip`], dir(thigh), SEG.thigh);
    P[`${s}Ankle`] = add(P[`${s}Knee`], dir(shin), SEG.shin);
    const foot = fig[`${s}Foot`] ?? (side ? 105 : (s === 'l' ? 165 : 195));
    P[`${s}Toe`]  = add(P[`${s}Ankle`], dir(foot), side ? SEG.foot : 0.08);
    P[`${s}Heel`] = add(P[`${s}Ankle`], dir(foot + 140), 0.06);
  }
  return P;
}

// ---------------------------------------------------------------- landmarks
const LANDMARK_OF = {
  head: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  lShoulder: [11], rShoulder: [12], lElbow: [13], rElbow: [14],
  lWrist: [15], rWrist: [16], lHand: [17, 19, 21], rHand: [18, 20, 22],
  lHip: [23], rHip: [24], lKnee: [25], rKnee: [26], lAnkle: [27], rAnkle: [28],
  lHeel: [29], rHeel: [30], lToe: [31], rToe: [32],
};

// MediaPipe-shaped output for a figure: `world` in metres about the hips,
// `image` normalised to a frame of the given aspect (width / height).
// `yaw` turns the body about the vertical axis, as if the person turned.
export function toLandmarks(fig, { yaw = 0, aspect = 16 / 9, fill = 0.78 } = {}) {
  const P = solveFigure(fig);
  const c = Math.cos(yaw * Math.PI / 180), s = Math.sin(yaw * Math.PI / 180);
  const world = new Array(33);
  for (const [name, ids] of Object.entries(LANDMARK_OF)) {
    const p = P[name];
    const pt = { x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c, visibility: 0.99 };
    for (const i of ids) world[i] = { ...pt };
  }
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of world) {
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  const k = Math.min(fill / (y1 - y0 || 1), (fill * aspect) / (x1 - x0 || 1));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const image = world.map((p) => ({
    x: 0.5 + ((p.x - cx) * k) / aspect,
    y: 0.5 + (p.y - cy) * k,
    z: p.z * k,
    visibility: 0.99,
  }));
  return { world, image };
}

// ---------------------------------------------------------------- drawing
// A silhouette in kumkum ink; in side-on figures the far limbs are a lighter
// wash so crossing limbs stay readable. A gold mat line marks the floor.
const INK = '#5b1d22';
const INK_FAR = '#a0675a';
const WIDTH = {
  head: 0.105, neck: 0.09, torsoFront: 0.08,
  upperArm: 0.085, foreArm: 0.07, hand: 0.055, thigh: 0.14, shin: 0.10, foot: 0.06,
};

export function figureSVG(fig, { label = '' } = {}) {
  const P = solveFigure(fig);
  const K = 100;                                // metres → SVG units
  const parts = [];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const grow = (p, r) => {
    x0 = Math.min(x0, p.x - r); x1 = Math.max(x1, p.x + r);
    y0 = Math.min(y0, p.y - r); y1 = Math.max(y1, p.y + r);
  };
  const xy = (p) => `${(p.x * K).toFixed(1)} ${(p.y * K).toFixed(1)}`;
  const bone = (a, b, w, color) => {
    grow(a, w / 2); grow(b, w / 2);
    parts.push(`<path d="M${xy(a)}L${xy(b)}" stroke="${color}" stroke-width="${(w * K).toFixed(1)}"/>`);
  };
  const arm = (s, color) => {
    bone(P[`${s}Shoulder`], P[`${s}Elbow`], WIDTH.upperArm, color);
    bone(P[`${s}Elbow`], P[`${s}Wrist`], WIDTH.foreArm, color);
    bone(P[`${s}Wrist`], P[`${s}Hand`], WIDTH.hand, color);
  };
  const leg = (s, color) => {
    bone(P[`${s}Hip`], P[`${s}Knee`], WIDTH.thigh, color);
    bone(P[`${s}Knee`], P[`${s}Ankle`], WIDTH.shin, color);
    bone(P[`${s}Ankle`], P[`${s}Toe`], WIDTH.foot, color);
  };
  const head = () => {
    bone(P.shoulderMid, P.head, WIDTH.neck, INK);
    grow(P.head, WIDTH.head);
    parts.push(`<circle cx="${(P.head.x * K).toFixed(1)}" cy="${(P.head.y * K).toFixed(1)}" r="${(WIDTH.head * K).toFixed(1)}" fill="${INK}"/>`);
  };

  if (fig.view === 'side') {
    arm('l', INK_FAR); leg('l', INK_FAR);
    // Torso seen side-on: a tapered slab, chest a little deeper than the hips.
    const d = dir(fig.torso + 90);
    const at = (p, k) => ({ x: p.x + d[0] * k, y: p.y + d[1] * k });
    const slab = [at(P.hipMid, 0.085), at(P.shoulderMid, 0.095), at(P.shoulderMid, -0.095), at(P.hipMid, -0.085)];
    slab.forEach((p) => grow(p, 0.04));
    parts.push(`<path d="M${slab.map(xy).join('L')}Z" fill="${INK}" stroke="${INK}" stroke-width="8"/>`);
    leg('r', INK); head(); arm('r', INK);
  } else {
    leg('l', INK); leg('r', INK);
    const quad = [P.lShoulder, P.rShoulder, P.rHip, P.lHip];
    quad.forEach((p) => grow(p, WIDTH.torsoFront));
    parts.push(`<path d="M${quad.map(xy).join('L')}Z" fill="${INK}" stroke="${INK}" stroke-width="${(WIDTH.torsoFront * 2 * K).toFixed(1)}"/>`);
    head(); arm('l', INK); arm('r', INK);
  }

  const floor = y1;
  const pad = 0.1;
  const mat = `<rect x="${((x0 - pad) * K).toFixed(1)}" y="${(floor * K).toFixed(1)}" width="${((x1 - x0 + 2 * pad) * K).toFixed(1)}" height="3.2" rx="1.6" fill="#b48a3c" opacity="0.75"/>`;
  const vb = [x0 - pad - 0.06, y0 - pad, x1 - x0 + 2 * pad + 0.12, floor - y0 + pad + 0.1].map((v) => (v * K).toFixed(1));
  return `<svg class="asana-figure" viewBox="${vb.join(' ')}" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg">` +
    `${mat}<g fill="none" stroke-linecap="round" stroke-linejoin="round">${parts.join('')}</g></svg>`;
}

// Blend two figures of the same view, angle by angle along the shorter arc.
// Used by the demo to show a pose being "found".
export function blendFigures(a, b, t) {
  const lerp = (x, y) => {
    let d = ((y - x + 540) % 360) - 180;
    return x + d * t;
  };
  const out = { ...a };
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const va = a[key], vb = b[key];
    if (key === 'armsIn') out[key] = (va ?? 0) + ((vb ?? 0) - (va ?? 0)) * t;   // a 0–1 amount, not an angle
    else if (typeof va === 'number' && typeof vb === 'number') out[key] = lerp(va, vb);
    else if (Array.isArray(va) && Array.isArray(vb)) out[key] = va.map((v, i) => lerp(v, vb[i]));
    else if (t >= 0.5) { if (vb === undefined) delete out[key]; else out[key] = vb; }   // set on one side only
  }
  return out;
}
