# Yoga Companion (prototype)

A sister project to [Mudra Companion](https://mudracompanion.github.io/): a
self-paced introduction to **68 yoga āsanas** and **Sūrya Namaskāra**, with
a live camera that recognises your pose, watches your form, gives one
correction at a time, and times your hold. Runs entirely in the browser;
nothing is uploaded.

## What's in it
- **Learn**: 68 āsanas in eight families (standing, balancing, seated,
  kneeling and all fours, arm support, face down, lying on the back,
  inversions). Each has Devanāgarī, IAST and English names, how to form it,
  benefit and care notes, and an ink reference figure. Search works with or
  without diacritics ("virabhadra" finds Vīrabhadrāsana).
- **Sūrya Namaskāra**: the twelve positions with breath and mantra. The
  tracker follows you through the sequence, checks that you alternate the
  leg you step back, counts half-rounds and rounds, and afterwards names any
  position you rushed or skipped.
- **Practice**: pick a pose, or leave it on Auto-detect, which names the
  pose you settle into. The overlay turns green when you are in the pose,
  the joint that needs attention is ringed, and a ring counts the hold.
- **Rooms**: it follows the person practising when someone walks past,
  tells you when the room is too dark or you are backlit by a window, asks
  you to come closer when you are small in the frame, and doesn't let a
  joint the camera can't see drive the correction. "High accuracy" switches
  to MediaPipe's larger pose model, which is slower on modest devices.

## How it judges a pose
1. MediaPipe Pose Landmarker finds 33 body points (smoothed with a One Euro
   filter).
2. **A classifier trained on real people** (`classifier.js`,
   `models/asana_mlp.json`) names the pose. It's a small neural network on
   features that don't change when you turn, stand nearer, or use the other
   side.
3. **Checks** (`asanas.js`, `asanas_more.js`, `scorer.js`) measure the joint
   angles that define the pose and pick the one correction that matters most.

In guided practice you're "in the pose" when the checks pass **and** the
classifier agrees the overall shape is that pose; auto-detect names a pose
only when the classifier is sure while you've held still for about a third
of a second, and the pose's own checks half agree.

## How accurate it is (measured, not promised)
Trained and measured on **3DYoga90**: 5,500 clips, 90 poses, from many
teachers. Every number below comes from teachers **the model never saw**:
5-fold cross-validation, split by source channel, so no person or room
appears in both training and testing. No setting was tuned to these numbers.

| | |
|---|---|
| Naming the pose, all 90 poses (per clip) | **87.2%** right first guess; **96.6%** in the top three |
| … per frame | 82.8% |
| … teachers facing the camera / side-on | 87.6% / 87.4% |
| … a pose learned only from side-on teachers, tested on teachers facing the camera | **77.3%** (40 poses filmed both ways) |
| … camera tilted 15–25° more than training saw | 87.3% |
| … heavy tracking jitter (3 cm) | 86.9% |
| … one limb badly mis-tracked (hidden behind furniture) | 87.3% |
| … body turned to face the camera, depth flattened (simulated) | 85.9% |
| Auto-detect: when it names a pose, it's right | **94.8%** (names a pose on 83.5% of clips; says "searching" on the rest) |
| … teachers facing the camera | 95.0% (names 80.2%) |
| Guided practice: real clips of the pose accepted as "in pose" | **78.1%** (68 poses; checks *and* classifier) |
| Guided practice: clips of *other* poses wrongly accepted | **0.33%** (the checks alone: 5.4%) |

Details: `models/eval.json` (per-pose accuracy, the most common confusions,
and the numbers by camera side).

**Facing the camera.** MediaPipe judges depth (towards and away from the
camera) far worse than left-right and up-down. Side-on, depth is the body's
width; facing the camera it is the front-back direction where most yoga
movement happens. Two-thirds of 3DYoga90 is filmed side-on — mountain,
chair, warrior I and the forward fold almost entirely — so the model is
also trained on every pose turned to other sides with its depth blurred as
MediaPipe blurs it. That lifted the "learned side-on, tested facing the
camera" figure from 74.9% to 77.3%; it is still the hardest case, so for
poses marked side-on the app asks you to turn side-on.

**Not "100%".** No camera system is. The commonest mix-ups are between
poses that differ by degree: standing forward bend vs. half-way lift,
warrior I vs. high lunge, plank vs. low plank, cat vs. cow. Weakest poses:
high lunge, dolphin plank, low plank and frog (55–61%).

**Known limits**
- These are recordings of skilled teachers. In a real living room with a
  webcam, accuracy is **unmeasured** and will be somewhat lower. The
  stress tests above are the best stand-in.
- 3DYoga90's *half-way lift* clips mostly end in a full fold, and its
  *pigeon* clips aren't pigeon prep. For those two poses the classifier
  learned the dataset's version, so guided practice judges them by the
  checks alone (and the table counts them as failing on their own clips).
  The model's forward-fold and half-way-lift classes are pooled
  (`classifier.js`, `POOL`), and the checks decide between Pādahastāsana
  and Ardha Uttānāsana.
- In Tāḍāsana and Utkaṭāsana the arm position is a refinement, not a
  requirement: prayer hands still count as the pose.
- Some poses are hard to see from one camera: cow face (arms behind the
  back), supine twist, happy baby, frog. They pass less often (40–60%).
- A twist's rotation isn't measured, only the limbs around it.
- The figures for 44 of the new poses are the most typical held frame from
  the dataset, redrawn; 12 that came out wrong were drawn by hand
  (`tools/data/figure_fixes.json`). Drawings are flat, so with the demo body
  7 depth-heavy poses (seated twists, cow face, frog…) don't read as
  themselves to the classifier; real bodies have depth, so this affects only
  `?demo=`.

## Run locally
The camera needs a secure context (https or localhost):

```bash
npm run serve        # then open http://localhost:8090/
```

No camera handy? `?demo=tour` swaps in a synthetic body that cycles through
the poses; `?demo=surya#practice/surya` runs Sūrya Namaskāra;
`?demo=vrksasana#practice/virabhadrasana2` shows one body while another
pose is chosen, to see the corrections.

## Tests
```bash
npm test
```
Checks on synthetic bodies: every pose accepts its own figure, from any
angle and on either side; corrections are right; the Sūrya Namaskāra tracker
follows two half-rounds, reports a skipped position and a repeated leg; the
classifier's features don't change when the body turns or moves; the person
practising is followed when someone else is in view. Real-person accuracy is
the table above.

## Retraining
The dataset isn't kept in this repository. To retrain, download 3DYoga90
into a scratch folder, then:

```bash
python3 tools/extract_3dyoga90.py 3DYoga90.csv raw/ frames.jsonl      # needs pandas + pyarrow
node tools/build_features.mjs frames.jsonl feat 3
python3 tools/train_model.py feat models/ --oof oof.json --cross-view  # needs torch
node tools/calibrate.mjs frames.jsonl calibration.json --oof oof.json
node tools/measure_autodetect.mjs frames.jsonl oof.json
```

`VIEW_AUG=0 node tools/build_features.mjs …` builds features without the
change of viewpoint, for comparison.

`tools/build_library.mjs` rebuilds `asanas_more.js` from
`tools/data/content.json` (names, steps, care notes, drafted checks),
data figures (`tools/figures_from_data.mjs`) and measured ranges.

## Credits and licence
- **3DYoga90** ([github.com/sykim52/3DYoga90](https://github.com/sykim52/3DYoga90),
  [arXiv:2310.10131](https://arxiv.org/abs/2310.10131)), CC BY-NC 4.0. The
  trained model and measured ranges are derived from it, so this project
  must stay **non-commercial**.
- MediaPipe Tasks Vision 1.2.3 (Apache 2.0), pinned, from jsDelivr.
- `camera.js` and the design system are shared with Mudra Companion.
