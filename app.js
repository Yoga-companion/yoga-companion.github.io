// app.js
// Top-level driver: the Learn view (catalogue of āsanas) and the Practice
// view (camera, live body overlay, one correction at a time, hold timer).

import { ASANAS, ASANA_BY_ID, CATEGORIES, CLASS_NAMES } from './asanas.js';
import { figureSVG, toLandmarks, blendFigures } from './figure.js';
import { computeFeatures, bodyCoverage, BODY_CONNECTIONS, BODY_JOINTS } from './pose.js';
import { scoreAsana, rankAsanas } from './scorer.js';
import { loadModel, predict, classifierFeatures, POOL, poolProbs } from './classifier.js';
import { SURYA_POSES, SURYA_STEPS, BREATH_WORD, createSurya, scoreSurya, stepSurya, suryaLegWord, suryaFigure } from './surya.js';
import { createLandmarkFilter } from './smoothing.js';
import { choosePerson, bodyBox, createStillness, checkLight } from './room.js';
import { createVoter } from './autodetect.js';
import { loadLandmarker, getLoadedLandmarker, getLoadedVariant } from './mediapipe.js';
import { openCamera, describeCameraError, watchCameraPermission } from './camera.js';

// ?demo=tour (every pose in turn) or ?demo=<id>: a synthetic body instead of
// the camera, for trying the Practice screen without standing up.
const DEMO = new URLSearchParams(location.search).get('demo');

// ============================================================ tuning
const AUTO = { windowMs: 500, lockMs: 300, keepMs: 150 }; // auto-detect timing, see autodetect.js
const PROB_TAU_MS = 80;        // the classifier's output is smoothed over about this long
const AUTO_MIN_P = 0.5;        // auto-detect: the classifier must be at least this sure …
const STILL = 0.8;             // … while the body is roughly still (torso lengths / s) …
const STILL_SPAN_MS = 300;     // … over this long (room.js, createStillness) …
const AUTO_RULES_MIN = 0.5;    // … and the pose's own checks give it at least this (tools/measure_autodetect.mjs)
const AGREE_P = 0.12;          // guided: the classifier must give the chosen pose at least this
const LIGHT_EVERY_MS = 1000;
const OUT_GRACE_MS = 1500;     // a brief wobble out of the pose doesn't reset the hold
const CUE_SETTLE_MS = 450;     // a new correction must persist this long before it shows
const MODEL_WAIT_MS = 60000;
const COLOR = { bone: '#d9b45a', good: '#7fd3c6', joint: '#f5ead6', fix: '#d2452c' };
const CAMERA_HINT = {
  front: 'Face the camera, with your whole body in view.',
  side: 'Turn side-on to the camera, with your whole body in view.',
};

const $ = (sel) => document.querySelector(sel);

// ============================================================ boot
(async function boot() {
  await null;                       // let the rest of the module initialise
  buildCatalog();
  animateHero();
  buildPicker();
  wireNavigation();
  applyHash();
  window.addEventListener('hashchange', applyHash);
})();

// ============================================================ LEARN
function buildCatalog() {
  const root = $('#asana-sections');
  root.innerHTML = CATEGORIES.map((c) => {
    const items = ASANAS.filter((a) => a.cat === c.id);
    return `
      <section class="cat" id="cat-${c.id}" data-cat="${c.id}">
        <header class="cat-header">
          <h2 class="cat-title">${c.title}</h2>
          <span class="cat-count">${items.length}</span>
          <p class="cat-subtitle">${c.subtitle}</p>
        </header>
        <div class="asana-grid">${items.map(cardHtml).join('')}</div>
      </section>`;
  }).join('');
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-practise]');
    if (btn) goFromButton('practice', btn.dataset.practise);
  });

  // Sūrya Namaskāra: the twelve positions with breath and mantra.
  $('#surya-learn-strip').innerHTML = SURYA_STEPS.map((st, i) => {
    const p = SURYA_POSES[st.pose];
    return `<li class="surya-learn-step">
      <div class="figure-plate">${figureSVG(suryaFigure(i), { label: p.names.en })}</div>
      <div class="surya-learn-n">${i + 1}</div>
      <div class="surya-learn-iast">${p.names.iast}</div>
      <div class="surya-learn-breath">${BREATH_WORD[st.breath]}</div>
      <div class="surya-learn-mantra">${st.mantra[1]}</div>
    </li>`;
  }).join('');

  // Find a pose: a category, and/or a few letters of any of its names
  // (diacritics optional: "virabhadra" finds Vīrabhadrāsana).
  const fold = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const chips = $('#cat-chips');
  chips.innerHTML = `<button type="button" class="chip active" data-cat="">All <span>${ASANAS.length}</span></button>` +
    CATEGORIES.map((c) => `<button type="button" class="chip" data-cat="${c.id}">${c.title} <span>${ASANAS.filter((a) => a.cat === c.id).length}</span></button>`).join('');
  let cat = '';
  const search = $('#pose-search');
  const apply = () => {
    const q = fold(search.value.trim());
    let shown = 0;
    root.querySelectorAll('.grid-card').forEach((el) => {
      const a = ASANA_BY_ID[el.dataset.id];
      const hay = fold(`${a.names.iast} ${a.names.en} ${a.names.sa} ${a.id}`);
      const ok = (!cat || a.cat === cat) && (!q || hay.includes(q));
      el.hidden = !ok;
      shown += ok;
    });
    root.querySelectorAll('.cat').forEach((sec) => {
      const n = sec.querySelectorAll('.grid-card:not([hidden])').length;
      sec.hidden = !n;
      const count = sec.querySelector('.cat-count');
      if (count) count.textContent = n;
    });
    $('#catalog-empty').hidden = shown > 0;
  };
  chips.addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    cat = b.dataset.cat;
    chips.querySelectorAll('.chip').forEach((x) => x.classList.toggle('active', x === b));
    apply();
  });
  search.addEventListener('input', apply);
}

function cardHtml(a) {
  return `
    <article class="grid-card" data-id="${a.id}">
      <div class="grid-card-art figure-plate">${figureSVG(a.figure, { label: a.names.en })}</div>
      <div class="grid-card-names">
        <div class="grid-card-sa">${a.names.sa}</div>
        <div class="grid-card-iast">${a.names.iast}</div>
        <div class="grid-card-en">${a.names.en}</div>
      </div>
      <div class="grid-card-meaning">${a.meaning}</div>
      <div class="grid-card-section"><span class="grid-card-label">Form</span>
        <ol>${a.form.map((s) => `<li>${s}</li>`).join('')}</ol></div>
      <div class="grid-card-section"><span class="grid-card-label">Benefit</span>${a.benefit}</div>
      <div class="grid-card-section grid-card-care"><span class="grid-card-label">Care</span>${a.care}</div>
      <div class="grid-card-foot">
        <span class="cam-hint">${a.camera === 'side' ? 'Side-on to camera' : 'Face the camera'} · ${a.hold} s</span>
        <button type="button" class="btn btn-ghost btn-sm" data-practise="${a.id}">Practise ›</button>
      </div>
    </article>`;
}

// Hero: a slow cross-fade through the reference figures.
function animateHero() {
  const host = $('#hero-plates');
  host.innerHTML = '<div class="hero-plate figure-plate on"></div><div class="hero-plate figure-plate"></div>' +
                   '<div class="hero-plate-label"></div>';
  const plates = [...host.querySelectorAll('.hero-plate')];
  const label = host.querySelector('.hero-plate-label');
  const order = ['vrksasana', 'virabhadrasana2', 'trikonasana', 'adhomukhasvanasana', 'navasana',
                 'utkatasana', 'bhujangasana', 'virabhadrasana1', 'setubandha', 'uttanasana'];
  let i = 0, front = 0;
  const show = () => {
    const a = ASANA_BY_ID[order[i++ % order.length]];
    const next = plates[1 - front];
    next.innerHTML = figureSVG(a.figure);
    next.classList.add('on');
    plates[front].classList.remove('on');
    front = 1 - front;
    label.classList.remove('show');
    label.innerHTML = `<span class="hero-plate-sa">${a.names.sa}</span><span class="hero-plate-iast">${a.names.iast}</span>`;
    void label.offsetWidth;
    label.classList.add('show');
  };
  show();
  setInterval(show, 4200);
}

// ============================================================ navigation
function wireNavigation() {
  document.querySelectorAll('[data-go]').forEach((el) => {
    if (el.tagName === 'BUTTON' && !el.hasAttribute('type')) el.setAttribute('type', 'button');
    el.addEventListener('click', (e) => { e.preventDefault(); goFromButton(el.dataset.go); });
  });
}

// "Open the camera", "Practice ›" and "Practise ›" always mean the real
// camera: if the page was opened in demo mode, reload it without the demo.
function goFromButton(view, id = null) {
  if (DEMO && view === 'practice') {
    location.href = `${location.pathname}#practice${id ? `/${id}` : ''}`;
    return;
  }
  go(view, id);
}

// #practice, or #practice/<asana-id> to practise one pose.
function parseHash() {
  const m = location.hash.match(/^#practice(?:\/([\w-]+))?$/);
  if (!m) return { view: 'learn', id: null };
  return { view: 'practice', id: m[1] === 'surya' || ASANA_BY_ID[m[1]] ? m[1] : null };
}

function go(view, id = null) {
  const hash = view === 'practice' ? `#practice${id ? `/${id}` : ''}` : '';
  history.replaceState(null, '', hash || location.pathname + location.search);
  applyHash();
}

function applyHash() {
  const { view, id } = parseHash();
  document.body.dataset.view = view;
  document.querySelectorAll('.nav-tab').forEach((t) => t.classList.toggle('active', t.dataset.go === view));
  if (view === 'practice') {
    window.scrollTo(0, 0);
    enterPractice(id);
  } else {
    exitPractice();
  }
}

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('show'); void el.offsetWidth;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 3500);
}

// ============================================================ PRACTICE
let video, canvas, ctx, cardEl, nameEl, metaEl, confEl, cueEl, hintEl, dotEl, debugEl, loaderEl, pickerEl;
let domWired = false, loopRunning = false, booting = null, loaderTimer = null;
let permissionWatched = false, debugMode = false;

const S = {
  target: null,                // chosen pose ('surya' for Sūrya Namaskāra), or null for auto-detect
  locked: null,                // auto-detect: the pose being done
  holdMs: 0, outSince: 0, lastTs: 0, done: false,
  img: null, world: null,      // smoothed landmarks
  probs: null, pooled: null, top: null, // classifier output, smoothed; pooled: see POOL
  speed: 0, center: null,      // how fast the body moves; where the tracked person is
  light: null, lightAt: 0,
  surya: null,
  lastVideoTime: -1, lastDemo: 0,
  cueShown: '', cueNext: '', cueSince: 0,
  cardFor: undefined,
};
const imgFilter = createLandmarkFilter({ minCutoff: 1.2, beta: 4 });
const worldFilter = createLandmarkFilter({ minCutoff: 1.2, beta: 2 });
const stillness = createStillness(STILL_SPAN_MS);
const voter = createVoter(AUTO);

// ------------------------------------------------------------ classifier
// Trained on real people (see classifier.js); without it the rule checks
// alone decide, as in the first prototype.
// Classes the model can't tell apart are pooled (classifier.js, POOL); among
// their poses the rule checks choose (RULE_PICK, e.g. Pādahastāsana or Ardha
// Uttānāsana).
let MODEL = null, CLASS_ASANA = [];
const RULE_PICK = {};
const idOfKey = (k) => ASANAS.find((a) => a.key === k)?.id ?? null;
const modelReady = (async () => {
  try {
    const res = await fetch('models/asana_mlp.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    MODEL = loadModel(await res.json());
    CLASS_ASANA = MODEL.classes.map(idOfKey);
    for (const [from, to] of Object.entries(POOL)) {
      const a = idOfKey(to), b = idOfKey(from);
      if (a && b) (RULE_PICK[a] ||= []).push(b);
    }
  } catch (err) {
    console.warn('Pose classifier unavailable; using the rule checks alone.', err);
  }
})();

function className(i) {
  const id = CLASS_ASANA[i];
  if (id) return ASANA_BY_ID[id].names.en;
  const n = CLASS_NAMES[MODEL.classes[i]];
  return n ? n[1] : MODEL.classes[i];
}

function updateProbs(f, dt) {
  if (!MODEL) { S.probs = S.pooled = S.top = null; return; }
  const x = classifierFeatures(S.world, f);
  if (!x) return;
  const p = predict(MODEL, x);
  if (!S.probs) S.probs = p;
  else {
    const k = 1 - Math.exp(-dt / PROB_TAU_MS);
    for (let i = 0; i < p.length; i++) S.probs[i] += k * (p[i] - S.probs[i]);
  }
  S.pooled = poolProbs(S.probs, MODEL.classes);
  let best = 0;
  for (let i = 1; i < S.pooled.length; i++) if (S.pooled[i] > S.pooled[best]) best = i;
  S.top = { i: best, p: S.pooled[best], id: CLASS_ASANA[best] };
}

function probOf(id) {
  if (!S.pooled || !ASANA_BY_ID[id]?.key) return null;
  const i = MODEL.classes.indexOf(ASANA_BY_ID[id].key);
  return i < 0 ? null : S.pooled[i];
}

// Guided practice: the checks give the corrections; the classifier makes sure
// the overall shape really is the chosen pose before the hold timer runs.
// (Not for a pose whose dataset clips contradict it — `trustModel: false`,
// see tools/data/content.json — where the model learned the wrong shape.)
function withClassifier(a, res) {
  const p = a.trustModel === false ? null : probOf(a.id);
  res.p = p;
  res.agree = p == null || p >= AGREE_P || S.top?.id === a.id;
  res.display = res.mean * (res.agree ? 1 : 0.8);
  if (res.inPose && !res.agree) {
    res.inPose = false;
    res.cue = S.top && S.top.p >= 0.5
      ? `This looks more like ${className(S.top.i)} — compare your shape with the picture.`
      : 'Nearly — compare your shape with the picture.';
  }
  return res;
}

function buildPicker() {
  pickerEl = $('#picker');
  pickerEl.innerHTML = '<option value="">Auto-detect</option>' +
    '<optgroup label="Sequences"><option value="surya">Sūrya Namaskāra · Sun salutation</option></optgroup>' + CATEGORIES.map((c) =>
    `<optgroup label="${c.title}">${ASANAS.filter((a) => a.cat === c.id)
      .map((a) => `<option value="${a.id}">${a.names.iast} · ${a.names.en}</option>`).join('')}</optgroup>`).join('');
  pickerEl.addEventListener('change', () => go('practice', pickerEl.value || null));
}

function wirePracticeDom() {
  video = $('#webcam'); canvas = $('#overlay'); ctx = canvas.getContext('2d');
  cardEl = $('#card'); nameEl = $('#status-name'); metaEl = $('#status-meta');
  confEl = $('#conf-fill'); cueEl = $('#cue'); hintEl = $('#hint'); dotEl = $('#status-dot');
  debugEl = $('#debug'); loaderEl = $('#loader');
  window.addEventListener('keydown', (e) => {
    const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName);
    if ((e.key === 'd' || e.key === 'D') && document.body.dataset.view === 'practice' && !typing) {
      debugMode = !debugMode;
      debugEl.classList.toggle('visible', debugMode);
    }
  });
  window.addEventListener('pagehide', exitPractice);
  // High-accuracy tracking: MediaPipe's heavy model, remembered on this device.
  const hq = $('#hq-toggle');
  const showHq = () => {
    hq.setAttribute('aria-pressed', String(tracking() === 'heavy'));
    hq.querySelector('span').textContent = tracking() === 'heavy' ? 'on' : 'off';
  };
  showHq();
  hq.addEventListener('click', () => {
    try { localStorage.setItem('yoga.tracking', tracking() === 'heavy' ? 'full' : 'heavy'); } catch { /* private mode */ }
    showHq();
    if (!DEMO) bootPractice();
  });
  // The demo badge doubles as the way out: same pose, real camera.
  $('#demo-badge').addEventListener('click', () => { location.href = location.pathname + location.hash; });
  domWired = true;
}

function enterPractice(id) {
  if (!domWired) wirePracticeDom();
  setTarget(id);
  if (DEMO) {
    window.__yogaState = S;          // for inspecting the demo from the console
    $('#demo-badge').hidden = false;
    video.style.display = 'none';
    canvas.width = 1280; canvas.height = 720;
    hideLoader();
    startLoop();
    return;
  }
  bootPractice();
}

function exitPractice() {
  if (video && video.srcObject) {
    video.pause();
    for (const t of video.srcObject.getTracks()) t.stop();
    video.srcObject = null;
  }
  S.lastVideoTime = -1;
  S.img = S.world = null;
}

function setTarget(id) {
  if (S.target === id && S.cardFor !== undefined) return;
  S.target = id;
  S.locked = null;
  voter.reset();
  S.surya = id === 'surya' ? createSurya() : null;
  resetHold();
  if (pickerEl) pickerEl.value = id || '';
  renderCard(id);
}

function resetHold() { S.holdMs = 0; S.outSince = 0; S.done = false; }

function tracking() {
  try { return localStorage.getItem('yoga.tracking') === 'heavy' ? 'heavy' : 'full'; } catch { return 'full'; }
}
const trackingReady = () => getLoadedVariant() === tracking();

// Camera + pose model. Safe to call repeatedly; concurrent calls share one run.
function bootPractice() {
  if (booting) return booting;
  booting = (async () => {
    try {
      const poseModel = trackingReady() ? Promise.resolve() : loadPoseModel();
      poseModel.catch(() => {});
      if (!video.srcObject) {
        setLoader('Waiting for camera permission — click Allow in your browser…');
        await openCamera(video);
        if (document.body.dataset.view !== 'practice') { exitPractice(); return; }
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      } else {
        await video.play().catch(() => {});
      }
      if (!trackingReady()) {
        // Switching models: keep tracking with the old one until the new one is ready.
        if (getLoadedLandmarker()) toast(tracking() === 'heavy' ? 'Loading high-accuracy tracking (about 30 MB the first time)…' : 'Switching to standard tracking…');
        else setLoader('Camera ready. Loading body tracking (the first time takes about 10 seconds)…', { tick: true });
        await poseModel;
      }
      hideLoader();
      startLoop();
    } catch (err) {
      showPracticeError(err);
    } finally {
      booting = null;
    }
  })();
  return booting;
}

async function loadPoseModel() {
  let timer;
  const timeout = new Promise((_, rej) => {
    timer = setTimeout(() => rej(new Error('model-timeout')), MODEL_WAIT_MS);
  });
  try {
    await Promise.race([loadLandmarker(tracking()), timeout]);
  } catch (err) {
    err.isModel = true;
    throw err;
  } finally { clearTimeout(timer); }
}

function showPracticeError(err) {
  console.error(err);
  if (err?.isModel) {
    setLoader(err.message === 'model-timeout'
      ? 'Body tracking is taking too long to load. Check your internet connection (it downloads about 9 MB the first time).'
      : 'Body tracking could not be loaded. Check your internet connection.', { retry: true });
    return;
  }
  setLoader(describeCameraError(err), { retry: true });
  if (err?.kind === 'blocked' && !permissionWatched) {
    permissionWatched = true;
    watchCameraPermission(() => { if (document.body.dataset.view === 'practice') bootPractice(); });
  }
}

function setLoader(msg, { retry = false, tick = false } = {}) {
  clearInterval(loaderTimer);
  loaderEl.classList.add('visible');
  loaderEl.innerHTML = `<div class="loader-pulse${retry ? ' off' : ''}"></div><span class="loader-msg"></span>` +
    (retry ? '<button type="button" class="btn btn-primary loader-retry">Try again</button>' : '');
  const span = loaderEl.querySelector('.loader-msg');
  span.textContent = msg;
  if (retry) loaderEl.querySelector('.loader-retry').addEventListener('click', () => bootPractice());
  if (tick) {
    const t0 = Date.now();
    loaderTimer = setInterval(() => { span.textContent = `${msg} ${Math.round((Date.now() - t0) / 1000)}s`; }, 1000);
  }
}
function hideLoader() { clearInterval(loaderTimer); loaderEl.classList.remove('visible'); }

// ------------------------------------------------------------ frame loop
function startLoop() {
  if (loopRunning) return;
  loopRunning = true;
  requestAnimationFrame(loop);
}

function loop(ts) {
  if (document.body.dataset.view === 'practice') {
    if (DEMO) {
      if (ts - S.lastDemo >= 33) { S.lastDemo = ts; processFrame(demoFrame(ts), ts); }
    } else {
      const pl = getLoadedLandmarker();
      if (pl && video.readyState >= 2 && video.currentTime !== S.lastVideoTime) {
        S.lastVideoTime = video.currentTime;
        const r = pl.detectForVideo(video, performance.now());
        // Two people may be found; keep following the one practising.
        const k = choosePerson(r.landmarks, S.center);
        processFrame({ image: r.landmarks?.[k], world: r.worldLandmarks?.[k] }, ts);
      }
    }
  }
  requestAnimationFrame(loop);
}

function processFrame(frame, ts) {
  const dt = S.lastTs ? Math.max(0, Math.min(ts - S.lastTs, 500)) : 0;
  S.lastTs = ts;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!frame.image || !frame.world) {
    S.img = S.world = null;
    S.probs = S.pooled = S.top = null;
    imgFilter.reset(); worldFilter.reset(); stillness.reset();
    showNoBody('Step into view — the camera needs to see your whole body.', ts, dt);
    return;
  }
  S.img = imgFilter.filter(frame.image, ts);
  const world = worldFilter.filter(frame.world, ts);
  S.speed = stillness.update(world, ts);
  S.world = world;
  const box = bodyBox(S.img);
  if (box) S.center = { x: box.cx, y: box.cy };
  if (!DEMO && ts - S.lightAt > LIGHT_EVERY_MS) { S.lightAt = ts; S.light = checkLight(video, box); }

  const cov = bodyCoverage(S.img);
  if (!cov.ok) {
    drawBody(S.img, null);
    showNoBody(cov.missing.includes('feet') || cov.missing.includes('knees')
      ? 'Step back — I need to see you from head to toe.'
      : 'Move into the middle of the picture.', ts, dt);
    return;
  }

  const f = computeFeatures(S.world);
  updateProbs(f, dt);
  if (S.target === 'surya') { suryaFrame(f, ts); if (debugMode) drawDebug(f, [], null); return; }
  const ranked = S.target && MODEL ? [] : rankAsanas(f, ASANAS, S.img);
  let res = null;
  if (S.target) {
    res = withClassifier(ASANA_BY_ID[S.target], scoreAsana(ASANA_BY_ID[S.target], f, S.img));
  } else {
    autoDetect(ranked, ts, dt);
    if (S.locked) res = withClassifier(ASANA_BY_ID[S.locked], scoreAsana(ASANA_BY_ID[S.locked], f, S.img));
  }
  drawBody(S.img, res);
  tickHold(!!res?.inPose, ts, dt);
  updatePanel(res, ranked, ts, box);
  if (debugMode) drawDebug(f, ranked, res);
}

// Auto-detect: name a pose once it has clearly led for most of the last
// moment — by the classifier when it is loaded (only while the body is
// roughly still, so passing through a shape on the way to another doesn't
// count, and only when the pose's own checks half agree: facing the camera,
// depth is unclear and the classifier alone can name a lookalike), else by
// the rule checks.
function autoDetect(ranked, ts, dt) {
  let vote = null;
  if (MODEL) {
    if (S.top && S.top.id && S.top.p >= AUTO_MIN_P && S.speed < STILL) {
      const pick = pickByRules(S.top.id, ranked);
      if (pick.score >= AUTO_RULES_MIN) vote = pick.id;
    }
  } else {
    const [top, second] = ranked;
    if (top.score >= 0.5 && top.score - second.score >= 0.08) vote = top.id;
  }
  const next = voter.update(vote, ts, dt);
  if (next !== S.locked) {
    S.locked = next;
    resetHold();
    renderCard(next);
  }
}

// Among poses the model sees as one shape (POOL), the rule checks choose.
// Returns the pose and its rule score.
function pickByRules(id, ranked) {
  const score = (x) => ranked.find((r) => r.id === x)?.score ?? 0;
  const best = (RULE_PICK[id] || []).reduce((b, x) => (score(x) > score(b) ? x : b), id);
  return { id: best, score: score(best) };
}

function tickHold(inPose, ts, dt) {
  const id = S.target || S.locked;
  if (!id || id === 'surya') { resetHold(); renderHold(null); return; }
  if (inPose) {
    S.holdMs += dt;
    S.outSince = 0;
  } else if (!S.outSince) {
    S.outSince = ts;
  } else if (ts - S.outSince > OUT_GRACE_MS) {
    resetHold();
  }
  const a = ASANA_BY_ID[id];
  if (!S.done && S.holdMs >= a.hold * 1000) {
    S.done = true;
    toast(`Well held — ${a.hold} seconds in ${a.names.iast}.`);
  }
  renderHold(a, inPose);
}

// ------------------------------------------------------------ panel & card
function setText(el, text) { if (el.textContent !== text) el.textContent = text; }

// Corrections change only after they have held for a moment, so the text
// doesn't flicker between two joints that are both a little off.
function settledCue(cue, ts) {
  if (cue === S.cueShown) { S.cueNext = cue; return cue; }
  if (cue !== S.cueNext) { S.cueNext = cue; S.cueSince = ts; }
  if (!S.cueShown || ts - S.cueSince >= CUE_SETTLE_MS) S.cueShown = cue;
  return S.cueShown;
}

// The line under the cue: room problems first, then framing, then the
// camera angle the pose needs.
function roomHint(a, box) {
  if (S.light?.advice) return S.light.advice;
  if (box && Math.max(box.w, box.h) < 0.28) return 'Come a little closer to the camera.';
  return a ? CAMERA_HINT[a.camera] : '';
}

function updatePanel(res, ranked, ts, box) {
  const id = S.target || S.locked;
  const a = id ? ASANA_BY_ID[id] : null;
  // Shown to the user: the plain average of the checks (the ranking score also
  // penalises the worst joint, which reads oddly next to "in the pose").
  const score = res ? res.display ?? res.mean : 0;
  const inPose = !!res?.inPose;

  setText(nameEl, a ? a.names.iast : 'Searching…');
  dotEl.classList.toggle('in-pose', inPose);
  confEl.classList.toggle('in-pose', inPose);
  confEl.style.width = `${Math.round(score * 100)}%`;

  if (a) {
    setText(metaEl, `${a.names.en} · match ${Math.round(score * 100)}%${S.target ? '' : ' · auto-detected'}`);
    // In the pose with an advice-only check still off (scorer.js, gate: false):
    // keep counting, and offer it as a refinement.
    const refine = inPose && res.worst && res.worst.check.gate === false && res.worst.s < 0.5 ? res.cue : '';
    const cue = inPose ? (refine ? `Good — hold it. To refine: ${refine}` : 'Hold it there — breathe slowly and evenly.') : res.cue;
    setText(cueEl, settledCue(cue, ts));
    cueEl.classList.toggle('good', inPose);
    setText(hintEl, roomHint(a, box));
  } else {
    let looks = '';
    if (MODEL && S.top?.p >= 0.4) {
      looks = S.top.id ? `Looks like ${className(S.top.i)}…` : `Looks like ${className(S.top.i)} — not in the guided library yet.`;
    } else if (!MODEL && ranked[0]?.score >= 0.45) looks = `Looks like ${ASANA_BY_ID[ranked[0].id].names.en}…`;
    setText(metaEl, looks);
    setText(cueEl, settledCue('Move into a pose and hold it still, or choose one above for step-by-step guidance.', ts));
    cueEl.classList.remove('good');
    setText(hintEl, S.light?.advice || 'Auto-detect is on.');
  }
}

function showNoBody(msg, ts, dt) {
  const id = S.target || S.locked;
  setText(nameEl, id === 'surya' ? 'Sūrya Namaskāra' : id ? ASANA_BY_ID[id].names.iast : 'Searching…');
  if (S.light?.advice) setText(hintEl, S.light.advice);
  setText(metaEl, '');
  confEl.style.width = '0%';
  dotEl.classList.remove('in-pose');
  setText(cueEl, settledCue(msg, ts));
  cueEl.classList.remove('good');
  tickHold(false, ts, dt);
}

function renderCard(id) {
  if (!cardEl || S.cardFor === id) return;
  S.cardFor = id;
  if (!id) { cardEl.classList.remove('visible'); return; }
  if (id === 'surya') { renderSuryaCard(); return; }
  const a = ASANA_BY_ID[id];
  cardEl.classList.remove('visible');
  cardEl.innerHTML = `
    <div class="card-plate figure-plate">${figureSVG(a.figure, { label: a.names.en })}</div>
    <div class="card-text">
      <div class="card-sa">${a.names.sa}</div>
      <div class="card-iast">${a.names.iast}</div>
      <div class="card-en">${a.names.en}</div>
    </div>
    <div class="hold">
      <svg class="hold-ring" viewBox="0 0 44 44" aria-hidden="true">
        <circle class="hold-track" cx="22" cy="22" r="19"/>
        <circle class="hold-fill" cx="22" cy="22" r="19" pathLength="100"/>
      </svg>
      <div>
        <div class="hold-num"><span class="hold-sec">0</span><small> / ${a.hold} s</small></div>
        <div class="hold-label">Hold, breathing evenly</div>
      </div>
    </div>
    <ol class="card-steps">${a.form.map((s) => `<li>${s}</li>`).join('')}</ol>`;
  requestAnimationFrame(() => cardEl.classList.add('visible'));
}

function renderHold(a, inPose) {
  const box = cardEl?.querySelector('.hold');
  if (!box || !a) return;
  const goal = a.hold * 1000;
  const sec = Math.min(a.hold, Math.floor(S.holdMs / 1000));
  setText(box.querySelector('.hold-sec'), String(sec));
  box.querySelector('.hold-fill').style.strokeDashoffset = String(100 - Math.min(100, (S.holdMs / goal) * 100));
  box.classList.toggle('holding', inPose && !S.done);
  box.classList.toggle('done', S.done);
  setText(box.querySelector('.hold-label'), S.done ? 'Well held — rest, then try the other side' : 'Hold, breathing evenly');
}

// ------------------------------------------------------------ Sūrya Namaskāra
function suryaFrame(f, ts) {
  const scores = scoreSurya(f);
  const st = stepSurya(S.surya, scores, ts);
  const cur = st.step >= 0 ? SURYA_STEPS[st.step] : SURYA_STEPS[0];
  const res = scores[cur.pose];
  const good = st.step >= 0 && res.mean >= 0.85;
  drawBody(S.img, { ...res, inPose: good });
  if (st.event === 'start') toast('Sūrya Namaskāra begun — flow with the breath.');
  if (st.event === 'restart') toast('Starting this half-round again from Praṇāmāsana.');
  if (st.event === 'half') {
    const sum = st.summary;
    toast(`Half-round ${sum.half} done in ${Math.round(sum.ms / 1000)} s${sum.weak.length ? ` — see the card for what to work on` : ' — well done'}.`);
  }
  if (st.event || S.cardFor !== 'surya') updateSuryaCard(st);
  updateSuryaPanel(st, res, good, ts);
}

function updateSuryaPanel(st, res, good, ts) {
  if (st.step < 0) {
    setText(nameEl, 'Sūrya Namaskāra');
    setText(metaEl, 'Sun salutation · 12 positions');
    confEl.style.width = `${Math.round(res.mean * 100)}%`;
    setText(cueEl, settledCue('Stand side-on to the camera, palms together at the chest, to begin.', ts));
    cueEl.classList.remove('good');
    dotEl.classList.remove('in-pose'); confEl.classList.remove('in-pose');
    setText(hintEl, S.light?.advice || CAMERA_HINT.side);
    return;
  }
  const step = SURYA_STEPS[st.step];
  const pose = SURYA_POSES[step.pose];
  const next = SURYA_STEPS[(st.step + 1) % 12];
  const nextPose = SURYA_POSES[next.pose];
  setText(nameEl, `${st.step + 1}. ${pose.names.iast}`);
  const round = Math.floor(st.halves / 2) + 1;
  setText(metaEl, `${pose.names.en} · round ${round}, ${st.halves % 2 ? 'second' : 'first'} half · ${step.mantra[1]}`);
  confEl.style.width = `${Math.round(res.mean * 100)}%`;
  dotEl.classList.toggle('in-pose', good); confEl.classList.toggle('in-pose', good);
  const cue = good || !res.cue
    ? `Next: ${nextPose.names.iast} — ${BREATH_WORD[next.breath]}.`
    : res.cue;
  setText(cueEl, settledCue(cue, ts));
  cueEl.classList.toggle('good', good);
  setText(hintEl, S.light?.advice || st.notes[st.notes.length - 1] || CAMERA_HINT.side);
}

function renderSuryaCard() {
  cardEl.classList.remove('visible');
  cardEl.innerHTML = `
    <div class="card-kicker" id="surya-kicker">Begin with</div>
    <div class="card-plate figure-plate" id="surya-plate"></div>
    <div class="card-text">
      <div class="card-sa" id="surya-name-sa"></div>
      <div class="card-iast" id="surya-name"></div>
      <div class="card-en" id="surya-breath"></div>
    </div>
    <div class="surya-mantra"><span id="surya-mantra-sa"></span><span id="surya-mantra"></span></div>
    <ol class="surya-strip">${SURYA_STEPS.map((_, i) => `<li data-i="${i}">${i + 1}</li>`).join('')}</ol>
    <div class="surya-round" id="surya-round"></div>
    <div class="surya-summary" id="surya-summary"></div>`;
  updateSuryaCard(S.surya ?? createSurya());
  requestAnimationFrame(() => cardEl.classList.add('visible'));
}

// The card shows the position to move into next, its mantra and breath, and
// progress through the round.
function updateSuryaCard(st) {
  const plate = cardEl.querySelector('#surya-plate');
  if (!plate) return;
  const i = st.step < 0 ? 0 : (st.step + 1) % 12;
  const step = SURYA_STEPS[i];
  const pose = SURYA_POSES[step.pose];
  const half = st.halves % 2;
  if (plate.dataset.i !== `${i}/${half}`) {
    plate.dataset.i = `${i}/${half}`;
    plate.innerHTML = figureSVG(suryaFigure(i, half), { label: pose.names.en });
  }
  setText(cardEl.querySelector('#surya-kicker'), st.step < 0 ? 'Begin with' : `Next · position ${i + 1} of 12`);
  setText(cardEl.querySelector('#surya-name-sa'), pose.names.sa);
  setText(cardEl.querySelector('#surya-name'), pose.names.iast);
  setText(cardEl.querySelector('#surya-breath'), `${pose.names.en} · ${BREATH_WORD[step.breath]}`);
  setText(cardEl.querySelector('#surya-mantra-sa'), step.mantra[0]);
  setText(cardEl.querySelector('#surya-mantra'), step.mantra[1]);
  cardEl.querySelectorAll('.surya-strip li').forEach((li, k) => {
    li.classList.toggle('done', st.step >= 0 && k <= st.step);
    li.classList.toggle('current', k === st.step);
    li.classList.toggle('next', k === i && st.step >= 0);
  });
  const round = Math.floor(st.halves / 2) + 1;
  const other = st.lastBackLeg === 'L' ? 'R' : 'L';
  const leg = st.backLeg ? `${suryaLegWord(st.backLeg)} leg back`
    : st.lastBackLeg ? `step the ${suryaLegWord(other)} leg back this half` : 'either leg back first';
  setText(cardEl.querySelector('#surya-round'),
    `Round ${round} · ${st.halves % 2 ? 'second' : 'first'} half · ${leg} · ${st.halves} half-round${st.halves === 1 ? '' : 's'} done`);
  const sum = st.summary;
  const box = cardEl.querySelector('#surya-summary');
  if (!sum) { box.innerHTML = ''; return; }
  const items = sum.weak.map((w) => `<li><b>${w.i + 1}. ${SURYA_POSES[SURYA_STEPS[w.i].pose].names.iast}</b> — ${w.cue}</li>`)
    .concat(sum.notes.map((n) => `<li>${n}</li>`));
  box.innerHTML = `<div class="surya-summary-title">Last half-round · ${Math.round(sum.ms / 1000)} s</div>` +
    (items.length ? `<ul>${items.join('')}</ul>` : '<p>Every position was clear. Well done.</p>');
}

// ------------------------------------------------------------ overlay
// Gold bones on the live picture; green when the pose is held; the joint that
// needs the correction is ringed in sindoor red.
function drawBody(img, res) {
  const W = canvas.width, H = canvas.height;
  const lw = Math.max(2.5, W / 300);
  const seen = (p) => p && (p.visibility ?? 1) > 0.3;
  const fix = new Set(res && !res.inPose && res.worst ? res.worst.joints : []);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 6;
  ctx.strokeStyle = res?.inPose ? COLOR.good : COLOR.bone;
  ctx.lineWidth = lw;
  for (const [a, b] of BODY_CONNECTIONS) {
    if (!seen(img[a]) || !seen(img[b])) continue;
    ctx.beginPath();
    ctx.moveTo(img[a].x * W, img[a].y * H);
    ctx.lineTo(img[b].x * W, img[b].y * H);
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
  for (const j of BODY_JOINTS) {
    const p = img[j];
    if (!seen(p)) continue;
    ctx.fillStyle = COLOR.joint;
    ctx.beginPath(); ctx.arc(p.x * W, p.y * H, lw * 1.25, 0, Math.PI * 2); ctx.fill();
    if (fix.has(j)) {
      ctx.strokeStyle = COLOR.fix;
      ctx.lineWidth = lw * 0.9;
      ctx.beginPath(); ctx.arc(p.x * W, p.y * H, lw * 4.2, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.restore();
}

function drawDebug(f, ranked, res) {
  const lines = ['— features —'];
  const keys = Object.keys(f);
  for (let i = 0; i < keys.length; i += 2) {
    const fmt = (k) => (k ? `${k.padEnd(11)}${(/Lift|Reach/.test(k) ? f[k].toFixed(2) : f[k].toFixed(0)).padStart(6)}` : '');
    lines.push(`${fmt(keys[i])}   ${fmt(keys[i + 1])}`);
  }
  if (S.probs) {
    lines.push(`— classifier (moving ${Number.isFinite(S.speed) ? S.speed.toFixed(2) : '–'}) —`);
    if (S.top) lines.push(`auto: ${S.top.id ?? className(S.top.i)} ${S.top.p.toFixed(2)} pooled → ${S.locked ?? 'not named'}`);
    const order = [...S.probs.keys()].sort((x, y) => S.probs[y] - S.probs[x]).slice(0, 5);
    for (const i of order) lines.push(`${MODEL.classes[i].padEnd(24)} ${S.probs[i].toFixed(2)}${CLASS_ASANA[i] ? '' : '  (not in library)'}`);
  }
  if (ranked.length) lines.push('— rule matches —');
  for (const r of ranked.slice(0, 5)) {
    lines.push(`${r.id.padEnd(20)} ${r.score.toFixed(2)}${r.inPose ? '  ✓' : ''}`);
  }
  if (res) {
    lines.push(`— ${res.id} checks —`);
    for (const c of res.checks) {
      const range = `${c.check.min ?? ''}–${c.check.max ?? ''}`;
      const v = Number.isFinite(c.value) ? c.value.toFixed(/Lift|Reach/.test(c.key) ? 2 : 0) : '—';
      lines.push(`${c.key.padEnd(12)} ${v.padStart(6)}  [${range}]  ${c.s.toFixed(2)}`);
    }
  }
  debugEl.textContent = lines.join('\n');
}

// ------------------------------------------------------------ demo body
// Each pose for 9 s: it starts loose (limbs most of the way to hanging),
// settles into the pose, then holds with a slight sway — so the corrections
// and the hold timer can be seen working without a camera.
const DEMO_PERIOD = 9000;
function demoFrame(ts) {
  if (DEMO === 'surya' || S.target === 'surya') return suryaDemoFrame(ts);
  // ?demo=<id> always shows that body (pair it with another pose in the
  // picker to see corrections); ?demo=tour follows the picker, or cycles.
  const cycle = ASANAS.map((a) => a.id)[Math.floor(ts / DEMO_PERIOD) % ASANAS.length];
  const a = ASANA_BY_ID[ASANA_BY_ID[DEMO] ? DEMO : S.target || cycle];
  const phase = (ts % DEMO_PERIOD) / DEMO_PERIOD;
  const limp = { lArm: [180, 180], rArm: [180, 180], lLeg: [180, 180], rLeg: [180, 180] };
  const loose = phase < 0.4 ? 0.8 * Math.min(1, 1.3 * (1 - phase / 0.4)) : 0;
  const fig = blendFigures(a.figure, { ...a.figure, ...limp }, loose);
  fig.torso += Math.sin(ts / 650) * 1.5;
  return toLandmarks(fig, { aspect: canvas.width / canvas.height, yaw: a.figure.view === 'side' ? 12 : 6 });
}

// Sūrya Namaskāra in the demo: each position flows into the next over a
// second and is held for two; the leg that steps back alternates each half.
const SURYA_BEAT = 3000;
function suryaDemoFrame(ts) {
  const beat = Math.floor(ts / SURYA_BEAT);
  const t = Math.min(1, (ts % SURYA_BEAT) / 1000);
  // Beat k → position in the flow: 0–11 for the first half, then 11 more
  // positions (2–12) for each further half.
  const fig = (k) => {
    if (k < 12) return suryaFigure(k, 0);
    const half = Math.floor((k - 12) / 11) + 1;
    return suryaFigure(1 + ((k - 12) % 11), half % 2);
  };
  const a = fig(Math.max(0, beat - 1)), b = fig(beat);
  const f = blendFigures(a, b, t);
  return toLandmarks(f, { aspect: canvas.width / canvas.height, yaw: 12 });
}
