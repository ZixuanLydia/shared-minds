// Geometry-independent framing for the isolated memory view. World bounds are
// measured by the scene; all placement here is expressed in viewport pixels.
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const EPS = 1e-6;

function viewportObstacles(values, width, height) {
  if (!Array.isArray(values)) return [];
  return values.flatMap(value => {
    if (!value || typeof value !== 'object') return [];
    const left = finite(value.left, value.x), top = finite(value.top, value.y);
    const right = finite(value.right, left + value.width), bottom = finite(value.bottom, top + value.height);
    if (![left, top, right, bottom].every(Number.isFinite)) return [];
    const rect = { left: Math.max(0, left), top: Math.max(0, top),
      right: Math.min(width, right), bottom: Math.min(height, bottom) };
    return rect.right > rect.left && rect.bottom > rect.top ? [rect] : [];
  });
}

function circleClearsRect(point, radius, rect) {
  return Math.hypot(point.x - clamp(point.x, rect.left, rect.right),
    point.y - clamp(point.y, rect.top, rect.bottom)) >= radius - EPS;
}

function rectsClear(first, second, gap = 0) {
  return first.right + gap <= second.left + EPS || second.right + gap <= first.left + EPS ||
    first.bottom + gap <= second.top + EPS || second.bottom + gap <= first.top + EPS;
}

// The forbidden centres around each UI rectangle form a rounded rectangle.
// Its straight edges, corner arcs and intersections contain the nearest safe
// position. Keeping the two-dimensional outline avoids sacrificing an entire
// scene column just because a small tool floats in its bottom corner.
function nearestClearCircle(area, desired, radius, obstacles, gap) {
  const bounds = { left: area.left + radius, right: area.right - radius,
    top: area.top + radius, bottom: area.bottom - radius };
  if (bounds.right < bounds.left || bounds.bottom < bounds.top) return null;
  const origin = { x: clamp(desired.x, bounds.left, bounds.right), y: clamp(desired.y, bounds.top, bounds.bottom) };
  const clearance = radius + gap + .01;
  const valid = point => point.x >= bounds.left - EPS && point.x <= bounds.right + EPS &&
    point.y >= bounds.top - EPS && point.y <= bounds.bottom + EPS &&
    obstacles.every(rect => circleClearsRect(point, clearance, rect));
  if (valid(origin)) return origin;
  const xs = [origin.x, bounds.left, bounds.right], ys = [origin.y, bounds.top, bounds.bottom];
  const corners = [];
  for (const rect of obstacles) {
    xs.push(rect.left - clearance, rect.right + clearance);
    ys.push(rect.top - clearance, rect.bottom + clearance);
    for (const x of [rect.left, rect.right]) for (const y of [rect.top, rect.bottom]) corners.push({ x, y });
  }
  const candidates = [];
  for (const x of xs) for (const y of ys) candidates.push({ x, y });
  for (const corner of corners) {
    const dx = origin.x - corner.x, dy = origin.y - corner.y, length = Math.hypot(dx, dy);
    if (length > EPS) candidates.push({ x: corner.x + dx / length * clearance, y: corner.y + dy / length * clearance });
    for (const x of xs) {
      const square = clearance ** 2 - (x - corner.x) ** 2;
      if (square >= 0) for (const sign of [-1, 1]) candidates.push({ x, y: corner.y + sign * Math.sqrt(square) });
    }
    for (const y of ys) {
      const square = clearance ** 2 - (y - corner.y) ** 2;
      if (square >= 0) for (const sign of [-1, 1]) candidates.push({ x: corner.x + sign * Math.sqrt(square), y });
    }
  }
  // More than one floating control can meet at their rounded boundaries.
  for (let i = 0; i < corners.length; i++) for (let j = i + 1; j < corners.length; j++) {
    const first = corners[i], second = corners[j], dx = second.x - first.x, dy = second.y - first.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= EPS || distance > clearance * 2) continue;
    const middle = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
    const offset = Math.sqrt(Math.max(0, clearance ** 2 - distance ** 2 / 4));
    for (const sign of [-1, 1]) candidates.push({ x: middle.x - sign * dy / distance * offset,
      y: middle.y + sign * dx / distance * offset });
  }
  let best = null, shortest = Infinity;
  for (const point of candidates) {
    if (!valid(point)) continue;
    const distance = (point.x - desired.x) ** 2 + (point.y - desired.y) ** 2;
    if (distance < shortest - EPS) { best = point; shortest = distance; }
  }
  return best;
}

export function fitFocusView({ width, height, cardLeft, cardTop, mainRadius, crownBounds, crownScale = 1, fov = 40,
  gutter, top, bottom = 72, gap = 24, obstacles = [], obstacleGap = 16 }) {
  width = Math.max(1, finite(width, 1280));
  height = Math.max(1, finite(height, 800));
  const inset = Math.max(12, finite(gutter, Math.max(24, width * .042)));
  const upper = clamp(finite(top, Math.max(126, Math.min(160, height * .22))), 0, height - 1);
  let area = { left: inset, right: Math.min(width - inset, finite(cardLeft, width) - gap),
    top: upper, bottom: Math.max(upper + 1, height - Math.max(0, bottom)) };
  let placement = 'beside-card';
  // A stacked card can provide a scene region above itself on narrow screens.
  if (area.right - area.left < 120 && Number.isFinite(cardTop) && cardTop - gap - upper >= 100) {
    area = { left: inset, right: width - inset, top: upper, bottom: cardTop - gap };
    placement = 'above-card';
  }
  let available = area.right - area.left >= 40 && area.bottom - area.top >= 40;
  // Keep outputs finite even before a hidden/responsive card has a usable rect.
  // The caller can defer focus presentation while available is false.
  if (!available) area = { left: inset, right: Math.max(inset + 1, width - inset),
    top: upper, bottom: Math.max(upper + 1, height - Math.max(0, bottom)) };
  const areaWidth = area.right - area.left, areaHeight = area.bottom - area.top;
  let center = { x: (area.left + area.right) / 2, y: (area.top + area.bottom) / 2 };
  // Side breathing room is reserved from the first reading view so revealing
  // related flowers never has to pull back or reposition the selected flower.
  let radiusPx = Math.max(.5, Math.min(areaWidth * (areaWidth < 720 ? .27 : .29), areaHeight * .43));
  const originalCenter = center, originalRadius = radiusPx;
  const obstacleRects = viewportObstacles(obstacles, width, height);
  obstacleGap = Math.max(0, finite(obstacleGap, 16));
  if (available && obstacleRects.length) {
    let safe = nearestClearCircle(area, center, radiusPx, obstacleRects, obstacleGap);
    if (!safe) {
      // Preserve the hero's size first; only genuinely constrained layouts
      // reduce it, choosing the largest circle that still fits unobscured.
      let low = .5, high = radiusPx;
      safe = nearestClearCircle(area, center, low, obstacleRects, obstacleGap);
      if (safe) {
        for (let attempt = 0; attempt < 22; attempt++) {
          const candidate = (low + high) / 2;
          const position = nearestClearCircle(area, center, candidate, obstacleRects, obstacleGap);
          if (position) { low = candidate; safe = position; } else high = candidate;
        }
        radiusPx = low;
      } else available = false;
    }
    if (safe) center = safe;
  }
  const radius = Math.max(.001, finite(mainRadius, 1));
  const focalPx = height / (2 * Math.tan(clamp(finite(fov, 40), 1, 150) * Math.PI / 360));
  // Fit the tangent silhouette of the complete bounding sphere, not only a
  // flat disc at its centre. The margin includes the soft glass highlight.
  let distance = radius * Math.sqrt(1 + (focalPx / radiusPx) ** 2) * 1.06;
  if (crownBounds?.fitPoints?.length) {
    // Use the visible petal envelope rather than charging empty bud height
    // against the camera's screen-space radius. Each real point must fit the
    // projected circle; the small margin preserves glass-edge highlights.
    const points = crownBounds.fitPoints, scale = Math.max(.001, Math.abs(crownScale));
    distance = .01;
    for (let index = 0; index < points.length; index += 3) {
      distance = Math.max(distance, (points[index + 2] + Math.hypot(points[index], points[index + 1]) * focalPx / radiusPx) * scale);
    }
    distance *= 1.035;
  }
  return { distance, center, radiusPx, viewOffsetX: width / 2 - center.x,
    viewOffsetY: height / 2 - center.y, area, available, placement, focalPx,
    obstacles: obstacleRects, obstacleGap,
    occlusionAdjusted: Math.hypot(center.x - originalCenter.x, center.y - originalCenter.y) > EPS,
    radiusReduced: radiusPx < originalRadius - EPS };
}

function obstaclePreviewLayout({ frame, count, maxRadiusPx, labelHeight }) {
  const { area, center, radiusPx: mainRadius, obstacles } = frame;
  const width = area.right - area.left, height = area.bottom - area.top;
  const gap = Math.max(10, Math.min(22, width * .025)), labelGap = 8;
  const obstacleGap = Math.max(0, finite(frame.obstacleGap, 16));
  const initialRadius = Math.max(8, Math.min(maxRadiusPx, mainRadius * .28, height * .16));
  for (let attempt = 0; attempt < 20; attempt++) {
    const radiusPx = Math.max(4, initialRadius * .9 ** attempt);
    const labelMaxWidth = Math.max(36, Math.min(160, width * .28));
    const halfWidth = Math.max(radiusPx, labelMaxWidth / 2);
    const left = area.left + halfWidth, right = area.right - halfWidth;
    const upper = area.top + radiusPx + 8, lower = area.bottom - radiusPx - labelGap - labelHeight;
    if (right < left || lower < upper) continue;
    const xs = [left, right, clamp(center.x, left, right)], ys = [lower, upper, clamp(center.y, upper, lower)];
    for (const rect of obstacles) {
      xs.push(rect.left - halfWidth - obstacleGap, rect.right + halfWidth + obstacleGap);
      ys.push(rect.top - radiusPx - labelGap - labelHeight - obstacleGap, rect.bottom + radiusPx + obstacleGap);
    }
    // Tangent and evenly spaced anchors fill narrow gaps beside/above a tool;
    // trying all combinations avoids an early corner choice hiding a third flower.
    xs.push(center.x - mainRadius - radiusPx - gap, center.x + mainRadius + radiusPx + gap);
    ys.push(center.y - mainRadius - radiusPx - labelGap - labelHeight - gap,
      center.y + mainRadius + radiusPx + gap);
    for (let step = 1; step < 6; step++) { xs.push(left + (right - left) * step / 6); ys.push(upper + (lower - upper) * step / 6); }
    const anchors = [{ x: left, y: lower }, { x: right, y: lower }, { x: left, y: upper },
      { x: right, y: upper }, { x: left, y: center.y }, { x: right, y: center.y }];
    for (const x of xs) for (const y of ys) anchors.push({ x, y });
    const candidates = [], seen = new Set();
    for (const point of anchors) {
      const key = point.x.toFixed(4) + ':' + point.y.toFixed(4);
      if (seen.has(key)) continue;
      seen.add(key);
      const label = { left: point.x - labelMaxWidth / 2, right: point.x + labelMaxWidth / 2,
        top: point.y + radiusPx + labelGap, bottom: point.y + radiusPx + labelGap + labelHeight };
      const bounds = { left: Math.min(point.x - radiusPx, label.left), right: Math.max(point.x + radiusPx, label.right),
        top: point.y - radiusPx, bottom: label.bottom };
      if (bounds.left < area.left - EPS || bounds.right > area.right + EPS ||
          bounds.top < area.top - EPS || bounds.bottom > area.bottom + EPS) continue;
      if (Math.hypot(point.x - center.x, point.y - center.y) < mainRadius + radiusPx + gap - EPS ||
          !circleClearsRect(center, mainRadius + gap, label)) continue;
      if (obstacles.some(rect => !circleClearsRect(point, radiusPx + obstacleGap, rect) || !rectsClear(label, rect, obstacleGap))) continue;
      candidates.push({ ...point, radiusPx, labelMaxWidth, labelOffset: radiusPx + labelGap, labelBounds: label, bounds });
    }
    const clear = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) >= radiusPx * 2 + gap - EPS &&
      rectsClear(a.labelBounds, b.labelBounds, 8) && circleClearsRect(a, radiusPx + 8, b.labelBounds) &&
      circleClearsRect(b, radiusPx + 8, a.labelBounds);
    const choose = (slots, start) => {
      if (slots.length === count) return slots;
      for (let i = start; i <= candidates.length - (count - slots.length); i++) {
        if (!slots.every(slot => clear(slot, candidates[i]))) continue;
        const found = choose([...slots, candidates[i]], i + 1);
        if (found) return found;
      }
      return null;
    };
    const slots = choose([], 0);
    if (slots) return slots;
  }
  return [];
}

export function connectionPreviewLayout({ frame, count, maxRadiusPx = 64, labelHeight = 34 }) {
  count = clamp(Math.trunc(finite(count, 0)), 0, 3);
  if (!count || !frame?.available) return [];
  if (frame.obstacles?.length) return obstaclePreviewLayout({ frame, count, maxRadiusPx, labelHeight });
  const { area, center, radiusPx: mainRadius } = frame;
  const width = area.right - area.left, height = area.bottom - area.top;
  const gap = Math.max(10, Math.min(22, width * .025));
  const labelMaxWidth = Math.max(36, Math.min(160, width * .28));
  let radiusPx = Math.max(10, Math.min(maxRadiusPx, mainRadius * .28, height * .16));
  for (let attempt = 0; attempt < 18; attempt++, radiusPx *= .9) {
    const xInset = Math.max(radiusPx + 8, labelMaxWidth / 2);
    const left = area.left + xInset, right = area.right - xInset;
    const upper = area.top + radiusPx + 8, lower = area.bottom - radiusPx - labelHeight;
    const candidates = [
      { x: left, y: lower }, { x: right, y: lower },
      { x: left, y: upper }, { x: right, y: upper },
      { x: left, y: center.y }, { x: right, y: center.y }
    ];
    const slots = [];
    for (const candidate of candidates) {
      if (candidate.x - radiusPx < area.left || candidate.x + radiusPx > area.right ||
          candidate.y - radiusPx < area.top || candidate.y + radiusPx + labelHeight > area.bottom) continue;
      if (Math.hypot(candidate.x - center.x, candidate.y - center.y) < mainRadius + radiusPx + gap) continue;
      if (slots.some(slot => Math.hypot(candidate.x - slot.x, candidate.y - slot.y) < radiusPx * 2 + gap)) continue;
      slots.push({ ...candidate, radiusPx, labelMaxWidth, labelOffset: radiusPx + 8 });
      if (slots.length === count) return slots;
    }
  }
  return [];
}

// Convert an optical target at the selected flower's camera depth to a world
// radius. The caller divides by the candidate's unscaled world bounding radius.
export function previewWorldRadius(radiusPx, depth, focalPx) {
  const pixels = Math.max(0, finite(radiusPx, 0)), distance = Math.max(.001, finite(depth, 1));
  return pixels * distance / Math.hypot(Math.max(.001, finite(focalPx, 1)), pixels);
}
