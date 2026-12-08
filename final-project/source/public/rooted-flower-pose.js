import * as THREE from 'three';
import { LEAN_LIMIT, normalizeLean, leanVector, leanFromVector } from './flower-lean.js?v=bcbd878f2df5';

const finite = value => Number.isFinite(value) ? value : 0;
const wrap = value => Math.atan2(Math.sin(value), Math.cos(value));

// The preview camera always settles at the same horizontal direction. Keep
// that reference in world space so a saved tilt restores without extra data.
export function createRootedFlowerPose(group, blossom, { tilt = 0, yaw = 0, tiltAzimuth } = {}) {
  const movingPlant = blossom.parent;
  if (!movingPlant || movingPlant === group) throw new Error('A rooted flower needs its moving plant branch.');
  const pivot = new THREE.Group();
  pivot.name = 'Root-fixed flower lean';
  pivot.userData.kind = 'rooted-flower-lean';
  group.add(pivot);
  pivot.add(movingPlant);
  const right = new THREE.Vector3(5, 0, -4.6).normalize();
  const toward = new THREE.Vector3(4.6, 0, 5).normalize();
  const direction = new THREE.Vector3();
  const localDirection = new THREE.Vector3();
  const worldAxis = new THREE.Vector3();
  const localAxis = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const inversePlant = new THREE.Matrix4();
  const meshToPlant = new THREE.Matrix4();
  const corner = new THREE.Vector3();
  const points = [];
  let cacheRevision = null, cacheHeight = null, cacheRefreshes = 0;
  let currentX = 0, currentY = 0, currentTilt = 0, currentAzimuth = 0, currentYaw = 0;
  let targetTilt = 0;

  function refreshClearance() {
    // Cache only a few conservative corners per visible petal/leaf mesh.
    // The embedded stem foot is deliberately excluded. No geometry is changed.
    movingPlant.updateWorldMatrix(true, true);
    inversePlant.copy(movingPlant.matrixWorld).invert();
    points.length = 0;
    movingPlant.traverse(object => {
      if (!object.isMesh || (object.userData.kind !== 'glass-petal' && object.name !== 'Sculpted glass leaf')) return;
      const geometry = object.geometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const box = geometry.boundingBox;
      if (!box || box.isEmpty()) return;
      meshToPlant.multiplyMatrices(inversePlant, object.matrixWorld);
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y,
          i & 4 ? box.max.z : box.min.z).applyMatrix4(meshToPlant);
        if (corner.y > .05) points.push({ x: corner.x, y: corner.y, z: corner.z,
          // Leave room for the small existing natural stem sway.
          margin: .025 + .022 * corner.length() });
      }
    });
    cacheRevision = blossom.userData.geometryRevision ?? 0;
    cacheHeight = blossom.position.y;
    cacheRefreshes++;
  }

  function ensureClearance() {
    if (cacheRevision !== (blossom.userData.geometryRevision ?? 0) || cacheHeight !== blossom.position.y) refreshClearance();
  }

  function constrain(nextTilt, nextAzimuth, nextYaw = currentYaw) {
    const pose = normalizeLean(nextTilt, nextAzimuth);
    ensureClearance();
    direction.copy(right).multiplyScalar(Math.cos(pose.tiltAzimuth)).addScaledVector(toward, Math.sin(pose.tiltAzimuth));
    localDirection.copy(direction).applyAxisAngle(up, -finite(nextYaw));
    let limit = LEAN_LIMIT;
    for (const point of points) {
      const projection = point.x * localDirection.x + point.z * localDirection.z;
      if (projection <= 0) continue;
      const radius = Math.hypot(point.y, projection);
      const margin = Math.min(point.margin, point.y * .8);
      const safe = Math.atan2(point.y, projection) - Math.asin(Math.min(1, margin / radius));
      limit = Math.min(limit, Math.max(0, safe));
    }
    return { tilt: Math.min(pose.tilt, limit), tiltAzimuth: pose.tiltAzimuth };
  }

  function update(nextTilt, nextYaw, delta = Infinity, nextAzimuth) {
    const targetYaw = wrap(finite(nextYaw));
    const target = constrain(nextTilt, nextAzimuth, targetYaw);
    targetTilt = target.tilt;
    const vector = leanVector(target);
    const amount = delta === Infinity ? 1 : 1 - Math.exp(-14 * Math.max(0, finite(delta)));
    currentX += (vector.x - currentX) * amount;
    currentY += (vector.y - currentY) * amount;
    currentYaw += wrap(targetYaw - currentYaw) * amount;
    const interpolated = leanFromVector(currentX, currentY, target.tiltAzimuth);
    const safe = constrain(interpolated.tilt, interpolated.tiltAzimuth, currentYaw);
    if (safe.tilt < interpolated.tilt && interpolated.tilt > 1e-10) {
      currentX *= safe.tilt / interpolated.tilt; currentY *= safe.tilt / interpolated.tilt;
    }
    currentTilt = safe.tilt; currentAzimuth = safe.tiltAzimuth;
    group.rotation.set(0, currentYaw, 0);
    // Cancel the root yaw for the lean axis. Rotation then changes which
    // flower face is visible without changing the side toward which it leans.
    direction.copy(right).multiplyScalar(Math.cos(currentAzimuth)).addScaledVector(toward, Math.sin(currentAzimuth));
    worldAxis.crossVectors(up, direction).normalize();
    localAxis.copy(worldAxis).applyAxisAngle(up, -currentYaw);
    pivot.quaternion.setFromAxisAngle(localAxis, currentTilt);
  }

  update(tilt, yaw, Infinity, tiltAzimuth);
  return { update, constrain, refreshClearance, pivot,
    get tilt() { return currentTilt; }, get azimuth() { return currentAzimuth; }, get yaw() { return currentYaw; },
    get targetTilt() { return targetTilt; }, get clearanceRefreshes() { return cacheRefreshes; } };
}
