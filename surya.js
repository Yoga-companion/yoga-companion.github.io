// surya.js
// Sūrya Namaskāra: the twelve positions, and a tracker that follows a person
// through them, counts rounds, and notes which positions need work.
//
// The sequence is the twelve-position form widely taught in India (as in the
// Bihar School of Yoga): each half-round leads with one leg, the next half
// with the other; two halves make one round. Each position is paired with
// one of the twelve names of Sūrya, and with a breath.
//
// Practise side-on to the camera: most positions are judged by the line of
// the spine and legs, which a camera sees best from the side.

import { ASANA_BY_ID } from './asanas.js';
import { scoreAsana } from './scorer.js';

const both = (check) => [
  { ...check, f: `${check.f}_A` },
  { ...check, f: `${check.f}_B`, lo: check.lo?.replace('{A}', '{B}'), hi: check.hi?.replace('{A}', '{B}') },
];

// The seven distinct shapes (positions 8–12 repeat earlier ones).
export const SURYA_POSES = {
  pranamasana: {
    id: 'pranamasana', symmetric: true, camera: 'side',
    names: { sa: 'प्रणामासन', iast: 'Praṇāmāsana', en: 'Prayer pose' },
    figure: { view: 'side', torso: 0, head: 0, lArm: [170, 30], rArm: [170, 30], lHand: 10, rHand: 10, armsIn: 1, lLeg: [180, 180], rLeg: [180, 180] },
    checks: [
      { f: 'torsoUp', max: 15, hi: 'Stand tall — stack your shoulders over your hips.' },
      ...both({ f: 'knee', min: 160, lo: 'Straighten your {A} knee.', w: 0.6 }),
      { f: 'handGap', max: 0.4, hi: 'Bring your palms together.' },
      { f: 'handHeight', min: 0.45, max: 1.2, lo: 'Raise your joined palms to your chest.', hi: 'Lower your joined palms to your chest.' },
    ],
  },
  hastauttanasana: {
    id: 'hastauttanasana', symmetric: true, camera: 'side',
    names: { sa: 'हस्त उत्तानासन', iast: 'Hasta Uttānāsana', en: 'Raised-arms pose' },
    figure: { view: 'side', torso: 352, head: 345, lArm: [348, 345], rArm: [348, 345], lLeg: [182, 180], rLeg: [182, 180] },
    checks: [
      ...both({ f: 'knee', min: 155, lo: 'Straighten your {A} knee.', w: 0.6 }),
      ...both({ f: 'armUp', max: 45, hi: 'Stretch your {A} arm up overhead.' }),
      { f: 'handHeight', min: 1.3, lo: 'Reach both arms up overhead.' },
      { f: 'torsoUp', max: 40, hi: 'Keep the backbend gentle.' , w: 0.6 },
    ],
  },
  padahastasana: {
    id: 'padahastasana', symmetric: true, camera: 'side',
    names: { sa: 'पादहस्तासन', iast: 'Pādahastāsana', en: 'Hand-to-foot forward fold' },
    figure: ASANA_BY_ID.uttanasana.figure,
    checks: [
      { f: 'torsoUp', min: 95, lo: 'Fold further forward from the hips.' },
      ...both({ f: 'knee', min: 140, lo: 'Straighten your legs as far as is comfortable.', w: 0.5 }),
      { f: 'handReach', max: 1.4, hi: 'Bring your hands down beside your feet.', w: 0.6 },
      { f: 'hipLift', min: 1.1, lo: 'Keep your hips high, over your feet.' },
    ],
  },
  ashwasanchalanasana: {
    id: 'ashwasanchalanasana', camera: 'side',
    names: { sa: 'अश्वसञ्चलनासन', iast: 'Aśva Sañcalanāsana', en: 'Equestrian pose' },
    // Drawn with the right leg (nearer the camera) stepped back; see suryaFigure().
    figure: { view: 'side', torso: 58, head: 35, lArm: [172, 172], rArm: [172, 172], lHand: 95, rHand: 95, lLeg: [85, 160], rLeg: [200, 268], lFoot: 100, rFoot: 255 },
    checks: [
      { f: 'knee_A', min: 40, max: 120, lo: 'Ease your front ({A}) knee back over the ankle.', hi: 'Bend your front ({A}) knee more — sink the hips.' },
      { f: 'hip_B', min: 115, lo: 'Stretch your {B} leg further back.' },
      { f: 'legSpread', min: 60, lo: 'Step your {B} foot further back.' },
      { f: 'handHeight', max: 0.25, hi: 'Place your hands on the floor beside your front foot.', w: 0.7 },
      { f: 'torsoUp', min: 15, max: 85, lo: 'Lean your chest forward over the front thigh.', hi: 'Lift your chest and look forward.', w: 0.6 },
    ],
  },
  parvatasana: {
    id: 'parvatasana', symmetric: true, camera: 'side',
    names: { sa: 'पर्वतासन', iast: 'Parvatāsana', en: 'Mountain pose (inverted V)' },
    figure: ASANA_BY_ID.adhomukhasvanasana.figure,
    checks: ASANA_BY_ID.adhomukhasvanasana.checks,
  },
  ashtanganamaskara: {
    id: 'ashtanganamaskara', symmetric: true, camera: 'side',
    names: { sa: 'अष्टाङ्ग नमस्कार', iast: 'Aṣṭāṅga Namaskāra', en: 'Salute with eight parts' },
    figure: { view: 'side', torso: 128, head: 100, lArm: [300, 150], rArm: [300, 150], lHand: 90, rHand: 90, lLeg: [200, 268], rLeg: [200, 268], lFoot: 265, rFoot: 265 },
    checks: [
      { f: 'torsoUp', min: 95, max: 165, lo: 'Lower your chest to the floor between your hands.', hi: 'Lift your chest slightly — chin and chest on the floor.' },
      ...both({ f: 'knee', max: 155, hi: 'Lower your knees to the floor.' }),
      ...both({ f: 'elbow', max: 125, hi: 'Bend your elbows and lower your chest.', w: 0.7 }),
      { f: 'hipLift', min: 0.1, max: 1.1, lo: 'Keep your hips slightly raised.', hi: 'Lower your hips a little.', w: 0.7 },
    ],
  },
  bhujangasana: {
    ...ASANA_BY_ID.bhujangasana,
    id: 'bhujangasana',
  },
};

// The twelve positions in order. `breath` is the breath that carries you
// INTO the position.
export const SURYA_STEPS = [
  { pose: 'pranamasana',         breath: 'exhale', mantra: ['ॐ मित्राय नमः', 'Oṁ Mitrāya Namaḥ'] },
  { pose: 'hastauttanasana',     breath: 'inhale', mantra: ['ॐ रवये नमः', 'Oṁ Ravaye Namaḥ'] },
  { pose: 'padahastasana',       breath: 'exhale', mantra: ['ॐ सूर्याय नमः', 'Oṁ Sūryāya Namaḥ'] },
  { pose: 'ashwasanchalanasana', breath: 'inhale', mantra: ['ॐ भानवे नमः', 'Oṁ Bhānave Namaḥ'], leg: 'back' },
  { pose: 'parvatasana',         breath: 'exhale', mantra: ['ॐ खगाय नमः', 'Oṁ Khagāya Namaḥ'] },
  { pose: 'ashtanganamaskara',   breath: 'hold',   mantra: ['ॐ पूष्णे नमः', 'Oṁ Pūṣṇe Namaḥ'] },
  { pose: 'bhujangasana',        breath: 'inhale', mantra: ['ॐ हिरण्यगर्भाय नमः', 'Oṁ Hiraṇyagarbhāya Namaḥ'] },
  { pose: 'parvatasana',         breath: 'exhale', mantra: ['ॐ मरीचये नमः', 'Oṁ Marīcaye Namaḥ'] },
  { pose: 'ashwasanchalanasana', breath: 'inhale', mantra: ['ॐ आदित्याय नमः', 'Oṁ Ādityāya Namaḥ'], leg: 'front' },
  { pose: 'padahastasana',       breath: 'exhale', mantra: ['ॐ सवित्रे नमः', 'Oṁ Savitre Namaḥ'] },
  { pose: 'hastauttanasana',     breath: 'inhale', mantra: ['ॐ अर्काय नमः', 'Oṁ Arkāya Namaḥ'] },
  { pose: 'pranamasana',         breath: 'exhale', mantra: ['ॐ भास्कराय नमः', 'Oṁ Bhāskarāya Namaḥ'] },
];

export const BREATH_WORD = { inhale: 'inhale', exhale: 'exhale', hold: 'hold the breath out' };

const swapLegs = (f) => ({ ...f, lLeg: f.rLeg, rLeg: f.lLeg, lFoot: f.rFoot, rFoot: f.lFoot });

// The figure for position i (0–11) in the first (0) or second (1) half: the
// right leg steps back in position 4 of the first half and comes forward in
// position 9; the second half does the same with the left leg.
export function suryaFigure(i, half = 0) {
  const step = SURYA_STEPS[i];
  const f = SURYA_POSES[step.pose].figure;
  if (step.pose !== 'ashwasanchalanasana') return f;
  const rightBack = (i === 3) === (half === 0);
  return rightBack ? f : swapLegs(f);
}

// ------------------------------------------------------------ tracking
// A position counts as reached when its match stays above ARRIVE for
// CONFIRM_MS — looser than the hold check for single āsanas, because Sūrya
// Namaskāra flows from one position to the next on the breath.
export const ARRIVE = { mean: 0.75, check: 0.35 };
const CONFIRM_MS = 300;
const START_MS = 800;             // hold Praṇāmāsana this long to begin
const RESTART_MS = 2500;          // Praṇāmāsana held mid-sequence: start the half again
const WORD = { L: 'left', R: 'right' };

export function createSurya() {
  return {
    step: -1,                     // index of the position reached last; -1 = not started
    halves: 0,                    // half-rounds completed
    cand: null, candSince: 0,
    restartSince: 0,
    halfStart: 0, stepStart: 0,
    backLeg: null,                // leg stepped back in position 4 of this half
    lastBackLeg: null,            // … and in the previous half
    best: [], cues: [], missed: [],
    notes: [],                    // remarks about the half in progress (wrong leg, skipped positions)
    summary: null,                // set when a half-round finishes
    event: null,                  // 'start' | 'step' | 'half' | 'restart' for one frame
  };
}

export function scoreSurya(f) {
  const out = {};
  for (const [id, pose] of Object.entries(SURYA_POSES)) out[id] = scoreAsana(pose, f);
  return out;
}

const arrived = (r) => r.mean >= ARRIVE.mean && Math.min(...r.checks.map((c) => c.s)) >= ARRIVE.check;

// Advance the tracker by one frame. `scores` from scoreSurya().
export function stepSurya(st, scores, ts) {
  st.event = null;
  // Not started: wait for a steady Praṇāmāsana.
  if (st.step < 0) {
    if (arrived(scores.pranamasana)) {
      if (!st.candSince) st.candSince = ts;
      if (ts - st.candSince >= START_MS) begin(st, ts, 'start');
    } else st.candSince = 0;
    return st;
  }

  // The position in progress: remember its best match and the correction then.
  const cur = SURYA_STEPS[st.step];
  const r = scores[cur.pose];
  if (r.mean > (st.best[st.step] ?? 0)) { st.best[st.step] = r.mean; st.cues[st.step] = r.cue; }

  // Standing in prayer for a while in the middle of the sequence: start over.
  if (st.step >= 2 && st.step <= 9 && arrived(scores.pranamasana)) {
    if (!st.restartSince) st.restartSince = ts;
    if (ts - st.restartSince >= RESTART_MS) { begin(st, ts, 'restart'); return st; }
  } else st.restartSince = 0;

  // The next position — or the one after, if a position was passed through
  // too quickly to register.
  for (const skip of [1, 2]) {
    const n = st.step + skip;
    if (n > 11) break;
    const target = SURYA_STEPS[n];
    const rn = scores[target.pose];
    if (!arrived(rn)) { if (st.cand === n) st.cand = null; continue; }
    if (st.cand !== n) { st.cand = n; st.candSince = ts; }
    if (ts - st.candSince < CONFIRM_MS) break;
    for (let m = st.step + 1; m < n; m++) st.missed.push(m);
    reach(st, n, rn, ts);
    break;
  }
  return st;
}

function begin(st, ts, event) {
  Object.assign(st, {
    step: 0, cand: null, candSince: 0, restartSince: 0, halfStart: ts, stepStart: ts,
    backLeg: null, best: [], cues: [], missed: [], notes: [], event,
  });
}

function reach(st, n, r, ts) {
  st.step = n;
  st.stepStart = ts;
  st.cand = null;
  st.best[n] = r.mean;
  st.cues[n] = r.cue;
  st.event = 'step';
  const step = SURYA_STEPS[n];
  if (step.leg === 'back') {
    // The working side A is the FRONT leg; the back leg is the other one.
    st.backLeg = r.map.B;
    if (st.lastBackLeg && st.backLeg === st.lastBackLeg) {
      st.notes.push(`This half, step the ${WORD[st.backLeg === 'L' ? 'R' : 'L']} leg back — alternate sides each half.`);
    }
  } else if (step.leg === 'front' && st.backLeg && r.map.A !== st.backLeg) {
    st.notes.push(`In position 9, bring the ${WORD[st.backLeg]} foot forward — the leg that stepped back.`);
  }
  if (n === 11) finishHalf(st, ts);
}

function finishHalf(st, ts) {
  st.halves += 1;
  const weak = [];
  SURYA_STEPS.forEach((s, i) => {
    const best = st.best[i] ?? 0;
    if (st.missed.includes(i)) weak.push({ i, best: 0, cue: 'Pause here for a breath — it went by too quickly to see.' });
    else if (best < 0.9 && st.cues[i]) weak.push({ i, best, cue: st.cues[i] });
  });
  st.summary = {
    half: st.halves, ms: ts - st.halfStart, backLeg: st.backLeg,
    weak: weak.sort((a, b) => a.best - b.best).slice(0, 3), notes: [...st.notes],
  };
  st.lastBackLeg = st.backLeg;
  st.event = 'half';
  // Position 12 is also position 1 of the next half.
  Object.assign(st, { step: 0, halfStart: ts, stepStart: ts, backLeg: null, best: [st.best[11]], cues: [st.cues[11]], missed: [], notes: [] });
}

export const suryaLegWord = (side) => WORD[side] ?? '';
