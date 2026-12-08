import * as THREE from 'three';

// The reading camera approaches the crown from this near-overhead direction.
// Bounds use the same basis, so stem/bud height doesn't become empty screen
// space as it did with a three-dimensional enclosing sphere.
export const CROWN_VIEW_AXIS = Object.freeze([.016, 1, .06]);

export function measureCrownBounds(actor) {
  const towardCamera = new THREE.Vector3(...CROWN_VIEW_AXIS).normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(towardCamera).normalize();
  const up = towardCamera.clone().cross(right).normalize();
  const saved = actor.currentBloom;
  const scale = Math.max(.001, Math.abs(actor.group.scale.x));
  const points = [], worldBounds = new THREE.Box3();
  const minimum = [Infinity, Infinity, Infinity], maximum = [-Infinity, -Infinity, -Infinity];
  const point = new THREE.Vector3(), instance = new THREE.Matrix4(), transform = new THREE.Matrix4();

  function capture(object, matrix) {
    const attribute = object.geometry?.attributes?.position;
    if (!attribute) return;
    for (let index = 0; index < attribute.count; index++) {
      point.fromBufferAttribute(attribute, index).applyMatrix4(matrix);
      worldBounds.expandByPoint(point);
      const coordinates = [point.dot(right), point.dot(up), point.dot(towardCamera)];
      for (let axis = 0; axis < 3; axis++) {
        minimum[axis] = Math.min(minimum[axis], coordinates[axis]);
        maximum[axis] = Math.max(maximum[axis], coordinates[axis]);
        points.push(coordinates[axis]);
      }
    }
  }

  try {
    for (const opening of [...new Set([saved, 0, .5, 1])]) {
      actor.setOpenness(opening);
      actor.group.updateWorldMatrix(true, true);
      actor.blossom.traverseVisible(object => {
        if (!object.geometry?.attributes?.position) return;
        if (object.isInstancedMesh) {
          for (let index = 0; index < object.count; index++) {
            object.getMatrixAt(index, instance);
            transform.multiplyMatrices(object.matrixWorld, instance);
            capture(object, transform);
          }
        } else capture(object, object.matrixWorld);
      });
    }
  } finally {
    actor.setOpenness(saved);
    actor.group.updateWorldMatrix(true, true);
  }

  if (!points.length) {
    return { localCenter: new THREE.Vector3(), radiusPerScale: .01,
      projectedRadiusPerScale: .01, depthPerScale: 0, fitPoints: new Float32Array([0, 0, 0]) };
  }
  const middle = minimum.map((value, axis) => (value + maximum[axis]) / 2);
  const center = right.clone().multiplyScalar(middle[0]).addScaledVector(up, middle[1]).addScaledVector(towardCamera, middle[2]);
  const fitPoints = new Float32Array(points.length), radial = new Float64Array(points.length / 3);
  let projectedRadius = 0, depth = 0;
  for (let index = 0; index < points.length; index += 3) {
    const x = (points[index] - middle[0]) / scale;
    const y = (points[index + 1] - middle[1]) / scale;
    const z = (points[index + 2] - middle[2]) / scale;
    fitPoints[index] = x; fitPoints[index + 1] = y; fitPoints[index + 2] = z;
    radial[index / 3] = Math.hypot(x, y);
    projectedRadius = Math.max(projectedRadius, Math.hypot(x, y));
    depth = Math.max(depth, Math.abs(z));
  }
  // Preserve a conservative full sphere for small related previews and their
  // existing overlap checks; only the main camera uses the exact envelope.
  let radius = 0;
  for (const x of [worldBounds.min.x, worldBounds.max.x])
    for (const y of [worldBounds.min.y, worldBounds.max.y])
      for (const z of [worldBounds.min.z, worldBounds.max.z])
        radius = Math.max(radius, point.set(x, y, z).distanceTo(center) / scale);
  // Both fitting and projected size increase monotonically with radial extent
  // and camera-facing depth. Keep only their exact nondominated frontier, so
  // later viewport fits and diagnostics don't rescan every mesh vertex.
  const order = Array.from({length:radial.length},(_,index)=>index).sort((a,b)=>radial[b]-radial[a]||fitPoints[b*3+2]-fitPoints[a*3+2]);
  const frontier=[];let nearestDepth=-Infinity;
  for(const index of order){
    const offset=index*3,z=fitPoints[offset+2];
    if(z<=nearestDepth)continue;
    frontier.push(fitPoints[offset],fitPoints[offset+1],z);nearestDepth=z;
  }
  return { localCenter: actor.blossom.worldToLocal(center.clone()), radiusPerScale: radius,
    projectedRadiusPerScale: projectedRadius, depthPerScale: depth, fitPoints:new Float32Array(frontier) };
}

export function projectedCrownRadius(metric, distance, scale, focalPx) {
  let radius = 0;
  const points = metric.fitPoints;
  for (let index = 0; index < points.length; index += 3) {
    const depth = distance - points[index + 2] * scale;
    if (depth <= .001) return Infinity;
    radius = Math.max(radius, Math.hypot(points[index], points[index + 1]) * scale * focalPx / depth);
  }
  return radius;
}
