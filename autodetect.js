// autodetect.js
// Naming the pose being held from frame-by-frame guesses. A pose is named
// once it has led the guesses for most of the last moment, and stays named
// until it has mostly gone. Measured in milliseconds, not frames, so it takes
// as long on a slow computer as on a fast one.

export function createVoter({ windowMs = 500, lockMs = 300, keepMs = 150, maxStepMs = 100 } = {}) {
  let votes = [], locked = null;
  return {
    get locked() { return locked; },
    reset() { votes = []; locked = null; },
    // id: this frame's guess (null for none); dtMs: time since the last frame.
    update(id, ts, dtMs) {
      votes.push({ id, ts, w: Math.min(Math.max(dtMs || 0, 0), maxStepMs) });
      while (votes.length && ts - votes[0].ts > windowMs) votes.shift();
      const time = new Map();
      for (const v of votes) if (v.id) time.set(v.id, (time.get(v.id) || 0) + v.w);
      let best = null, bestT = 0;
      for (const [k, t] of time) if (t > bestT) { best = k; bestT = t; }
      const keep = locked && (time.get(locked) || 0) >= keepMs;
      locked = bestT >= lockMs ? best : keep ? locked : null;
      return locked;
    },
  };
}
