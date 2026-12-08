import * as THREE from 'three';

// The dimensions, seeded folds, and unequal rolled outer tips are the sculpted
// flower from flower.js. Here they form closed, physically thick 3D shells.
const TAU = Math.PI * 2;
const ALONG = 28;
const ACROSS = 12;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const smooth = value => value * value * (3 - 2 * value);
const FORMS = {
  flared: { bud: [1.10, 0.90, 0.94, 1], bloom: [1.21, 0.72, 0.95, 1], curl: 0.58 },
  tall: { bud: [0.83, 1.13, 0.86, 0.92], bloom: [0.78, 1.28, 0.82, 0.93], curl: 1.08 },
};
const LAYERS = [
  { count: 7, phase: 0.32, root: 0, delay: 0.08,
    bud: [0.095, 1.01, 0.15, 0.175], half: [0.55, 0.80, 0.24, 0.095], bloom: [1.03, 0.31, 0.32, -0.075] },
  { count: 6, phase: 0.87, root: 0.038, delay: -0.035,
    bud: [0.070, 1.03, 0.128, 0.112], half: [0.39, 0.75, 0.205, 0.100], bloom: [0.79, 0.43, 0.28, -0.058] },
  { count: 5, phase: 0.59, root: 0.073, delay: -0.14,
    bud: [0.042, 0.92, 0.099, 0.075], half: [0.24, 0.65, 0.148, 0.075], bloom: [0.49, 0.48, 0.205, -0.035] },
];
const PALETTES = [
  [[80, 35, 88], [204, 95, 135], [247, 166, 140], [255, 231, 204]],
  [[57, 42, 105], [158, 107, 210], [210, 175, 243], [244, 227, 255]],
  [[42, 53, 108], [106, 135, 205], [153, 215, 248], [224, 247, 255]],
  [[93, 42, 103], [202, 99, 154], [251, 162, 138], [255, 223, 187]],
];
const TINTS = {
  peach: [[100, 42, 64], [229, 113, 114], [255, 165, 129], [255, 234, 197]],
  lilac: [[55, 39, 102], [169, 111, 218], [217, 177, 245], [244, 224, 255]],
  blue: [[34, 58, 101], [85, 146, 214], [149, 207, 247], [221, 247, 255]],
  champagne: [[91, 68, 43], [192, 159, 106], [242, 223, 173], [255, 249, 225]],
};

function petalDetail(seed, ring) {
  let state = Math.imul(seed + 815, 2654435761) >>> 0;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const folds = [-0.53, 0.06, 0.56].slice(0, ring === 0 ? 3 : 2).map((cross, index) => ({
    cross: cross + (next() - 0.5) * 0.18,
    bend: (next() - 0.5) * 0.38,
    width: 0.16 + next() * 0.105,
    lift: (0.75 + next() * 0.44) * (index === 1 ? -0.039 : 0.056),
  }));
  const count = [24, 18, 12][ring];
  const grain = Array.from({ length: count }, (_, index) => {
    const cross = -0.87 + (index + next()) * 1.74 / count;
    const primary = index % 3 === 0;
    const start = primary ? 0.12 + next() * 0.21 : 0.24 + next() * 0.50;
    const end = Math.min(0.95, start + (primary ? 0.45 + next() * 0.28 : 0.12 + next() * 0.25));
    return { cross, start, end, primary,
      bend: (next() - 0.5) * (primary ? 0.24 : 0.14),
      branch: index % 6 === 0 ? (next() - 0.5) * 0.25 : 0,
      tone: index % 3 };
  });
  return { folds, grain };
}

function makePetals(seedOffset) {
  return LAYERS.flatMap((layer, ring) => Array.from({ length: layer.count }, (_, index) => {
    const seed = index + 7 * ring + seedOffset;
    return { layer, ring, seed, ...petalDetail(seed, ring),
      curl: ring === 0 ? {
        start: 0.61 + 0.055 * Math.sin(seed * 2.17 + 0.6),
        angle: 0.86 + 0.20 * Math.sin(seed * 1.91 + 1.24),
        cup: 0.11 + 0.047 * Math.cos(seed * 2.63),
        tilt: 0.089 * Math.sin(seed * 2.81 + 0.27),
      } : null,
      angle: layer.phase + index / layer.count * TAU + 0.032 * Math.sin(2.42 * seed),
      reach: 1 + 0.10 * Math.sin(seed * 3.41 + 1.2),
      height: 1 + 0.065 * Math.cos(seed * 1.77),
      twist: 0.10 * Math.sin(seed * 5.14 + 0.3),
      palette: PALETTES[(index * 3 + ring) % PALETTES.length],
    };
  }));
}

const foldCenter = (fold, t) => fold.cross * (0.48 + 0.52 * t) + fold.bend * Math.sin(Math.PI * t);
const foldProfile = distance => Math.max(0, 1 - distance * distance) ** 2;

function sampler(petal, openness, form) {
  const { layer, seed, curl } = petal;
  const curlProgress = curl ? smooth(clamp((openness - 0.56) / 0.44)) : 0;
  const folds = curlProgress ? petal.folds.map((fold, index) => ({ ...fold,
    bend: fold.bend + 0.077 * curlProgress * Math.sin(seed * 1.64 + index * 2.35),
    lift: fold.lift * (1 + 0.24 * curlProgress * Math.cos(seed * 2.10 - index * 2.65)),
  })) : petal.folds;
  const opening = clamp(openness + layer.delay * Math.sin(openness * Math.PI));
  const firstHalf = opening < 0.5;
  const from = firstHalf ? layer.bud : layer.half;
  const to = firstHalf ? layer.half : layer.bloom;
  const fraction = firstHalf ? opening * 2 : (opening - 0.5) * 2;
  const [reach, rise, width, belly] = from.map((v, index) =>
    mix(v, to[index], fraction) * mix(form.bud[index], form.bloom[index], opening));
  // The original tiny per-point time offsets become rigid, inexpensive sway in
  // update(). All structural variation below remains in actual 3D geometry.
  const angle = petal.angle + petal.twist * opening;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const rootRadius = 0.025 + 0.021 * petal.ring;
  const waviness = 0.55 + 0.45 * opening;
  function surface(t, across) {
    const silhouette = Math.max(0, Math.sin(Math.PI * t));
    const widthAtT = width * silhouette ** 0.49 * (0.43 + 0.86 * t);
    const cup = across * across * silhouette;
    const ripple = Math.sin(t * 10.5 + seed * 0.78 + across * 1.75) * silhouette;
    let fluting = 0;
    for (const fold of folds) {
      const distance = (across - foldCenter(fold, t)) / fold.width;
      fluting += fold.lift * (foldProfile(distance) - 0.44 * foldProfile((distance - 0.78) * 1.12));
    }
    const edgeWeight = Math.min(1, Math.abs(across)) ** 4;
    const relief = fluting * silhouette * (0.43 + 0.57 * t) * waviness * (1 - 0.73 * edgeWeight);
    const edgeWave = edgeWeight * silhouette * t * t * waviness * (
      0.63 * Math.sin(14.6 * t + seed * 0.66 + across * 2.8)
      + 0.37 * Math.sin(22 * t - seed * 1.13 + across * 1.3));
    let curlRise = 0;
    let curlInset = 0;
    if (curlProgress) {
      const bend = Math.max(0, t - curl.start);
      const turn = curlProgress * curl.angle * form.curl * bend / (1 - curl.start);
      if (turn > 0.0001) {
        const arc = bend * reach * petal.reach;
        curlRise = arc * 2 * Math.sin(turn * 0.5) ** 2 / turn;
        curlInset = arc * (1 - Math.sin(turn) / turn);
      }
      const shoulder = (curl.cup * across * across + curl.tilt * across) * form.curl;
      curlRise += curlProgress * shoulder * silhouette * t * t;
    }
    return [
      rootRadius + t * reach * petal.reach + belly * silhouette
        - cup * 0.093 * opening + ripple * 0.014 * waviness
        - relief * (0.54 - 0.32 * opening) + edgeWave * 0.075 - curlInset,
      layer.root + rise * petal.height * (t - 0.15 * opening * silhouette)
        + cup * (0.040 + 0.120 * opening)
        + t ** 4 * (0.025 + 0.072 * opening) * Math.sin(seed)
        + ripple * waviness * cup * 0.034
        + relief * (0.68 + 0.32 * opening) + edgeWave * 0.103 + curlRise,
      across * widthAtT + petal.twist * t * t
        + across * (ripple * 0.017 * waviness + edgeWave * 0.089),
    ];
  }
  function basisAt(t, across) {
    const a0 = surface(t, across - 0.01);
    const a1 = surface(t, across + 0.01);
    const b0 = surface(t - 0.003, across);
    const b1 = surface(t + 0.003, across);
    const a = a1.map((v, i) => v - a0[i]);
    const b = b1.map((v, i) => v - b0[i]);
    const normal = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    for (const v of [normal, a, b]) {
      const length = Math.hypot(...v) || 1;
      for (let i = 0; i < 3; i++) v[i] /= length;
    }
    return { normal, across: a, along: b };
  }
  function shell(t, across, normalOffset = 0.5, edgeOffset = 0) {
    const center = surface(t, across);
    const tipBlend = smooth(clamp((t - 0.79) / 0.21));
    const basis = basisAt(clamp(t, 0.022, 0.978), across * (1 - tipBlend));
    const thickness = (0.004 + 0.037 * smooth(Math.min(1, t * 2.8))
      + 0.014 * Math.sin(Math.PI * t) - 0.008 * t ** 6) * (1 - petal.ring * 0.10);
    const rootBlend = 1 - smooth(clamp(t / 0.055));
    const outer = basis.across.map((v, i) => mix(v * across, basis.along[i], tipBlend) - basis.along[i] * rootBlend);
    const p = center.map((v, i) => v + thickness * (basis.normal[i] * normalOffset + outer[i] * edgeOffset));
    return [p[0] * cosine - p[2] * sine, p[1], p[0] * sine + p[2] * cosine];
  }
  return { shell };
}

// Faces have a single vertex at each cap, avoiding collapsed triangles. The
// perimeter profiles share face vertices, so every shell edge has two faces.
function makeShellGeometry(petal, tint, fusionProfile = null) {
  const along = petal.resolution?.[0] ?? ALONG, across = petal.resolution?.[1] ?? ACROSS;
  const params = [{ t: 0, cross: 0 }];
  for (let row = 1; row < along; row++) {
    const t = (1 - Math.cos(Math.PI * row / along)) * 0.5;
    for (let col = 0; col <= across; col++) params.push({ t, cross: col / across * 2 - 1 });
  }
  params.push({ t: 1, cross: 0 });
  const count = params.length;
  const tip = count - 1;
  const at = (row, col) => 1 + (row - 1) * (across + 1) + col;
  const samples = params.map(p => ({ ...p, n: 0.5, edge: 0 }));
  samples.push(...params.map(p => ({ ...p, n: -0.5, edge: 0 })));
  const indices = [];
  function triangle(a, b, c) {
    indices.push(a, b, c, count + a, count + c, count + b);
  }
  for (let col = 0; col < across; col++) {
    triangle(0, at(1, col + 1), at(1, col));
    triangle(at(along - 1, col), at(along - 1, col + 1), tip);
  }
  for (let row = 1; row < along - 1; row++) {
    for (let col = 0; col < across; col++) {
      const a = at(row, col), b = at(row, col + 1), c = at(row + 1, col), d = at(row + 1, col + 1);
      triangle(a, b, c);
      triangle(b, d, c);
    }
  }
  const boundary = [0];
  for (let row = 1; row < along; row++) boundary.push(at(row, across));
  boundary.push(tip);
  for (let row = along - 1; row > 0; row--) boundary.push(at(row, 0));
  const profiles = [boundary];
  for (const [normalOffset, edgeOffset] of [[0.24, 0.32], [0, 0.42], [-0.24, 0.32]]) {
    profiles.push(boundary.map(index => {
      const id = samples.length;
      samples.push({ ...params[index], n: normalOffset, edge: edgeOffset });
      return id;
    }));
  }
  profiles.push(boundary.map(index => index + count));
  for (let profile = 0; profile < profiles.length - 1; profile++) {
    for (let i = 0; i < boundary.length; i++) {
      const j = (i + 1) % boundary.length;
      const a = profiles[profile][i], b = profiles[profile][j];
      const c = profiles[profile + 1][i], d = profiles[profile + 1][j];
      indices.push(a, c, b, b, c, d);
    }
  }
  const position = new THREE.BufferAttribute(new Float32Array(samples.length * 3), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  const colors = new Float32Array(samples.length * 3);
  const tinted = petal.palette.map((tone, index) => new THREE.Color().setRGB(
    ...tone.map((channel, c) => mix(channel, tint[index][c], 0.84) / 255), THREE.SRGBColorSpace));
  const vertexColor = new THREE.Color();
  samples.forEach((sample, index) => {
    const t = sample.t;
    // The root remains luminous when petals overlap; thicker folds carry the
    // darker refraction through physical attenuation rather than painted shade.
    vertexColor.copy(tinted[1]).lerp(tinted[3], 0.38).lerp(tinted[2], smooth(clamp(t / 0.6)))
      .lerp(tinted[3], smooth(clamp((t - 0.72) / 0.28)) * 0.68);
    if (fusionProfile) {
      const angle = petal.angle + petal.twist;
      const radius = petal.layer.rootRadius + t * petal.layer.bloom[0] * petal.reach;
      const width = sample.cross * petal.layer.bloom[2]
        * Math.max(0, Math.sin(Math.PI * t)) ** petal.fusionRecipe.power;
      const x = radius * Math.cos(angle) - width * Math.sin(angle);
      const z = radius * Math.sin(angle) + width * Math.cos(angle);
      const worldX = petal.basis ? petal.anchor[0] + x * petal.basis[0][0] + z * petal.basis[2][0] : x;
      const worldZ = petal.basis ? petal.anchor[2] + x * petal.basis[0][2] + z * petal.basis[2][2] : z;
      vertexColor.setRGB(...fusionColorAt(fusionProfile, t, petal.ring, [worldX, worldZ]));
    }
    vertexColor.toArray(colors, index * 3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.userData.kind = 'closed-glass-petal';
  geometry.userData.ring = petal.ring;
  geometry.userData.seed = petal.seed;
  return { geometry, samples, faceCount: count };
}

function makeLeaf(length, width, angle) {
  const geometry = createLeafVolume({ end: new THREE.Vector3(0, length, 0), width,
    thickness: .022, arch: .075, seed: Math.round(angle * 100), color: '#96bcb0' });
  geometry.rotateZ(angle);
  return geometry;
}

import { createBasalFoliage, createLeafVolume } from './spatial-botany.js?v=bcbd878f2df5';
import { MEMORY_SPECIES, makeSpeciesPetals, speciesPetalSampler } from './spatial-species.js?v=bcbd878f2df5';
import { canonicalFusionProfile, makeFusionPetals, fusionPetalSampler, fusionColorAt, fusionCenterProfile } from './fusion-flower.js?v=bcbd878f2df5';

function glassTint(value, fallback) {
  if (value === 'ice-blue') value = 'blue';
  if (TINTS[value]) return TINTS[value];
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) return fallback;
  // Canonical persisted colors are hex; an unsaved preview may still use IDs.
  // Both representations must produce exactly the same glass after reload.
  const canonical = { '#ffd1ba': 'peach', '#dec1f4': 'lilac', '#bde6f9': 'blue', '#f2dfad': 'champagne' }[value.toLowerCase()];
  if (canonical) return TINTS[canonical];
  const rgb = [1, 3, 5].map(offset => parseInt(value.slice(offset, offset + 2), 16));
  return [rgb.map(c => Math.round(c * .36)), rgb.map(c => Math.round(c * .73)), rgb,
    rgb.map(c => Math.round(mix(c, 255, .72)))];
}

export function createGlassFlower({ form = 'flared', color = 'lilac', openness = 0.75,
  height = 1.65, scale = 1, seed = 0, secondaryColor = null, secondForm = null, fusion = null } = {}) {
  const fusionProfile = canonicalFusionProfile(fusion, { form, secondForm, color, secondaryColor });
  const fusionCenter = fusionProfile ? fusionCenterProfile(fusionProfile) : null;
  const formData = FORMS[form] || FORMS.flared;
  const tint = glassTint(color, TINTS.lilac);
  const secondTint = glassTint(secondaryColor, tint);
  const flowerSeed = Number.isFinite(seed) ? Math.trunc(seed) : 0;
  height = Number.isFinite(height) ? Math.max(0.2, height) : 1.65;
  scale = Number.isFinite(scale) ? Math.max(0.01, scale) : 1;
  const group = new THREE.Group();
  group.name = fusionProfile ? `Glass fusion · ${fusionCenter.recipe}` : `Glass flower · ${form} · ${color}`;
  group.scale.setScalar(scale);
  group.userData.kind = 'glass-flower';
  const plant = new THREE.Group();
  group.add(plant);
  const blossom = new THREE.Group();
  blossom.name = 'Sculpted glass blossom';
  blossom.position.y = height;
  plant.add(blossom);
  const resources = new Set();
  const own = value => { resources.add(value); return value; };
  const attenuation = new THREE.Color().setRGB(...tint[2].map(v => v / 255), THREE.SRGBColorSpace);
  if (fusionProfile) attenuation.setRGB(...fusionColorAt(fusionProfile, .45)).lerp(new THREE.Color(0xffffff), .22);
  const petalMaterials = LAYERS.map((_, ring) => own(new THREE.MeshPhysicalMaterial({
    color: 0xffffff, vertexColors: true, metalness: 0, roughness: 0.12 + ring * 0.015,
    transmission: 0.96, thickness: 0.068 - ring * 0.006, ior: 1.46,
    attenuationColor: attenuation, attenuationDistance: 1.15,
    clearcoat: 1, clearcoatRoughness: 0.065, envMapIntensity: 1.25,
    iridescence: 0.11, iridescenceIOR: 1.32,
    iridescenceThicknessMinimum: 100, iridescenceThicknessMaximum: 240,
    emissive: attenuation, emissiveIntensity: 0.012,
    side: THREE.FrontSide,
  })));
  if (fusionProfile) petalMaterials.forEach((material, ring) => {
    // Thin, clear optical glass: the chromatic crown remains visible beneath
    // restrained highlights and a continuous angle-dependent thin-film sheen.
    material.roughness = .075 + ring * .008;
    material.transmission = .985;
    material.thickness = .030 - ring * .003;
    material.ior = 1.38;
    material.attenuationColor.set('#f5f3ff');
    material.attenuationDistance = 1.8;
    material.clearcoat = .68; material.clearcoatRoughness = .10;
    material.envMapIntensity = .90; material.specularIntensity = .72;
    material.iridescence = .82; material.iridescenceIOR = 1.34;
    material.iridescenceThicknessMinimum = 110; material.iridescenceThicknessMaximum = 430;
    material.emissive.set('#ffffff');
    material.emissiveIntensity = .075;
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance *= vColor.rgb;\n#endif');
    };
    material.customProgramCacheKey = () => 'fusion-crown-colored-light-v1';
    material.userData.fusionGlass = true;
  });
  const secondaryMaterials = !fusionProfile && secondaryColor ? petalMaterials.map(material => {
    const copy = own(material.clone());
    copy.attenuationColor.setRGB(...secondTint[2].map(v => v / 255), THREE.SRGBColorSpace);
    copy.emissive.copy(copy.attenuationColor);
    return copy;
  }) : petalMaterials;
  const petals = fusionProfile ? makeFusionPetals(fusionProfile, flowerSeed, petalDetail, PALETTES)
    : makeSpeciesPetals(form, flowerSeed, petalDetail, PALETTES) || makePetals(flowerSeed);
  if (!fusionProfile) petals.forEach((petal, index) => {
    petal.secondaryTint ||= Boolean(secondaryColor && index % 2);
  });
  const shells = petals.map(petal => makeShellGeometry(petal, petal.secondaryTint ? secondTint : tint, fusionProfile));
  const makePetalMesh = (geometry, material, ring, name) => {
    const mesh = new THREE.Mesh(own(geometry), material);
    mesh.name = name;
    mesh.userData.kind = 'glass-petal'; mesh.userData.ring = ring;
    mesh.castShadow = false; mesh.receiveShadow = true;
    blossom.add(mesh);
  };
  if (petals.some(petal => petal.species) || fusionProfile) {
    // Species can contain many small florets. Batch their closed shells by
    // material, retaining per-petal buffers and opening parameters within each
    // shared geometry, so a hydrangea needs only three petal draw calls.
    const batches = new Map();
    petals.forEach((petal, index) => {
      const key = petal.ring + (petal.secondaryTint ? 3 : 0);
      if (!batches.has(key)) batches.set(key, []);
      batches.get(key).push(index);
    });
    batches.forEach(indices => {
      const positions = [], colors = [], triangles = [];
      let offset = 0;
      indices.forEach(index => {
        const shell = shells[index], geometry = shell.geometry;
        shell.vertexOffset = offset;
        positions.push(...geometry.attributes.position.array);
        colors.push(...geometry.attributes.color.array);
        for (const id of geometry.index.array) triangles.push(offset + id);
        offset += geometry.attributes.position.count;
        geometry.dispose();
      });
      const geometry = new THREE.BufferGeometry();
      const attribute = new THREE.BufferAttribute(new Float32Array(positions), 3);
      attribute.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('position', attribute);
      geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colors), 3));
      geometry.setIndex(triangles);
      geometry.userData.kind = 'closed-glass-petal-batch';
      geometry.userData.closedShells = indices.length;
      indices.forEach(index => { shells[index].geometry = geometry; });
      const first = petals[indices[0]];
      makePetalMesh(geometry, (first.secondaryTint ? secondaryMaterials : petalMaterials)[first.ring],
        first.ring, `Glass petals · ${fusionProfile ? fusionCenter.recipe : form} · ${first.ring + 1}`);
    });
  } else shells.forEach((shell, index) => {
    const petal = petals[index];
    makePetalMesh(shell.geometry, (petal.secondaryTint ? secondaryMaterials : petalMaterials)[petal.ring],
      petal.ring, `Glass petal ${petal.ring + 1}.${petal.seed}`);
  });

  const stemMaterial = own(new THREE.MeshPhysicalMaterial({
    color: 0x719c91, roughness: 0.23, metalness: 0, transmission: 0.46,
    thickness: 0.075, ior: 1.4, clearcoat: 0.9, envMapIntensity: 1,
  }));
  const stemPhase = flowerSeed * 1.31 + .35;
  const bend = Math.min(.38, height * .22);
  const stemCurve = new THREE.CubicBezierCurve3(
    new THREE.Vector3(0, -.02, 0),
    new THREE.Vector3(Math.cos(stemPhase) * bend, height * .31, Math.sin(stemPhase) * bend),
    new THREE.Vector3(-Math.cos(stemPhase + .42) * bend * .83, height * .72,
      -Math.sin(stemPhase + .42) * bend * .83), new THREE.Vector3(0, height + .04, 0));
  const stemGeometry = own(new THREE.TubeGeometry(stemCurve, 36, .027, 8, false));
  const stemPositions = stemGeometry.attributes.position;
  const stemCenter = new THREE.Vector3();
  for (let ring = 0; ring <= 36; ring++) {
    const t = ring / 36;
    stemCurve.getPointAt(t, stemCenter);
    const radiusScale = (0.033 * (1 - t) + 0.017 * t) / .027;
    for (let side = 0; side <= 8; side++) {
      const i = ring * 9 + side;
      stemPositions.setXYZ(i, stemCenter.x + (stemPositions.getX(i) - stemCenter.x) * radiusScale,
        stemCenter.y + (stemPositions.getY(i) - stemCenter.y) * radiusScale,
        stemCenter.z + (stemPositions.getZ(i) - stemCenter.z) * radiusScale);
    }
  }
  stemGeometry.computeVertexNormals(); stemGeometry.computeBoundingSphere();
  stemGeometry.userData.kind = 'curved-tapered-stem';
  const stem = new THREE.Mesh(stemGeometry, stemMaterial);
  stem.name = 'Curved glass stem';
  plant.add(stem);
  const leafMaterial = own(stemMaterial.clone());
  leafMaterial.color.setHex(0x96bcb0);
  leafMaterial.transmission = 0.68;
  leafMaterial.thickness = 0.035;
  for (let index = 0; index < 2; index++) {
    const leaf = new THREE.Mesh(own(makeLeaf(0.47 - index * 0.09, 0.13, index ? 0.94 : -1.08)), leafMaterial);
    leaf.position.copy(stemCurve.getPoint(0.35 + index * 0.20));
    leaf.rotation.y = index ? 1.15 : -0.4;
    leaf.name = 'Sculpted glass leaf';
    plant.add(leaf);
  }
  const calyx = new THREE.Mesh(own(new THREE.SphereGeometry(0.115, 16, 10)), stemMaterial);
  calyx.scale.set(1, 0.49, 1);
  calyx.position.y = height - 0.012;
  calyx.name = 'Glass calyx';
  plant.add(calyx);

  const basePhase = flowerSeed * .67 + .4;
  const basalSprays = [
    { offset: 0, angle: basePhase, scale: 1, height: Math.min(.62, height * .36) },
    { offset: .22, angle: basePhase + .45, scale: .79, height: Math.min(.49, height * .28) },
    { offset: .25, angle: basePhase + 2.74, scale: .83, height: Math.min(.45, height * .26) },
  ];
  basalSprays.forEach((spray, index) => {
    const basal = own(createBasalFoliage({ seed: flowerSeed + 193 + index * 41,
      height: spray.height, scale: spray.scale }));
    basal.group.position.set(Math.cos(spray.angle) * spray.offset, 0, Math.sin(spray.angle) * spray.offset);
    basal.group.rotation.y = spray.angle;
    group.add(basal.group);
  });

  const coreMaterial = own(new THREE.MeshPhysicalMaterial({
    color: 0xffe8bb, emissive: 0xffc873, emissiveIntensity: 0.75,
    roughness: 0.25, metalness: 0.13, clearcoat: 0.7,
  }));
  const core = new THREE.Mesh(own(new THREE.SphereGeometry(0.105, 16, 12)), coreMaterial);
  core.position.y = 0.08;
  core.scale.y = 0.7;
  core.name = 'Warm luminous heart';
  blossom.add(core);
  const stamenMaterial = own(new THREE.MeshPhysicalMaterial({
    color: 0xffe6ba, roughness: 0.24, transmission: 0.22, thickness: 0.02,
    emissive: 0xffcc85, emissiveIntensity: 0.24, clearcoat: 0.8,
  }));
  const stamens = new THREE.InstancedMesh(own(new THREE.CylinderGeometry(0.004, 0.007, 1, 5)), stamenMaterial, 11);
  const anthers = new THREE.InstancedMesh(own(new THREE.SphereGeometry(1, 8, 6)), coreMaterial, 11);
  stamens.name = 'Eleven glass stamens';
  anthers.name = 'Eleven golden pollen tips';
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const center = new THREE.Vector3();
  const dimensions = new THREE.Vector3();
  for (let i = 0; i < 11; i++) {
    const angle = i * 2.39996323 + flowerSeed * 0.33;
    const radius = 0.035 + 0.062 * Math.sqrt(i / 10);
    const bottom = new THREE.Vector3(Math.cos(angle) * radius * 0.42, 0.075, Math.sin(angle) * radius * 0.42);
    const top = new THREE.Vector3(Math.cos(angle) * radius, 0.23 + 0.045 * Math.sin(i * 1.9), Math.sin(angle) * radius);
    const direction = top.clone().sub(bottom);
    quaternion.setFromUnitVectors(up, direction.clone().normalize());
    center.copy(top).add(bottom).multiplyScalar(0.5);
    dimensions.set(1, direction.length(), 1);
    matrix.compose(center, quaternion, dimensions);
    stamens.setMatrixAt(i, matrix);
    dimensions.set(0.017, 0.025, 0.017);
    matrix.compose(top, quaternion, dimensions);
    anthers.setMatrixAt(i, matrix);
  }
  blossom.add(stamens, anthers);

  let updateSpeciesAccent = () => {};
  if (fusionProfile) {
    // One center belongs to the new recipe. No complete parent flower or
    // unchanged parent disc is grafted into the unified crown.
    coreMaterial.color.setRGB(...fusionColorAt(fusionProfile, .42)).lerp(new THREE.Color('#ffe0b7'), .24);
    coreMaterial.emissive.copy(coreMaterial.color);
    coreMaterial.emissiveIntensity = .055;
    coreMaterial.metalness = 0; coreMaterial.transmission = .78;
    coreMaterial.thickness = .035; coreMaterial.ior = 1.38;
    coreMaterial.roughness = .14;
    stamens.scale.setScalar(.64); anthers.scale.setScalar(.64);
    const radius = fusionCenter.radius;
    if (fusionCenter.kind === 'cluster') {
      core.visible = false; stamens.visible = false; anthers.visible = false;
      const florets = petals.filter((petal, index) => petals.findIndex(other => other.floret === petal.floret) === index);
      const centers = new THREE.InstancedMesh(own(new THREE.SphereGeometry(1, 10, 7)), coreMaterial, florets.length);
      centers.name = 'Fusion shared floret hearts'; blossom.add(centers);
      updateSpeciesAccent = value => {
        const spread = .76 + .24 * smooth(value);
        florets.forEach((petal, index) => {
          center.fromArray(petal.anchor).multiplyScalar(spread).addScaledVector(new THREE.Vector3().fromArray(petal.basis[1]), .025);
          dimensions.set(radius, radius * .64, radius); quaternion.identity();
          matrix.compose(center, quaternion, dimensions); centers.setMatrixAt(index, matrix);
        });
        centers.instanceMatrix.needsUpdate = true;
      };
    } else {
      const seeds = fusionCenter.kind === 'disc'
        ? new THREE.InstancedMesh(own(new THREE.SphereGeometry(1, 8, 6)), coreMaterial, 24) : null;
      if (seeds) {
        seeds.name = 'Fusion small spiral seed heart'; blossom.add(seeds);
        stamens.visible = false; anthers.visible = false;
        for (let i = 0; i < 24; i++) {
          const r = radius * .83 * Math.sqrt((i + .5) / 24), angle = i * 2.39996323;
          center.set(Math.cos(angle) * r, .082 + .052 * Math.sqrt(1 - (r / radius) ** 2), Math.sin(angle) * r);
          dimensions.set(.013, .010, .013); quaternion.identity();
          matrix.compose(center, quaternion, dimensions); seeds.setMatrixAt(i, matrix);
        }
      }
      updateSpeciesAccent = value => {
        const spread = .42 + .58 * smooth(value), s = radius / .105 * spread;
        core.scale.set(s, s * (seeds ? .40 : .65), s);
        if (seeds) seeds.scale.setScalar(spread);
      };
    }
  } else if (form === 'sunflower') {
    // A broad crystal seed disc is what distinguishes a sunflower from a
    // many-petalled bowl, including when all flowers share the same tint.
    stamens.visible = false; anthers.visible = false;
    const discGroup = new THREE.Group();
    discGroup.name = 'Sunflower crystal seed disc';
    const discMaterial = own(new THREE.MeshPhysicalMaterial({
      color: '#e6bd9b', roughness: .24, metalness: 0, transmission: .68,
      thickness: .10, ior: 1.46, clearcoat: .8, envMapIntensity: 1.0,
      attenuationColor: new THREE.Color('#e9b68d'), attenuationDistance: .8,
      emissive: '#e5b176', emissiveIntensity: .065,
    }));
    const disc = new THREE.Mesh(own(new THREE.SphereGeometry(.36, 24, 12)), discMaterial);
    disc.scale.y = .30; disc.position.y = .11;
    discGroup.add(disc);
    const seedMaterial = own(discMaterial.clone());
    seedMaterial.transmission = .35; seedMaterial.roughness = .3;
    const seeds = new THREE.InstancedMesh(own(new THREE.SphereGeometry(1, 6, 4)), seedMaterial, 64);
    seeds.name = 'Sunflower spiral glass seeds';
    for (let i = 0; i < 64; i++) {
      const radius = .325 * Math.sqrt((i + .5) / 64), angle = i * 2.399963;
      center.set(Math.cos(angle) * radius, .115 + .109 * Math.sqrt(1 - (radius / .36) ** 2), Math.sin(angle) * radius);
      dimensions.set(.021, .012, .021); quaternion.identity();
      matrix.compose(center, quaternion, dimensions); seeds.setMatrixAt(i, matrix);
    }
    discGroup.add(seeds); blossom.add(discGroup);
    updateSpeciesAccent = value => discGroup.scale.setScalar(.36 + .64 * smooth(value));
  } else if (form === 'hydrangea') {
    core.visible = false; stamens.visible = false; anthers.visible = false;
    const florets = petals.filter((petal, index) => petal.species === 'hydrangea'
      && petals.findIndex(other => other.floret === petal.floret) === index);
    const centers = new THREE.InstancedMesh(own(new THREE.SphereGeometry(1, 8, 6)), coreMaterial, florets.length);
    centers.name = 'Hydrangea twelve warm floret hearts';
    blossom.add(centers);
    updateSpeciesAccent = value => {
      const spread = .74 + .26 * smooth(value);
      florets.forEach((petal, index) => {
        center.fromArray(petal.anchor).multiplyScalar(spread).addScaledVector(new THREE.Vector3().fromArray(petal.basis[1]), .04);
        dimensions.set(.032, .032, .032); quaternion.identity();
        matrix.compose(center, quaternion, dimensions); centers.setMatrixAt(index, matrix);
      });
      centers.instanceMatrix.needsUpdate = true;
    };
  }

  const veinPaths = petals.map(petal => petal.grain.filter(grain => grain.primary).slice(0, petal.species === 'hydrangea' || petal.fusionRecipe?.cluster ? 2 : Infinity));
  const veinVertices = veinPaths.reduce((sum, paths) => sum + paths.length * 8 * 2, 0);
  const veinGeometry = own(new THREE.BufferGeometry());
  const veinAttribute = new THREE.BufferAttribute(new Float32Array(veinVertices * 3), 3);
  veinAttribute.setUsage(THREE.DynamicDrawUsage);
  veinGeometry.setAttribute('position', veinAttribute);
  const veinMaterial = own(new THREE.LineBasicMaterial({ color: 0xfff4e9, transparent: true, opacity: 0.13, depthWrite: false }));
  const veins = new THREE.LineSegments(veinGeometry, veinMaterial);
  veins.name = 'Fine glass surface grain';
  blossom.add(veins);

  let currentOpenness = -1;
  let selected = 0;
  let selectedTarget = 0;
  let disposed = false;
  function setOpenness(value) {
    if (disposed || !Number.isFinite(value)) return;
    value = clamp(value);
    if (Math.abs(value - currentOpenness) < 0.00001) return;
    currentOpenness = value;
    let veinIndex = 0;
    const updated = new Set();
    petals.forEach((petal, index) => {
      const sample = petal.fusion ? fusionPetalSampler(petal, value)
        : petal.species ? speciesPetalSampler(petal, value) : sampler(petal, value, formData);
      const { geometry, samples } = shells[index];
      const attribute = geometry.attributes.position;
      if (petal.fusion) {
        // The same compiled surface sample is shared by the front, back and
        // rolled shell edges, with no temporary vector allocations per vertex.
        const positions = attribute.array, offset = (shells[index].vertexOffset || 0) * 3;
        samples.forEach((p, vertex) => {
          p.fusionSample ||= sample.prepare(p.t, p.cross);
          sample.writePrepared(p.fusionSample, p.n, p.edge, positions, offset + vertex * 3);
        });
      } else samples.forEach((p, vertex) => attribute.setXYZ((shells[index].vertexOffset || 0) + vertex, ...sample.shell(p.t, p.cross, p.n, p.edge)));
      updated.add(geometry);
      for (const grain of veinPaths[index]) {
        const point = u => {
          const t = mix(grain.start, grain.end, u);
          const across = clamp(grain.cross * (0.48 + 0.52 * t) + grain.bend * Math.sin(Math.PI * t), -0.92, 0.92);
          return sample.shell(t, across, 0.525);
        };
        let previous = point(0);
        for (let segment = 1; segment <= 8; segment++) {
          const next = point(segment / 8);
          veinAttribute.setXYZ(veinIndex++, ...previous);
          veinAttribute.setXYZ(veinIndex++, ...next);
          previous = next;
        }
      }
    });
    updated.forEach(geometry => {
      geometry.attributes.position.needsUpdate = true;
      geometry.computeVertexNormals(); geometry.computeBoundingSphere(); geometry.computeBoundingBox();
    });
    updateSpeciesAccent(value);
    veinAttribute.needsUpdate = true;
    veinGeometry.computeBoundingSphere();
    blossom.userData.openness = value;
    blossom.userData.geometryRevision = (blossom.userData.geometryRevision || 0) + 1;
  }
  function setSelected(value) { selectedTarget = value ? 1 : 0; }
  function update(time = 0, delta = 1 / 60) {
    if (disposed) return;
    time = Number.isFinite(time) ? time : 0;
    delta = Number.isFinite(delta) ? clamp(delta, 0, 0.1) : 1 / 60;
    selected = mix(selected, selectedTarget, 1 - Math.exp(-delta * 7));
    const sway = 1 - selected * 0.55;
    plant.rotation.z = Math.sin(time * 0.72 + flowerSeed * 1.7) * 0.012 * sway;
    plant.rotation.x = Math.sin(time * 0.56 + flowerSeed * 0.8) * 0.008 * sway;
    coreMaterial.emissiveIntensity = fusionProfile ? .055 + selected * .04 + .008 * Math.sin(time * 1.15 + flowerSeed)
      : 0.75 + selected * 0.55 + 0.045 * Math.sin(time * 1.15 + flowerSeed);
    for (const material of new Set([...petalMaterials, ...secondaryMaterials])) material.emissiveIntensity = fusionProfile ? .075 + selected * .035 : 0.012 + selected * 0.025;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    resources.forEach(resource => resource.dispose());
    resources.clear();
    group.removeFromParent();
  }
  setOpenness(Number.isFinite(openness) ? openness : 0.75);
  group.userData.petalCount = petals.length;
  group.userData.ringCounts = [0, 1, 2].map(ring => petals.filter(petal => petal.ring === ring).length);
  group.userData.species = fusionProfile ? 'fusion' : form;
  group.userData.secondForm = fusionProfile ? fusionProfile.baseForms[1] : null;
  group.userData.silhouette = fusionProfile ? fusionCenter.recipe : MEMORY_SPECIES.find(item => item.id === form)?.silhouette || 'sculpted-bowl';
  if (fusionProfile) group.userData.fusion = fusionProfile;
  blossom.userData.species = fusionProfile ? 'fusion' : form;
  blossom.userData.floretCount = fusionProfile ? fusionCenter.kind === 'cluster' ? new Set(petals.map(petal => petal.floret)).size : 1
    : form === 'hydrangea' ? 12 : 1;
  return { group, blossom, setOpenness, setSelected, update, dispose };
}
