// Species describe silhouette and opening rhythm. The flower factory wraps
// these surfaces in the same rounded, thick glass shell as the original petals.
const TAU = Math.PI * 2;
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = v => v * v * (3 - 2 * v);

export const MEMORY_SPECIES = Object.freeze([
  { id: 'sunflower', name: 'Sunflower', silhouette: 'radiating-disc', petals: 28 },
  { id: 'waterlily', name: 'Water lily', silhouette: 'layered-bowl', petals: 21 },
  { id: 'tulip', name: 'Tulip', silhouette: 'upright-cup', petals: 6 },
  { id: 'cherry', name: 'Cherry blossom', silhouette: 'five-notched-petals', petals: 5 },
  { id: 'hydrangea', name: 'Hydrangea', silhouette: 'spherical-floret-cluster', petals: 48 },
]);

const LAYERS = {
  sunflower: [
    { count: 18, phase: .12, root: .015, rootRadius: .23, delay: .07,
      bud: [.09, .78, .055, .06], half: [.64, .40, .10, .03], bloom: [1.02, .045, .115, .005] },
    { count: 10, phase: .29, root: .045, rootRadius: .20, delay: -.09,
      bud: [.07, .72, .045, .045], half: [.48, .36, .095, .03], bloom: [.80, .09, .11, .005] },
  ],
  waterlily: [
    { count: 9, phase: .22, root: 0, rootRadius: .045, delay: .11,
      bud: [.08, .98, .11, .11], half: [.60, .61, .20, .06], bloom: [1.07, .19, .235, -.025] },
    { count: 7, phase: .59, root: .055, rootRadius: .05, delay: -.025,
      bud: [.06, .94, .10, .09], half: [.40, .69, .18, .055], bloom: [.82, .40, .215, -.025] },
    { count: 5, phase: .14, root: .105, rootRadius: .045, delay: -.16,
      bud: [.04, .82, .08, .065], half: [.24, .63, .13, .04], bloom: [.53, .53, .15, -.01] },
  ],
  tulip: [
    { count: 3, phase: .18, root: 0, rootRadius: .035, delay: .04,
      bud: [.065, 1.03, .27, .12], half: [.31, .99, .34, .10], bloom: [.59, .82, .43, .055] },
    { count: 3, phase: Math.PI / 3 + .18, root: .02, rootRadius: .035, delay: -.08,
      bud: [.055, 1.00, .24, .11], half: [.25, 1.00, .31, .09], bloom: [.47, .88, .39, .035] },
  ],
  cherry: [
    { count: 5, phase: -.22, root: .015, rootRadius: .05, delay: 0,
      bud: [.065, .76, .15, .07], half: [.55, .33, .35, .04], bloom: [.98, .065, .47, -.015] },
  ],
};

const normalize = v => { const length = Math.hypot(...v) || 1; return v.map(x => x / length); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function makeSpeciesPetals(species, seed, detail, palettes) {
  if (!MEMORY_SPECIES.some(item => item.id === species)) return null;
  const petals = [];
  const add = (layer, ring, index, extra = {}) => {
    const petalSeed = seed + 19 * ring + petals.length * 3;
    petals.push({ layer, ring, seed: petalSeed, ...detail(petalSeed, ring),
      species, angle: layer.phase + index / layer.count * TAU,
      reach: 1 + .045 * Math.sin(petalSeed * 2.37), height: 1 + .035 * Math.cos(petalSeed * 1.71),
      twist: .04 * Math.sin(petalSeed * 3.1), palette: palettes[(index + ring) % palettes.length],
      resolution: species === 'hydrangea' ? [14, 6] : species === 'tulip' || species === 'cherry' ? [28, 12] : [20, 10],
      ...extra,
    });
  };
  if (species === 'hydrangea') {
    const normals = [[0, 1, 0]];
    for (const [count, y, phase] of [[5, .57, .23], [6, -.12, .64]]) {
      for (let i = 0; i < count; i++) {
        const angle = phase + i / count * TAU, radius = Math.sqrt(1 - y * y);
        normals.push([Math.cos(angle) * radius, y, Math.sin(angle) * radius]);
      }
    }
    normals.forEach((normal, floret) => {
      const u = normalize(cross(Math.abs(normal[2]) < .9 ? [0, 0, 1] : [1, 0, 0], normal));
      const v = cross(u, normal);
      const layer = { count: 4, phase: .3 + floret * .41, root: 0, rootRadius: .012,
        delay: (floret % 4 - 1.5) * .055,
        bud: [.035, .21, .045, .018], half: [.15, .14, .085, .012], bloom: [.265, .045, .125, .005] };
      for (let petal = 0; petal < 4; petal++) add(layer, floret % 3, petal, {
        floret, basis: [u, normal, v], anchor: [normal[0] * .52, .30 + normal[1] * .48, normal[2] * .52],
      });
    });
  } else {
    LAYERS[species].forEach((layer, ring) => {
      for (let index = 0; index < layer.count; index++) add(layer, ring, index);
    });
  }
  return petals;
}

export function speciesPetalSampler(petal, openness) {
  const { layer, seed, species } = petal;
  const opening = clamp(openness + layer.delay * Math.sin(openness * Math.PI));
  const first = opening < .5;
  const from = first ? layer.bud : layer.half, to = first ? layer.half : layer.bloom;
  const progress = first ? opening * 2 : (opening - .5) * 2;
  const [reach, rise, width, belly] = from.map((v, i) => mix(v, to[i], progress));
  const angle = petal.angle + petal.twist * opening, cosine = Math.cos(angle), sine = Math.sin(angle);
  const rootRadius = layer.rootRadius;
  const shapePower = species === 'waterlily' ? .85 : species === 'sunflower' ? .82 : species === 'tulip' ? .46 : .57;
  const anchorScale = species === 'hydrangea' ? .74 + .26 * smooth(opening) : 1;
  function surface(t, across) {
    const silhouette = Math.max(0, Math.sin(Math.PI * t));
    const widthAtT = width * silhouette ** shapePower * (.63 + .49 * t);
    const cup = across * across * silhouette;
    const ripple = Math.sin(t * 10.5 + seed * .78 + across * 1.75) * silhouette;
    let fold = 0;
    for (const detail of petal.folds) {
      const center = detail.cross * (.48 + .52 * t) + detail.bend * Math.sin(Math.PI * t);
      const distance = (across - center) / detail.width;
      fold += detail.lift * Math.max(0, 1 - distance * distance) ** 2;
    }
    const relief = fold * silhouette * (.35 + .65 * t) * (species === 'hydrangea' ? .24 : .58);
    const rim = Math.abs(across) ** 4 * silhouette * t * t;
    const edgeWave = rim * Math.sin(t * 14.6 + seed * .66 + across * 2.8);
    const notch = species === 'cherry' ? .14 * smooth(clamp((t - .78) / .22)) * Math.exp(-across * across * 28) : 0;
    const curl = species === 'waterlily' ? .13 * smooth(clamp((opening - .48) / .52)) * t ** 5 : 0;
    const local = [
      rootRadius + t * reach * petal.reach + belly * silhouette - cup * .035 * opening
        + ripple * .006 + edgeWave * .018 - notch,
      layer.root + rise * petal.height * (t - .10 * opening * silhouette)
        + cup * (species === 'tulip' ? .18 : .055 + .07 * opening)
        + relief + edgeWave * .027 + curl,
      across * widthAtT + petal.twist * t * t * (species === 'hydrangea' ? .12 : .4),
    ];
    const rotated = [local[0] * cosine - local[2] * sine, local[1], local[0] * sine + local[2] * cosine];
    if (!petal.basis) return rotated;
    return [0, 1, 2].map(axis => petal.anchor[axis] * anchorScale
      + rotated[0] * petal.basis[0][axis] + rotated[1] * petal.basis[1][axis] + rotated[2] * petal.basis[2][axis]);
  }
  function basisAt(t, across) {
    const a0 = surface(t, across - .01), a1 = surface(t, across + .01);
    const b0 = surface(t - .003, across), b1 = surface(t + .003, across);
    const a = a1.map((v, i) => v - a0[i]), b = b1.map((v, i) => v - b0[i]);
    return { normal: normalize(cross(a, b)), across: normalize(a), along: normalize(b) };
  }
  return { shell(t, across, normalOffset = .5, edgeOffset = 0) {
    const center = surface(t, across), tipBlend = smooth(clamp((t - .79) / .21));
    const basis = basisAt(clamp(t, .022, .978), across * (1 - tipBlend));
    const size = species === 'hydrangea' ? .48 : 1;
    const thickness = (.004 + .037 * smooth(Math.min(1, t * 2.8)) + .014 * Math.sin(Math.PI * t) - .008 * t ** 6)
      * (1 - petal.ring * .10) * size;
    const rootBlend = 1 - smooth(clamp(t / .055));
    const outer = basis.across.map((v, i) => mix(v * across, basis.along[i], tipBlend) - basis.along[i] * rootBlend);
    return center.map((v, i) => v + thickness * (basis.normal[i] * normalOffset + outer[i] * edgeOffset));
  } };
}
