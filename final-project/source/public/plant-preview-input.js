import { shiftLean } from './flower-lean.js?v=bcbd878f2df5';

const clamp = value => Math.max(0, Math.min(1, value));
export const wrapAngle = value => Math.atan2(Math.sin(value), Math.cos(value));

// Chrome exposes trackpad pinching as a control-wheel event. Ordinary
// two-axis trackpad scrolling leans the rooted flower without changing yaw.
export function wheelShape(event, shape, pageHeight = 800) {
  const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? pageHeight : 1;
  const x = event.deltaX * units, y = event.deltaY * units;
  if (event.ctrlKey) return { openness: clamp(shape.openness - Math.max(-100, Math.min(100, y)) * .006) };
  const length = Math.hypot(x, y);
  if (length <= .1) return null;
  const bounded = Math.min(1, 200 / length);
  // Reverse direct input at this boundary; stored pose coordinates stay stable.
  return shiftLean(shape, -x * bounded, -y * bounded);
}

// Pointer deltas are measured from the captured drag start, rather than from
// each pointer event, so the result does not depend on the event rate.
export const dragShape = (shape, dx, dy) => shiftLean(shape, -dx, -dy);

export function createPlantPreviewInput({ target, getShape, onChange, onInteraction = () => {}, pageHeight = () => 800 }) {
  let nativeGesture = false, lastScale = 1;
  const options = { passive: false };
  const wheel = event => {
    const shape = getShape();
    if (!shape) { nativeGesture = false; lastScale = 1; return; }
    event.preventDefault();
    if (nativeGesture) return;
    const patch = wheelShape(event, shape, pageHeight());
    if (patch) { onChange(patch); onInteraction(); }
  };
  const start = event => {
    if (!getShape()) return;
    event.preventDefault(); nativeGesture = true; lastScale = 1;
  };
  const change = event => {
    const shape = getShape();
    if (!shape || !nativeGesture || !Number.isFinite(event.scale) || event.scale <= 0) return;
    event.preventDefault();
    onChange({ openness: clamp(shape.openness + Math.log(event.scale / lastScale) * .65) });
    lastScale = event.scale; onInteraction();
  };
  const end = event => {
    if (nativeGesture) event.preventDefault();
    nativeGesture = false; lastScale = 1;
  };
  const handlers = { wheel, gesturestart: start, gesturechange: change, gestureend: end };
  Object.entries(handlers).forEach(([name, handler]) => target.addEventListener(name, handler, options));
  return {
    reset() { nativeGesture = false; lastScale = 1; },
    dispose() { Object.entries(handlers).forEach(([name, handler]) => target.removeEventListener(name, handler, options)); }
  };
}
