// Shared overview input. The camera stops just short of the pole so its
// up direction stays stable while moving continuously into an overhead view.
export const VIEW_LIMITS = Object.freeze({ minPhi: .10, maxPhi: 1.32, minRadius: 8.5, maxRadius: 19.5 });
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const finite = value => Number.isFinite(value) ? value : 0;

export function dragGardenView(view, dx, dy) {
  return { ...view, theta: view.theta - finite(dx) * .005,
    phi: clamp(view.phi + finite(dy) * .004, VIEW_LIMITS.minPhi, VIEW_LIMITS.maxPhi) };
}

export function zoomGardenView(view, scale) {
  if (!Number.isFinite(scale) || scale <= 0) return { ...view };
  return { ...view, radius: clamp(view.radius / scale, VIEW_LIMITS.minRadius, VIEW_LIMITS.maxRadius) };
}

export function wheelGardenView(event, view, pageHeight = 800) {
  const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? pageHeight : 1;
  const x = finite(event.deltaX) * units, y = finite(event.deltaY) * units;
  if (event.ctrlKey) return zoomGardenView(view, Math.exp(-clamp(y, -300, 300) * .0018));
  // Two-finger scrolling has its own horizontal convention; pointer dragging
  // keeps the existing direct-manipulation direction.
  return dragGardenView(view, -x, y);
}

// A captured camera basis makes hand displacement linear on the ground,
// independent of ray/ground perspective or the flower's stem height.
export function bodyGroundDelta(dx, dy, { theta, radius, fov = 40, height = 800, gain = 1.35 }) {
  const units = 2 * radius * Math.tan(fov * Math.PI / 360) / Math.max(1, height) * gain;
  const x = finite(dx) * units, z = finite(dy) * units;
  return [Math.cos(theta) * x + Math.sin(theta) * z, 0,
    -Math.sin(theta) * x + Math.cos(theta) * z];
}
