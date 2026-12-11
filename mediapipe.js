// mediapipe.js
// Singleton PoseLandmarker loader, so the model is downloaded and initialised once.

// Pinned, like Mudra Companion: "@latest" can move to a new major version. Bump on purpose.
const VISION_VERSION = '1.2.3';
const VISION_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/vision_bundle.mjs`;
const VISION_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/wasm`;
// "full" (~9 MB) is the default: steadier joints than "lite", far smaller than
// "heavy". "heavy" (~30 MB) tracks unusual shapes (inversions, floor poses,
// dim rooms) noticeably better, at about half the frame rate.
const POSE_MODELS = {
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
  heavy: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task',
};

// GPU first; if the browser/GPU can't run it (no WebGL2, blocked, driver bug),
// fall back to CPU instead of failing the whole page.
async function createWithFallback(create) {
  try { return await create('GPU'); }
  catch (err) {
    console.warn('MediaPipe GPU delegate failed, falling back to CPU:', err);
    return create('CPU');
  }
}

let _landmarker = null;
let _variant = null;
let _loadingPromise = null;
let _loadingVariant = null;

export function getLoadedLandmarker() {
  return _landmarker;
}
export function getLoadedVariant() {
  return _variant;
}

// Up to two people are tracked, so the app can keep following the person
// practising when someone else walks into view (see room.js).
export function loadLandmarker(variant = 'full') {
  if (!POSE_MODELS[variant]) variant = 'full';
  if (_landmarker && _variant === variant) return Promise.resolve(_landmarker);
  if (_loadingPromise && _loadingVariant === variant) return _loadingPromise;
  _loadingVariant = variant;
  const p = (async () => {
    const { PoseLandmarker, FilesetResolver } = await import(VISION_BUNDLE);
    const vision = await FilesetResolver.forVisionTasks(VISION_WASM);
    const lm = await createWithFallback((delegate) => PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: POSE_MODELS[variant], delegate },
      runningMode: 'VIDEO',
      numPoses: 2,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    }));
    if (_loadingVariant !== variant) { lm.close(); return _landmarker; }   // superseded
    const old = _landmarker;
    _landmarker = lm;
    _variant = variant;
    if (old) old.close();
    return lm;
  })();
  _loadingPromise = p;
  // A failed load must not be cached, or "Try again" could never succeed.
  p.catch(() => { if (_loadingPromise === p) _loadingPromise = null; });
  p.then(() => { if (_loadingPromise === p) _loadingPromise = null; });
  return p;
}
