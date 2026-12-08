import * as THREE from 'three';

const TAU = Math.PI * 2;
const PALETTE = ['#536765', '#675671', '#596d65', '#656078', '#776474'];

function randomSequence(seed) {
  let state = (Math.trunc(seed) + 8173) >>> 0;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}

// A swept oval with a real underside, rounded side walls and single-vertex
// caps. The side edges cup upward; the body remains gently convex.
export function createLeafVolume({ start = new THREE.Vector3(), end = new THREE.Vector3(0, .6, 0),
  width = .18, thickness = .025, arch = .055, seed = 0, color = '#83918c' } = {}) {
  const steps = 14, around = 12;
  const direction = end.clone().sub(start);
  const side = new THREE.Vector3(-direction.z, 0, direction.x);
  if (side.lengthSq() < .00001) side.set(1, 0, 0);
  side.normalize();
  const upper = side.clone().cross(direction).normalize();
  const vertices = [], colors = [], uv = [], indices = [];
  const base = new THREE.Color(color), tint = new THREE.Color();
  const add = (p, u, v, light = 1) => {
    vertices.push(p.x, p.y, p.z); uv.push(u, v);
    tint.copy(base).multiplyScalar(light).toArray(colors, colors.length);
  };
  add(start, .5, 0, .76);
  for (let row = 1; row < steps; row++) {
    const t = (1 - Math.cos(Math.PI * row / steps)) * .5;
    const profile = Math.sin(Math.PI * t) ** .76 * (.85 + .15 * t);
    const center = start.clone().addScaledVector(direction, t)
      .addScaledVector(upper, Math.sin(Math.PI * t) * arch)
      .addScaledVector(side, Math.sin(t * TAU) * width * .055);
    for (let ring = 0; ring < around; ring++) {
      const angle = ring / around * TAU, across = Math.cos(angle), round = Math.sin(angle);
      const rim = Math.abs(across) * width * .11 * profile
        + Math.abs(across) ** 3 * Math.sin(t * Math.PI * 6 + seed) * width * .065 * profile;
      const p = center.clone().addScaledVector(side, width * profile * across)
        .addScaledVector(upper, thickness * profile * round + rim);
      const vein = Math.exp(-across * across * 40) * Math.max(0, round) * .06;
      add(p, (across + 1) * .5, t, .78 + .13 * Math.max(0, round) + .07 * t + vein);
    }
  }
  const tip = vertices.length / 3;
  add(end, .5, 1, 1.03);
  for (let ring = 0; ring < around; ring++) {
    const next = (ring + 1) % around;
    indices.push(0, 1 + next, 1 + ring);
    for (let row = 0; row < steps - 2; row++) {
      const a = 1 + row * around + ring, b = 1 + row * around + next;
      const c = a + around, d = b + around;
      indices.push(a, b, c, b, d, c);
    }
    const last = 1 + (steps - 2) * around;
    indices.push(last + ring, last + next, tip);
  }
  let volume = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    volume += vertices[a] * (vertices[b + 1] * vertices[c + 2] - vertices[b + 2] * vertices[c + 1])
      + vertices[a + 1] * (vertices[b + 2] * vertices[c] - vertices[b] * vertices[c + 2])
      + vertices[a + 2] * (vertices[b] * vertices[c + 1] - vertices[b + 1] * vertices[c]);
  }
  if (volume < 0) for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals(); geometry.computeBoundingSphere();
  geometry.userData.kind = 'closed-botanical-leaf';
  return geometry;
}

// A small native bump texture gives the lamina a midrib and curved side veins.
// It is local to one clump and never requires an image request or extra mesh.
function makeVeinTexture(seed) {
  const width = 64, height = 128, pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const across = Math.abs(x / (width - 1) * 2 - 1), t = y / (height - 1);
    const midrib = Math.exp(-across * across * 650);
    const phase = (t * 11 - across * .9 - across * across * .6) * Math.PI;
    const sideVeins = Math.exp(-(Math.sin(phase) ** 2) * 70) * (.2 + .8 * across);
    const grain = Math.sin(x * 19.17 + y * 7.31 + seed) * Math.sin(y * 3.23 - x * 5.73) * .025;
    const value = Math.round(255 * (.43 + midrib * .25 + sideVeins * .14 + grain));
    const index = (y * width + x) * 4;
    pixels[index] = pixels[index + 1] = pixels[index + 2] = value; pixels[index + 3] = 255;
  }
  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.needsUpdate = true;
  texture.name = 'Fine local leaf veins';
  return texture;
}

function mergeOwnedGeometries(geometries) {
  const positions = [], normals = [], colors = [], uvs = [], indices = [];
  let offset = 0;
  for (const geometry of geometries) {
    const p = geometry.attributes.position, n = geometry.attributes.normal;
    const c = geometry.attributes.color, uv = geometry.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
      colors.push(c ? c.getX(i) : 1, c ? c.getY(i) : 1, c ? c.getZ(i) : 1);
      uvs.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    }
    if (geometry.index) for (const id of geometry.index.array) indices.push(offset + id);
    else for (let i = 0; i < p.count; i++) indices.push(offset + i);
    offset += p.count;
    geometry.dispose();
  }
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  result.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  result.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  result.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  result.setIndex(indices); result.computeBoundingSphere(); result.computeBoundingBox();
  return result;
}

// Unique geometry/material ownership per clump: callers can move it as a
// single plant or dim it independently without affecting another record.
export function createBasalFoliage({ seed = 0, scale = 1, height = .46 } = {}) {
  seed = Number.isFinite(seed) ? seed : 0;
  const next = randomSequence(seed);
  const group = new THREE.Group(); group.name = 'Rooted pink-jade leaf clump';
  group.scale.setScalar(Number.isFinite(scale) ? Math.max(.01, scale) : 1);
  height = Number.isFinite(height) ? THREE.MathUtils.clamp(height, .06, .7) : .46;
  const leafGeometries = [], petioleGeometries = [];
  const count = 10, phase = next() * TAU;
  const branches = Array.from({ length: 3 }, (_, index) => {
    const angle = phase + index * 2.05 + (next() - .5) * .6;
    const radial = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const bottom = radial.clone().multiplyScalar(.025); bottom.y = .018;
    const top = radial.clone().multiplyScalar(.12 + next() * .12);
    top.y = height * (.43 + next() * .22);
    const curve = new THREE.QuadraticBezierCurve3(bottom,
      bottom.clone().lerp(top, .5).add(new THREE.Vector3(radial.z * .035, .035, -radial.x * .035)), top);
    petioleGeometries.push(new THREE.TubeGeometry(curve, 10, .009, 5, false));
    return { angle, curve };
  });
  for (let i = 0; i < count; i++) {
    const branch = branches[i % branches.length], upright = i > 7;
    const level = .28 + Math.floor(i / 3) * .19 + next() * .12;
    const base = branch.curve.getPoint(Math.min(.98, level));
    const angle = branch.angle + (i % 2 ? -1 : 1) * (.42 + next() * .85);
    const radial = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const reach = (upright ? .14 + next() * .16 : .26 + next() * .25) * (height / .46) ** .3;
    const start = base.clone().addScaledVector(radial, .025 + next() * .025);
    start.y += .012;
    const end = start.clone().addScaledVector(radial, reach);
    end.y = upright ? height * (.90 + next() * .19) : start.y + height * (.22 + next() * .43);
    const width = (upright ? .055 + next() * .025 : .07 + next() * .055) * (height / .46) ** .25;
    leafGeometries.push(createLeafVolume({ start, end, width,
      thickness: .014 + next() * .009, arch: height * (.055 + next() * .07), seed: i + seed,
      color: PALETTE[(i + Math.floor(next() * PALETTE.length)) % PALETTE.length] }));
    const petiole = new THREE.QuadraticBezierCurve3(base,
      base.clone().lerp(start, .5).add(new THREE.Vector3(0, .012, 0)), start);
    petioleGeometries.push(new THREE.TubeGeometry(petiole, 5, .006, 5, false));
  }
  const veins = makeVeinTexture(seed);
  const leafMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, vertexColors: true, roughness: .42, metalness: 0,
    transmission: .42, thickness: .055, ior: 1.4, clearcoat: .35,
    clearcoatRoughness: .4, envMapIntensity: .45, specularIntensity: .25, side: THREE.FrontSide,
    bumpMap: veins, bumpScale: .012,
    attenuationColor: new THREE.Color('#9b879e'), attenuationDistance: .8,
  });
  const petioleMaterial = new THREE.MeshPhysicalMaterial({ color: '#53645f', roughness: .43,
    metalness: 0, transmission: .3, thickness: .04, ior: 1.4, clearcoat: .2,
    envMapIntensity: .4, specularIntensity: .2 });
  const leaves = new THREE.Mesh(mergeOwnedGeometries(leafGeometries), leafMaterial);
  leaves.name = 'Closed rounded basal leaves'; leaves.userData.kind = 'basal-leaves';
  leaves.castShadow = false; leaves.receiveShadow = true;
  const petioles = new THREE.Mesh(mergeOwnedGeometries(petioleGeometries), petioleMaterial);
  petioles.name = 'Joined basal petioles'; petioles.castShadow = false; petioles.receiveShadow = true;
  group.add(leaves, petioles); group.userData.kind = 'basal-foliage'; group.userData.leafCount = count;
  let disposed = false;
  return { group, dispose() {
    if (disposed) return; disposed = true;
    leaves.geometry.dispose(); petioles.geometry.dispose(); leafMaterial.dispose(); petioleMaterial.dispose(); veins.dispose();
    group.removeFromParent();
  } };
}
