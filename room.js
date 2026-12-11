// room.js
// Living-room realities: someone else walking past, a poster or TV with a
// person on it, a dim room, a bright window behind you, a camera too far away.

const BODY = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

// Bounding box of the clearly-seen body points, in normalised image units.
export function bodyBox(img, minVis = 0.5) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, n = 0;
  for (const i of BODY) {
    const p = img?.[i];
    if (!p || (p.visibility ?? 1) < minVis) continue;
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    n++;
  }
  if (n < 4) return null;
  return { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0, area: (x1 - x0) * (y1 - y0), n };
}

// With several people in view, follow the one being coached: the one tracked
// so far, unless someone else is clearly bigger (nearer the camera); at the
// start, the biggest.
export function choosePerson(images, prevCenter) {
  if (!images?.length) return -1;
  const boxes = images.map((img) => bodyBox(img));
  let best = -1;
  for (let i = 0; i < boxes.length; i++) {
    if (!boxes[i]) continue;
    if (best < 0 || boxes[i].area > boxes[best].area) best = i;
  }
  if (best < 0 || !prevCenter || boxes.length < 2) return best < 0 ? 0 : best;
  let near = -1, nearD = Infinity;
  boxes.forEach((b, i) => {
    if (!b) return;
    const d = Math.hypot(b.cx - prevCenter.x, b.cy - prevCenter.y);
    if (d < nearD) { nearD = d; near = i; }
  });
  if (near >= 0 && near !== best && boxes[best].area < 2 * boxes[near].area) return near;
  return best;
}

// How fast the body moves, in torso lengths per second, between two moments.
// World landmarks, so it doesn't depend on distance from the camera.
const MOTION_JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
export function bodySpeed(prev, cur, dtMs) {
  if (!prev || !cur || !(dtMs > 0)) return 0;
  const torso = Math.hypot(
    (cur[11].x + cur[12].x - cur[23].x - cur[24].x) / 2,
    (cur[11].y + cur[12].y - cur[23].y - cur[24].y) / 2,
    (cur[11].z + cur[12].z - cur[23].z - cur[24].z) / 2) || 0.5;
  let s = 0;
  for (const i of MOTION_JOINTS) s += Math.hypot(cur[i].x - prev[i].x, cur[i].y - prev[i].y, cur[i].z - prev[i].z);
  return (s / MOTION_JOINTS.length / torso) / (dtMs / 1000);
}

// Is the body still? Compared with where it was a moment (spanMs) ago, not
// with the previous frame: tracking jitter doesn't add up over the span the
// way real movement does, so a still body reads as still even when the
// tracker wobbles (folded or partly hidden bodies wobble most), and the
// answer is the same at any frame rate. Until the body has been seen for half
// the span it doesn't count as still.
export function createStillness(spanMs = 300) {
  let trail = [];
  return {
    reset() { trail = []; },
    update(world, ts) {
      trail.push({ world, ts });
      while (trail.length > 2 && ts - trail[1].ts >= spanMs) trail.shift();
      const ref = trail[0];
      return ts - ref.ts < spanMs / 2 ? Infinity : bodySpeed(ref.world, world, ts - ref.ts);
    },
  };
}

// Light: the average brightness of the picture, and of the person against
// what is around them. A small copy of the frame is enough.
let probe = null, pctx = null;
export function checkLight(video, box) {
  if (!video?.videoWidth) return null;
  if (!probe) {
    probe = document.createElement('canvas');
    probe.width = 64; probe.height = 36;
    pctx = probe.getContext('2d', { willReadFrequently: true });
  }
  pctx.drawImage(video, 0, 0, probe.width, probe.height);
  const { data } = pctx.getImageData(0, 0, probe.width, probe.height);
  let all = 0, inS = 0, inN = 0, outS = 0, outN = 0;
  for (let y = 0; y < probe.height; y++) {
    for (let x = 0; x < probe.width; x++) {
      const k = (y * probe.width + x) * 4;
      const l = 0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2];
      all += l;
      if (box && x / probe.width >= box.x0 && x / probe.width <= box.x1 && y / probe.height >= box.y0 && y / probe.height <= box.y1) { inS += l; inN++; }
      else { outS += l; outN++; }
    }
  }
  const mean = all / (probe.width * probe.height);
  const person = inN ? inS / inN : null, around = outN ? outS / outN : null;
  let advice = '';
  if (mean < 45) advice = 'The room is quite dark — more light will help the camera follow you.';
  else if (person != null && around > 150 && person < 0.55 * around) {
    advice = 'There is bright light behind you — face the window, or light the room from the front.';
  }
  return { mean, person, around, advice };
}
