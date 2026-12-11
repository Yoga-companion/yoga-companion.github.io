// smoothing.js
// One Euro filter (Casiez, Roussel & Vogel, CHI 2012) for landmark arrays:
// strong smoothing while the body is still (no jitter while you hold a pose),
// little lag while it moves (the overlay keeps up with you).

const alpha = (cutoff, dt) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

// minCutoff: Hz of smoothing at rest; beta: how fast that opens up with speed
// (in units of the coordinates per second).
export function createLandmarkFilter({ minCutoff = 1.2, beta = 3, dCutoff = 1 } = {}) {
  let prev = null, dprev = null, tPrev = 0;
  return {
    reset() { prev = dprev = null; },
    filter(points, tMs) {
      if (!points) { prev = dprev = null; return null; }
      const dt = prev ? Math.max(1e-3, (tMs - tPrev) / 1000) : 0;
      tPrev = tMs;
      if (!prev || dt > 0.5) {
        prev = points.map((p) => ({ x: p.x, y: p.y, z: p.z ?? 0, visibility: p.visibility }));
        dprev = points.map(() => ({ x: 0, y: 0, z: 0 }));
        return prev;
      }
      const aD = alpha(dCutoff, dt);
      const out = new Array(points.length);
      for (let i = 0; i < points.length; i++) {
        const p = points[i], q = prev[i], dq = dprev[i];
        const d = { x: (p.x - q.x) / dt, y: (p.y - q.y) / dt, z: ((p.z ?? 0) - q.z) / dt };
        const dh = { x: dq.x + aD * (d.x - dq.x), y: dq.y + aD * (d.y - dq.y), z: dq.z + aD * (d.z - dq.z) };
        const speed = Math.hypot(dh.x, dh.y, dh.z);
        const a = alpha(minCutoff + beta * speed, dt);
        out[i] = {
          x: q.x + a * (p.x - q.x),
          y: q.y + a * (p.y - q.y),
          z: q.z + a * ((p.z ?? 0) - q.z),
          visibility: p.visibility,
        };
        dprev[i] = dh;
      }
      prev = out;
      return out;
    },
  };
}
