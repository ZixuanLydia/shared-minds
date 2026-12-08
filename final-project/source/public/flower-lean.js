export const LEAN_LIMIT = Math.PI / 3;
const finite = value => Number.isFinite(value) ? value : 0;
const wrap = value => Math.atan2(Math.sin(value), Math.cos(value));

// Older flowers stored left/right lean as a signed angle. An azimuth adds a
// second direction without changing how those older flowers face the ground.
export function normalizeLean(tilt = 0, tiltAzimuth = 0) {
  const angle = finite(tilt);
  return {
    tilt: Math.min(LEAN_LIMIT, Math.abs(angle)),
    tiltAzimuth: wrap(finite(tiltAzimuth) + (angle < 0 ? Math.PI : 0)),
  };
}

export function leanVector(shape = {}) {
  const pose = normalizeLean(shape.tilt, shape.tiltAzimuth);
  return { x: pose.tilt * Math.cos(pose.tiltAzimuth), y: pose.tilt * Math.sin(pose.tiltAzimuth) };
}

export function leanFromVector(x = 0, y = 0, fallbackAzimuth = 0) {
  x = finite(x); y = finite(y);
  const magnitude = Math.hypot(x, y);
  return {
    tilt: Math.min(LEAN_LIMIT, magnitude),
    tiltAzimuth: magnitude > 1e-10 ? Math.atan2(y, x) : wrap(finite(fallbackAzimuth)),
  };
}

export function shiftLean(shape, dx, dy, sensitivity = .004) {
  const vector = leanVector(shape);
  const amount = Number.isFinite(sensitivity) ? sensitivity : .004;
  return leanFromVector(vector.x + finite(dx) * amount, vector.y + finite(dy) * amount,
    normalizeLean(shape?.tilt, shape?.tiltAzimuth).tiltAzimuth);
}
