// asanas.js
// The āsana library: names, how to form each pose, and the measurable shape
// the camera checks for.
//
// `figure` is the reference body (see figure.js).
// `checks` are ranges on the features from pose.js. Feature names ending in
//   _A / _B refer to the two sides of the body; for one-sided poses A is the
//   working side (standing leg, front leg) and the scorer tries both ways
//   round, so the pose counts on either side. In cue text {A} / {B} become
//   "left" / "right".
//   min / max  the acceptable range;  lo / hi  the correction to give when
//   the value is below / above it;  w  the weight (default 1).
//
// These ranges were set from anatomy and the reference figures, not measured
// from people yet: treat them as a first draft to tune against recordings.

export const CATEGORIES = [
  { id: 'standing', title: 'Standing', subtitle: 'Grounding and strength. Stand back so the camera sees you from head to toe.' },
  { id: 'balancing', title: 'Balancing', subtitle: 'On one foot or on the hands. Keep a wall or chair within reach.' },
  { id: 'seated', title: 'Seated', subtitle: 'Forward bends, twists and hip openers. Set the camera low and side-on.' },
  { id: 'kneeling', title: 'Kneeling & all fours', subtitle: 'From the knees and hands. Pad the knees if they are sensitive.' },
  { id: 'arm-support', title: 'Arm support', subtitle: 'Planks and dog poses. Set the camera low and side-on to your mat.' },
  { id: 'prone', title: 'Face down', subtitle: 'Back-bending from the belly. Set the camera low and side-on.' },
  { id: 'supine', title: 'Lying on the back', subtitle: 'Restful and opening shapes. Set the camera low and side-on.' },
  { id: 'inversion', title: 'Inversions', subtitle: 'Only if they are already part of your practice, ideally learnt with a teacher.' },
];

const both = (check) => [
  { ...check, f: `${check.f}_A` },
  { ...check, f: `${check.f}_B`, lo: check.lo?.replace('{A}', '{B}'), hi: check.hi?.replace('{A}', '{B}') },
];

import { MORE_ASANAS } from './asanas_more.js';

const CORE_ASANAS = [
  // ------------------------------------------------------------ standing
  {
    id: 'tadasana', key: 'mountain', cat: 'standing', symmetric: true, camera: 'front', hold: 20,
    names: { sa: 'ताडासन', iast: 'Tāḍāsana', en: 'Mountain pose' },
    meaning: 'The foundation of every standing pose; also called Samasthiti, “steady standing”.',
    form: [
      'Stand with the feet together or hip-width apart, weight even on both feet.',
      'Lengthen the legs and lift through the crown of the head.',
      'Let the arms rest by your sides.',
    ],
    benefit: 'Builds awareness of posture and balance.',
    care: 'Stand with the feet apart if balance is difficult.',
    figure: { view: 'front', torso: 0, lArm: [168, 176], rArm: [192, 184], lLeg: [180, 180], rLeg: [180, 180] },
    checks: [
      { f: 'torsoUp', max: 12, hi: 'Stand tall — stack your shoulders over your hips.' },
      ...both({ f: 'knee', min: 155, lo: 'Straighten your {A} knee.' }),
      ...both({ f: 'hip', min: 155, lo: 'Lengthen through the front of your {A} hip.' }),
      { f: 'legSpread', max: 15, hi: 'Bring your feet closer together.' },
      // Arms: a correction, not a requirement — Samasthiti with the palms together
      // is common, so other arm positions still count as the pose.
      ...both({ f: 'armUp', min: 145, lo: 'Let your {A} arm rest by your side.', w: 0.35, gate: false }),
      ...both({ f: 'footLift', max: 0.15, hi: 'Rest both feet on the floor.', w: 0.7 }),
    ],
  },
  {
    id: 'vrksasana', key: 'tree', cat: 'balancing', camera: 'front', hold: 20,
    names: { sa: 'वृक्षासन', iast: 'Vṛkṣāsana', en: 'Tree pose' },
    meaning: 'vṛkṣa — tree.',
    form: [
      'Stand tall and shift your weight onto one leg.',
      'Place the other sole on the inner calf or thigh — never against the knee joint.',
      'Open the bent knee to the side; join the palms at the chest or overhead.',
    ],
    benefit: 'Strengthens the standing leg and trains balance and focus.',
    care: 'Keep the foot off the side of the knee. Use a wall for support if needed.',
    figure: {
      view: 'front', torso: 0,
      lArm: [10, 300], lHand: 0, rArm: [350, 60], rHand: 0,
      lLeg: [180, 180], rLeg: [215, 98], rFoot: 150,
    },
    checks: [
      { f: 'knee_A', min: 147, lo: 'Straighten your standing ({A}) leg.' },
      { f: 'knee_B', max: 80, hi: 'Bend your {B} knee more and draw the foot higher.' },
      { f: 'footLift_B', min: 0.35, lo: 'Lift your {B} foot onto the inner calf or thigh.' },
      { f: 'thighUp_B', min: 95, max: 165, lo: 'Let your {B} knee point down and out to the side.', hi: 'Open your {B} knee out to the side.' },
      { f: 'torsoUp', max: 15, hi: 'Keep your spine tall and centred.' },
      { f: 'hip_A', min: 160, lo: 'Keep your standing hip long.', w: 0.5 },
    ],
  },
  {
    id: 'utkatasana', key: 'chair', cat: 'standing', symmetric: true, camera: 'side', hold: 15,
    names: { sa: 'उत्कटासन', iast: 'Utkaṭāsana', en: 'Chair pose' },
    meaning: 'utkaṭa — powerful, fierce.',
    form: [
      'Stand with the feet together or hip-width apart.',
      'Bend the knees and sit the hips back as if into a chair.',
      'Reach the arms up beside the ears; keep the chest lifted.',
    ],
    benefit: 'Strengthens the thighs, hips and back.',
    care: 'Ease the depth if you feel it in the knees.',
    figure: { view: 'side', torso: 30, head: 25, lArm: [20, 20], rArm: [20, 20], lLeg: [120, 195], rLeg: [120, 195], lFoot: 100, rFoot: 100 },
    checks: [
      ...both({ f: 'knee', min: 80, max: 145, lo: 'Rise a little — keep your {A} knee above your toes.', hi: 'Bend your knees more — sit lower.' }),
      ...both({ f: 'hip', min: 55, max: 140, lo: 'Lift your chest a little.', hi: 'Sit your hips back as if into a chair.', w: 0.7 }),
      { f: 'torsoUp', min: 8, max: 60, lo: 'Hinge forward slightly from the hips.', hi: 'Lift your chest — less forward lean.' },
      // Arms: a correction, not a requirement — Utkaṭāsana with the palms together
      // at the chest is widely taught.
      ...both({ f: 'armUp', max: 45, hi: 'Reach your {A} arm up beside your ear.', w: 0.35, gate: false }),
      { f: 'legSpread', max: 25, hi: 'Bring your knees and feet closer together.', w: 0.7 },
      ...both({ f: 'elbow', min: 132, lo: 'Straighten your {A} arm.', w: 0.3, gate: false }),
    ],
  },
  {
    id: 'virabhadrasana1', key: 'warrior-1', cat: 'standing', camera: 'side', hold: 20,
    names: { sa: 'वीरभद्रासन १', iast: 'Vīrabhadrāsana I', en: 'Warrior I' },
    meaning: 'Named after Vīrabhadra, the warrior Śiva brought forth from a lock of his hair.',
    form: [
      'Step one foot back about a leg’s length; turn the back foot out slightly.',
      'Bend the front knee toward a right angle, knee over the ankle.',
      'Keep the back leg straight, face the hips forward and reach both arms up.',
    ],
    benefit: 'Strengthens the legs and opens the hips and chest.',
    care: 'Keep the front knee in line with the toes.',
    figure: { view: 'side', torso: 3, head: 0, lArm: [2, 0], rArm: [2, 0], lLeg: [237, 237], rLeg: [95, 180], lFoot: 100, rFoot: 100 },
    checks: [
      { f: 'knee_A', min: 75, max: 145, lo: 'Ease up — keep your front ({A}) knee above the ankle.', hi: 'Bend your front ({A}) knee deeper.' },
      { f: 'knee_B', min: 145, lo: 'Straighten your back ({B}) leg.' },
      { f: 'legSpread', min: 55, lo: 'Step your feet wider apart.' },
      { f: 'torsoUp', max: 20, hi: 'Lift your torso upright over your hips.' },
      ...both({ f: 'armUp', max: 35, hi: 'Reach your {A} arm up overhead.' }),
      ...both({ f: 'elbow', min: 128, lo: 'Straighten your {A} arm.', w: 0.5 }),
    ],
  },
  {
    id: 'virabhadrasana2', key: 'warrior-2', cat: 'standing', camera: 'front', hold: 20,
    names: { sa: 'वीरभद्रासन २', iast: 'Vīrabhadrāsana II', en: 'Warrior II' },
    meaning: 'The second of the warrior poses named after Vīrabhadra.',
    form: [
      'Stand with the feet wide; turn the front foot out and the back foot slightly in.',
      'Bend the front knee over the ankle; keep the back leg straight.',
      'Stretch the arms out at shoulder height and look past the front hand.',
    ],
    benefit: 'Builds strength and stamina in the legs.',
    care: 'Keep the front knee tracking over the middle toes.',
    figure: { view: 'front', torso: 0, lArm: [90, 90], rArm: [270, 270], lLeg: [95, 180], rLeg: [237, 237] },
    checks: [
      { f: 'knee_A', min: 75, max: 140, lo: 'Ease up — keep your front ({A}) knee above the ankle.', hi: 'Bend your front ({A}) knee deeper.' },
      { f: 'knee_B', min: 148, lo: 'Straighten your back ({B}) leg.' },
      { f: 'legSpread', min: 55, lo: 'Step your feet wider apart.' },
      { f: 'torsoUp', max: 20, hi: 'Keep your torso upright between your legs.' },
      ...both({ f: 'armUp', min: 65, max: 125, lo: 'Lower your {A} arm to shoulder height.', hi: 'Lift your {A} arm to shoulder height.' }),
      ...both({ f: 'elbow', min: 142, lo: 'Stretch your {A} arm out straight.', w: 0.7 }),
    ],
  },
  {
    id: 'trikonasana', key: 'extended-triangle', cat: 'standing', camera: 'front', hold: 20,
    names: { sa: 'उत्थित त्रिकोणासन', iast: 'Utthita Trikoṇāsana', en: 'Extended triangle' },
    meaning: 'utthita — extended; trikoṇa — triangle.',
    form: [
      'Stand with the feet wide; turn the front foot out.',
      'Keeping both legs straight, reach over the front leg and lower the hand to the shin or floor.',
      'Stretch the top arm straight up, in line with the lower arm.',
    ],
    benefit: 'Stretches the legs and the side of the body; strengthens the legs.',
    care: 'Rest the hand on the shin rather than straining for the floor.',
    figure: { view: 'front', torso: 75, head: 70, lArm: [180, 180], rArm: [0, 0], lLeg: [140, 140], rLeg: [220, 220] },
    checks: [
      { f: 'knee_A', min: 155, lo: 'Straighten your front ({A}) leg — a micro-bend is fine.' },
      { f: 'knee_B', min: 148, lo: 'Straighten your back ({B}) leg.' },
      { f: 'legSpread', min: 45, lo: 'Step your feet wider apart.' },
      { f: 'torsoUp', min: 45, max: 100, lo: 'Reach further out over your front leg.', hi: 'Lift a little — lengthen both sides of your waist.' },
      { f: 'armUp_B', max: 45, hi: 'Reach your top ({B}) arm straight up.' },
      { f: 'armUp_A', min: 140, lo: 'Reach your lower ({A}) hand down toward your shin.' },
      { f: 'elbow_B', min: 150, lo: 'Straighten your top ({B}) arm.', w: 0.5 },
    ],
  },
  {
    id: 'uttanasana', key: 'standing-forward-bend', cat: 'standing', symmetric: true, camera: 'side', hold: 20,
    // The name most Indian traditions use (and Sūrya Namaskāra's third
    // position); the id and the Iyengar name Uttānāsana are kept, so links and
    // searches for it still work.
    names: { sa: 'पादहस्तासन', iast: 'Pādahastāsana', en: 'Hand-to-foot forward fold' },
    meaning: 'pāda — foot; hasta — hand. Also called Uttānāsana (uttāna — an intense stretch).',
    form: [
      'From standing, hinge at the hips and fold forward.',
      'Let the head hang; hold the backs of the ankles, or place the palms beside or under the feet.',
      'Keep the legs long — bend the knees a little if the hamstrings are tight.',
    ],
    benefit: 'Stretches the hamstrings and calves.',
    care: 'Bend the knees if you have back trouble, and come up slowly.',
    figure: { view: 'side', torso: 140, head: 165, lArm: [200, 225], rArm: [200, 225], lLeg: [180, 180], rLeg: [180, 180] },
    checks: [
      { f: 'torsoUp', min: 110, lo: 'Fold deeper — let your head hang.' },
      ...both({ f: 'hip', max: 80, hi: 'Hinge more from your hips.', w: 0.7 }),
      ...both({ f: 'knee', min: 150, lo: 'Lengthen your {A} leg — a small bend is fine.' }),
      ...both({ f: 'thighUp', min: 158, lo: 'Stack your hips over your heels.', w: 0.7 }),
      { f: 'handReach', max: 1.3, hi: 'Let your hands come down close to your feet.' },
      { f: 'legSpread', max: 25, hi: 'Bring your feet hip-width apart.', w: 0.5 },
    ],
  },

  // ------------------------------------------------------------ on the mat
  {
    id: 'adhomukhasvanasana', key: 'downward-dog', cat: 'arm-support', symmetric: true, camera: 'side', hold: 20,
    names: { sa: 'अधोमुखश्वानासन', iast: 'Adho Mukha Śvānāsana', en: 'Downward-facing dog' },
    meaning: 'adho mukha — face down; śvāna — dog.',
    form: [
      'From hands and knees, tuck the toes and lift the hips up and back.',
      'Straighten the arms and legs into an upside-down V.',
      'Press the heels toward the floor and lengthen the spine.',
    ],
    benefit: 'Stretches the hamstrings, calves and shoulders; strengthens the arms.',
    care: 'Bend the knees to keep the spine long. Go gently with sore wrists.',
    figure: { view: 'side', torso: 145, head: 150, lArm: [140, 140], rArm: [140, 140], lHand: 95, rHand: 95, lLeg: [213, 213], rLeg: [213, 213], lFoot: 150, rFoot: 150 },
    checks: [
      ...both({ f: 'hip', min: 50, max: 125, lo: 'Walk your feet back a little.', hi: 'Lift your hips up and back.' }),
      ...both({ f: 'knee', min: 150, lo: 'Straighten your {A} leg; heels toward the floor.', w: 0.8 }),
      ...both({ f: 'elbow', min: 125, lo: 'Straighten your {A} arm.' }),
      ...both({ f: 'shoulder', min: 130, lo: 'Press the floor away — arms in line with your ears.', w: 0.8 }),
      { f: 'torsoUp', min: 105, max: 165, lo: 'Lift your hips higher.', hi: 'Walk your hands forward a little.' },
      ...both({ f: 'thighUp', min: 115, max: 165, lo: 'Lift your hips higher.', hi: 'Walk your feet back a little.', w: 0.7 }),
      { f: 'handReach', min: 1.6, lo: 'Walk your hands further forward.' },
    ],
  },
  {
    id: 'phalakasana', key: 'plank', cat: 'arm-support', symmetric: true, camera: 'side', hold: 15,
    names: { sa: 'फलकासन', iast: 'Phalakāsana', en: 'Plank' },
    meaning: 'phalaka — a plank or board.',
    form: [
      'From hands and knees, step the feet back.',
      'Stack the shoulders over the wrists, arms straight.',
      'Hold the body in one straight line from head to heels.',
    ],
    benefit: 'Strengthens the arms, shoulders and core.',
    care: 'Lower the knees to the floor to make it lighter.',
    figure: { view: 'side', torso: 73, head: 80, lArm: [180, 180], rArm: [180, 180], lHand: 90, rHand: 90, lLeg: [253, 253], rLeg: [253, 253], lFoot: 165, rFoot: 165 },
    checks: [
      ...both({ f: 'hip', min: 145, lo: 'Make one straight line from head to heels.' }),
      ...both({ f: 'knee', min: 148, lo: 'Straighten your {A} leg.' }),
      ...both({ f: 'elbow', min: 145, lo: 'Straighten your {A} arm.' }),
      ...both({ f: 'armUp', min: 150, lo: 'Stack your shoulders over your wrists.' }),
      { f: 'torsoUp', min: 55, max: 100, lo: 'Lift your hips into one line with your shoulders.', hi: 'Lower your hips into one line with your shoulders.' },
      { f: 'hipLift', min: 0.2, max: 1.0, lo: 'Lift your body off the floor.', hi: 'Lower your hips into one line.', w: 0.7 },
    ],
  },
  {
    id: 'bhujangasana', key: 'cobra', cat: 'prone', symmetric: true, camera: 'side', hold: 15,
    names: { sa: 'भुजङ्गासन', iast: 'Bhujaṅgāsana', en: 'Cobra' },
    meaning: 'bhujaṅga — serpent.',
    form: [
      'Lie on your front, legs long, hands under the shoulders.',
      'Press gently into the hands and lift the chest.',
      'Keep the hips and legs on the mat and the elbows close to the body.',
    ],
    benefit: 'Strengthens the back and opens the chest.',
    care: 'Lift only as high as your lower back is comfortable.',
    figure: { view: 'side', torso: 45, head: 30, lArm: [190, 128], rArm: [190, 128], lHand: 90, rHand: 90, lLeg: [266, 269], rLeg: [266, 269], lFoot: 275, rFoot: 275 },
    checks: [
      ...both({ f: 'thighUp', min: 70, max: 115, lo: 'Keep your {A} leg long on the mat.', hi: 'Keep your {A} leg long on the mat.' }),
      ...both({ f: 'knee', min: 150, lo: 'Stretch your {A} leg back.', w: 0.7 }),
      { f: 'torsoUp', min: 25, max: 85, lo: 'Lower a little — keep your hips on the mat.', hi: 'Lift your chest higher.' },
      ...both({ f: 'hip', min: 105, max: 175, lo: 'Keep your hips down on the mat.', hi: 'Lift your chest higher.', w: 0.8 }),
      { f: 'hipLift', min: -0.35, max: 0.3, lo: 'Lower your hips to the mat.', hi: 'Lower your hips to the mat.' },
      ...both({ f: 'armUp', min: 120, lo: 'Bring your {A} hand under your shoulder.', w: 0.5 }),
    ],
  },
  {
    id: 'setubandha', key: 'bridge', cat: 'supine', symmetric: true, camera: 'side', hold: 20,
    names: { sa: 'सेतुबन्धसर्वाङ्गासन', iast: 'Setu Bandha Sarvāṅgāsana', en: 'Bridge' },
    meaning: 'setu — bridge; bandha — lock; sarvāṅga — the whole body.',
    form: [
      'Lie on your back, knees bent, feet hip-width apart near the hips.',
      'Press into the feet and lift the hips.',
      'Keep the knees over the ankles; arms rest on the mat.',
    ],
    benefit: 'Strengthens the back, buttocks and legs; opens the chest.',
    care: 'Keep the neck still — don’t turn the head while the hips are lifted.',
    figure: { view: 'side', torso: 240, head: 270, lArm: [100, 92], rArm: [100, 92], lHand: 90, rHand: 90, lLeg: [75, 165], rLeg: [75, 165], lFoot: 100, rFoot: 100 },
    checks: [
      ...both({ f: 'hip', min: 133, lo: 'Lift your hips higher.' }),
      ...both({ f: 'knee', min: 45, max: 120, lo: 'Walk your feet a little further from your hips.', hi: 'Bring your feet closer to your hips.' }),
      { f: 'torsoUp', min: 95, max: 150, lo: 'Lift your hips higher.', hi: 'Lower your hips slightly.' },
      ...both({ f: 'shinUp', min: 135, lo: 'Stack your {A} knee over the ankle.', w: 0.6 }),
    ],
  },
  {
    id: 'navasana', key: 'boat', cat: 'seated', symmetric: true, camera: 'side', hold: 15,
    names: { sa: 'परिपूर्णनावासन', iast: 'Paripūrṇa Nāvāsana', en: 'Boat' },
    meaning: 'paripūrṇa — complete; nāva — boat.',
    form: [
      'Sit with the knees bent and the feet on the floor.',
      'Lean back a little and lift the feet; balance on the sitting bones.',
      'Straighten the legs if you can and reach the arms forward.',
    ],
    benefit: 'Strengthens the abdomen and the hip flexors.',
    care: 'Keep the knees bent (half boat) if the back rounds.',
    figure: { view: 'side', torso: 325, head: 335, lArm: [90, 90], rArm: [90, 90], lLeg: [50, 50], rLeg: [50, 50], lFoot: 50, rFoot: 50 },
    checks: [
      ...both({ f: 'hip', min: 50, max: 115, lo: 'Lean back a little.', hi: 'Draw your legs and chest closer together.' }),
      { f: 'torsoUp', min: 10, max: 60, lo: 'Lean your torso back a little.', hi: 'Lift your chest — don’t slump back.' },
      ...both({ f: 'thighUp', max: 80, hi: 'Lift your legs higher.' }),
      ...both({ f: 'knee', min: 122, lo: 'Straighten your {A} leg (keep it bent for half boat).', w: 0.5 }),
      ...both({ f: 'armUp', min: 55, max: 125, lo: 'Reach your {A} arm forward, level with the floor.', hi: 'Reach your {A} arm forward, level with the floor.', w: 0.5 }),
    ],
  },
];

export const ASANAS = [...CORE_ASANAS, ...MORE_ASANAS];
export const ASANA_BY_ID = Object.fromEntries(ASANAS.map((a) => [a.id, a]));

// Poses the classifier knows (3DYoga90 classes) that are not in the guided
// library — advanced arm balances and inversions, mostly. Auto-detect can
// still name them.
export const CLASS_NAMES = {
  'handstand': ['Adho Mukha Vṛkṣāsana', 'Handstand'],
  'headstand': ['Sālamba Śīrṣāsana', 'Headstand'],
  'scorpion': ['Vṛścikāsana', 'Scorpion'],
  'feather-peacock': ['Piñcha Mayūrāsana', 'Forearm stand'],
  'peacock': ['Mayūrāsana', 'Peacock'],
  'firefly': ['Ṭiṭṭibhāsana', 'Firefly'],
  'eight-angle': ['Aṣṭāvakrāsana', 'Eight-angle pose'],
  'flying-splits': ['Eka Pāda Kauṇḍinyāsana', 'Flying splits'],
  'shoulder-pressing': ['Bhujapīḍāsana', 'Shoulder-pressing pose'],
  'cockerel': ['Kukkuṭāsana', 'Cockerel'],
  'side-crane-crow': ['Pārśva Bakāsana', 'Side crow'],
  'upward-facing-two-foot-staff': ['Dvi Pāda Viparīta Daṇḍāsana', 'Two-legged inverted staff'],
  'tortoise-pose': ['Kūrmāsana', 'Tortoise'],
  'heron': ['Krauñcāsana', 'Heron'],
  'shooting-bow': ['Ākarṇa Dhanurāsana', 'Archer pose'],
  'scale': ['Tolāsana', 'Scale'],
  'monkey': ['Hanumānāsana', 'Front splits'],
  'wild-things': ['Camatkārāsana', 'Wild thing'],
  'standing-split': ['Ūrdhva Prasārita Eka Pādāsana', 'Standing split'],
  'revolved-head-to-knee': ['Parivṛtta Jānu Śīrṣāsana', 'Revolved head-to-knee'],
  'noose': ['Pāśāsana', 'Noose'],
  'king-pigeon': ['Eka Pāda Rājakapotāsana', 'King pigeon'],
};
