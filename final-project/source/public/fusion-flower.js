// Version-two fusion is one botanical recipe, never two complete flowers.
// Pure numeric module: the existing factory supplies the closed glass shells.
const TAU = Math.PI * 2;
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = v => { v = clamp(v); return v * v * (3 - 2 * v); };
const normalize = v => { const d = Math.hypot(...v) || 1; return v.map(c => c / d); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const FORMS = new Set(['cherry', 'hydrangea', 'sunflower', 'tulip', 'waterlily']);
const COLOR_IDS = { peach: '#ffd1ba', lilac: '#dec1f4', blue: '#bde6f9', 'ice-blue': '#bde6f9', champagne: '#f2dfad' };
const asForm = value => FORMS.has(value) ? value : value === 'tall' ? 'tulip' : 'waterlily';
const asHex = value => COLOR_IDS[value] || (typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : null);

// Each pair owns its proportions and topology. Repeated species get a refined
// new cultivar; their original, non-fusion geometry remains in spatial-species.
const recipe = (name, counts, reach, rise, width, power, cup, curl, notch, center, extra = {}) =>
  Object.freeze({ name, counts: Object.freeze([...counts]), reach, rise, width, power, cup, curl, notch, center, ...extra });
export const FUSION_RECIPES = Object.freeze({
  'cherry|cherry': recipe('double-notched-blossom', [5, 5], .95, .17, .40, .48, .09, .035, .095, .08),
  'cherry|hydrangea': recipe('five-petal-crystal-cluster', [1, 6], .265, .065, .145, .49, .09, .02, .065, .028,
    { cluster: true, floretPetals: 5, clusterRadius: .36 }),
  'cherry|sunflower': recipe('notched-radiant-rosette', [10, 5], 1.02, .19, .24, .64, .10, .04, .055, .17),
  'cherry|tulip': recipe('notched-glass-chalice', [5, 5], .72, .62, .37, .43, .17, .035, .06, .08),
  'cherry|waterlily': recipe('notched-water-rosette', [7, 5, 3], .99, .29, .32, .59, .13, .105, .065, .09),
  'hydrangea|hydrangea': recipe('rounded-crystal-corymb', [1, 5, 4], .235, .075, .125, .50, .08, .025, 0, .027,
    { cluster: true, floretPetals: 4, clusterRadius: .40 }),
  'hydrangea|sunflower': recipe('radiant-floret-corymb', [1, 6], .285, .08, .090, .73, .09, .035, 0, .043,
    { cluster: true, floretPetals: 6, clusterRadius: .35, disc: true }),
  'hydrangea|tulip': recipe('cupped-crystal-corymb', [1, 4], .185, .285, .137, .43, .16, .02, 0, .03,
    { cluster: true, floretPetals: 6, clusterRadius: .35 }),
  'hydrangea|waterlily': recipe('starry-water-corymb', [1, 6], .285, .125, .115, .73, .12, .065, 0, .03,
    { cluster: true, floretPetals: 5, clusterRadius: .36 }),
  'sunflower|sunflower': recipe('cupped-solar-rosette', [13, 9], 1.08, .16, .155, .76, .10, .035, 0, .235, { disc: true }),
  'sunflower|tulip': recipe('radiant-rounded-chalice', [9, 6], .95, .43, .295, .51, .17, .055, 0, .17, { disc: true }),
  'sunflower|waterlily': recipe('radiant-water-rosette', [11, 7, 5], 1.08, .24, .235, .73, .12, .11, 0, .185, { disc: true }),
  'tulip|tulip': recipe('double-glass-chalice', [4, 4], .65, .81, .375, .42, .19, .025, 0, .075),
  'tulip|waterlily': recipe('cupped-water-chalice', [6, 5, 3], .85, .60, .315, .56, .17, .10, 0, .085),
  'waterlily|waterlily': recipe('rolled-water-rosette', [9, 7, 5], 1.045, .31, .25, .73, .13, .145, 0, .095),
});

export function canonicalFusionProfile(input, { form = 'waterlily', secondForm = null, color = 'lilac', secondaryColor = null } = {}) {
  if (!input && !secondForm) return null;
  const value = input && typeof input === 'object' ? input : {};
  const fallback = [asForm(form), asForm(secondForm || form)];
  const forms = Array.isArray(value.baseForms) && value.baseForms.length === 2
    ? value.baseForms.map((item, i) => FORMS.has(item) ? item : fallback[i]) : fallback;
  const proposed = Array.isArray(value.palette) ? value.palette.map(asHex).filter(Boolean) : [];
  const palette = [...new Set(proposed.length ? proposed : [asHex(color) || COLOR_IDS.lilac, asHex(secondaryColor) || asHex(color) || COLOR_IDS.lilac])].sort();
  const profile = { version: 2, baseForms: forms.sort(),
    sourceCount: Math.max(2, Number.isFinite(value.sourceCount) ? Math.floor(value.sourceCount) : 2),
    depth: Math.max(1, Number.isFinite(value.depth) ? Math.floor(value.depth) : 1), palette };
  if (typeof value.foundationId === 'string' && value.foundationId) profile.foundationId = value.foundationId;
  Object.freeze(profile.baseForms); Object.freeze(profile.palette);
  return Object.freeze(profile);
}

export const fusionRecipe = profile => FUSION_RECIPES[profile.baseForms.join('|')];
const refinement = profile => .028 * Math.tanh(Math.log2(Math.max(2, profile.sourceCount) / 2) / 3);
const colorCache = new WeakMap();
const linearChannel = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
function hueColor(hex) {
  const rgb = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const high = Math.max(...rgb), low = Math.min(...rgb), d = high - low, light = (high + low) / 2;
  let hue = 0;
  if (d) {
    hue = high === rgb[0] ? (rgb[1] - rgb[2]) / d + (rgb[1] < rgb[2] ? 6 : 0)
      : high === rgb[1] ? (rgb[2] - rgb[0]) / d + 2 : (rgb[0] - rgb[1]) / d + 4;
    hue /= 6;
  }
  return { rgb, hue, saturation: d ? d / (1 - Math.abs(2 * light - 1)) : 0, light };
}
function hueRgb(hue, saturation, light) {
  const a = saturation * Math.min(light, 1 - light);
  return [0, 8, 4].map(offset => {
    const k = (offset + ((hue % 1 + 1) % 1) * 12) % 12;
    return light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  });
}
// A shared crown-space color field, rather than assigning a hue to each petal.
// Hue interpolation preserves the source pigments through the middle instead
// of averaging complementary linear RGB into grey. Source endpoints are exact.
export function fusionColorAt(profile, t, ring = 0, spatial = null) {
  let stops = colorCache.get(profile);
  if (!stops) {
    stops = profile.palette.map(hueColor);
    colorCache.set(profile, stops);
  }
  const radius = fusionRecipe(profile).cluster ? .66 : fusionRecipe(profile).reach;
  const field = spatial ? clamp(.5 + (.82 * spatial[0] + .57 * spatial[1]) / (2 * radius)) : clamp(t);
  const position = smooth(field) * (stops.length - 1);
  const left = Math.floor(position), right = Math.min(stops.length - 1, left + 1);
  const a = stops[left], b = stops[right], fraction = position - left;
  if (fraction < 1e-10) return a.rgb.map(linearChannel);
  let hueDelta = ((b.hue - a.hue + 1.5) % 1) - .5;
  // Warm peach/champagne and blue sit almost opposite on the hue wheel. Their
  // clear-glass bridge goes through lilac/rose, rather than an olive-green wash.
  if (Math.abs(hueDelta) > .38) hueDelta += hueDelta < 0 ? 1 : -1;
  const saturation = mix(a.saturation, b.saturation, fraction);
  const light = mix(a.light, b.light, fraction) - .07 * Math.sin(fraction * Math.PI);
  return hueRgb(a.hue + hueDelta * fraction, saturation, light).map(linearChannel);
}

export function makeFusionPetals(profile, seed, detail, palettes) {
  const r = fusionRecipe(profile), petals = [], phase = .19 + .085 * Math.sin(seed * .71);
  const add = (layer, ring, index, extra = {}) => {
    const petalSeed = seed + 23 * ring + petals.length * 5;
    petals.push({ layer, ring, seed: petalSeed, ...detail(petalSeed, ring),
      fusion: true, fusionRecipe: r, fusionRefinement: refinement(profile),
      angle: layer.phase + index / layer.count * TAU,
      reach: 1 + .025 * Math.sin(petalSeed * 1.71), height: 1 + .025 * Math.cos(petalSeed * 2.13),
      twist: .035 * Math.sin(petalSeed * 1.93), palette: palettes[0],
      resolution: r.cluster ? [20, 10] : [28, 12], ...extra });
  };
  if (r.cluster) {
    let floret = 0;
    r.counts.forEach((count, band) => {
      for (let i = 0; i < count; i++, floret++) {
        const y = band === 0 ? 1 : band === 1 ? .42 : -.18;
        const a = phase + i / count * TAU + band * .43, radial = Math.sqrt(1 - y * y);
        const normal = [Math.cos(a) * radial, y, Math.sin(a) * radial];
        const u = normalize(cross(Math.abs(normal[2]) < .9 ? [0, 0, 1] : [1, 0, 0], normal));
        const basis = [u, normal, cross(u, normal)];
        const layer = { count: r.floretPetals, phase: phase + floret * 2.39996323, root: 0, rootRadius: .015,
          delay: (band - 1) * -.035,
          bud: [.025, .24, r.width * .35, .025],
          half: [r.reach * .65, Math.max(.16, r.rise * 1.15), r.width * .86, .018],
          bloom: [r.reach, r.rise, r.width, .008] };
        for (let p = 0; p < r.floretPetals; p++) add(layer, band, p, { floret, basis,
          anchor: [normal[0] * r.clusterRadius, .24 + normal[1] * r.clusterRadius * .84, normal[2] * r.clusterRadius] });
      }
    });
  } else r.counts.forEach((count, ring) => {
    const radial = [1, .75, .51][ring], rise = r.rise + ring * .09;
    const layer = { count, phase: phase + ring * 2.39996323, root: ring * .035, rootRadius: .045 + ring * .009,
      delay: [.07, -.025, -.10][ring],
      bud: [.065 * radial, .91 - ring * .06, r.width * .29, .08],
      half: [r.reach * radial * .53, mix(.66, rise, .30), r.width * Math.sqrt(radial) * .83, .055],
      bloom: [r.reach * radial, rise, r.width * Math.sqrt(radial), .018] };
    for (let p = 0; p < count; p++) add(layer, ring, p);
  });
  return petals;
}

// Cache only the opening-independent surface factors. Every animation frame
// still evaluates the exact recipe, including folds, rolled tips and thickness;
// no frame quantization or morph approximation is introduced.
const fusionSurfaceCache = new WeakMap();
export function fusionPetalSampler(petal, openness) {
  const { layer, seed, fusionRecipe: r } = petal;
  const opening = clamp(openness + layer.delay * Math.sin(openness * Math.PI));
  const first = opening < .5, from = first ? layer.bud : layer.half, to = first ? layer.half : layer.bloom;
  const progress = smooth(first ? opening * 2 : (opening - .5) * 2);
  const reach = mix(from[0], to[0], progress), rise = mix(from[1], to[1], progress);
  const width = mix(from[2], to[2], progress), belly = mix(from[3], to[3], progress);
  const angle = petal.angle + petal.twist * opening, cosine = Math.cos(angle), sine = Math.sin(angle);
  const anchorScale = r.cluster ? .76 + .24 * smooth(opening) : 1;
  const curl = (r.curl + petal.fusionRefinement) * smooth((opening - .46) / .54);
  let cache = fusionSurfaceCache.get(petal);
  if (!cache) { cache = new Map(); fusionSurfaceCache.set(petal, cache); }
  function factors(t, across) {
    const silhouette = Math.max(0, Math.sin(Math.PI * t));
    const cup = across * across * silhouette;
    const edge = Math.abs(across) ** 4 * silhouette * t * t;
    let fold = 0;
    for (const line of petal.folds) {
      const center = line.cross * (.48 + .52 * t) + line.bend * Math.sin(Math.PI * t);
      fold += line.lift * Math.max(0, 1 - ((across - center) / line.width) ** 2) ** 2;
    }
    const notch = r.notch * smooth((t - .78) / .22) * Math.exp(-across * across * 26);
    const wave = Math.sin(t * 13.7 + seed * .61 + across * 2.5);
    return [layer.rootRadius - notch, t * petal.reach, silhouette, -cup * .045,
      layer.root + cup * (r.cup + petal.fusionRefinement * .35)
        + fold * silhouette * (r.cluster ? .20 : .38) + edge * wave * .022,
      petal.height * t, -petal.height * .10 * silhouette, t ** 5,
      petal.twist * t * t * (r.cluster ? .13 : .35) + edge * wave * .009,
      across * silhouette ** r.power * (.69 + .39 * t)];
  }
  function prepare(t, across) {
    let row = cache.get(t);
    if (!row) { row = new Map(); cache.set(t, row); }
    let sample = row.get(across);
    if (!sample) {
      const tipBlend = smooth((t - .79) / .21), rootBlend = 1 - smooth(t / .055);
      const bt = clamp(t, .022, .978), ba = across * (1 - tipBlend);
      sample = { factors: [factors(t, across), factors(bt, ba - .01), factors(bt, ba + .01),
        factors(bt - .003, ba), factors(bt + .003, ba)],
        thickness: (.004 + .037 * smooth(Math.min(1, t * 2.8)) + .014 * Math.sin(Math.PI * t) - .008 * t ** 6)
          * (1 - petal.ring * .085) * (r.cluster ? .60 : 1),
        edgeAcross: across * (1 - tipBlend), edgeAlong: tipBlend - rootBlend,
        value: NaN, coordinates: new Float64Array(12) };
      row.set(across, sample);
    }
    return sample;
  }
  // Evaluate one surface point in its local petal frame. Rotating the final
  // point once is equivalent to rotating all five finite-difference samples.
  function point(f, target, offset) {
    target[offset] = f[0] + f[1] * reach + f[2] * belly + f[3] * opening;
    target[offset + 1] = f[4] + f[5] * rise + f[6] * rise * opening + f[7] * curl;
    target[offset + 2] = f[8] + f[9] * width;
  }
  const scratch = new Float64Array(15);
  function evaluate(sample) {
    if (sample.value === openness) return sample.coordinates;
    sample.value = openness;
    for (let i = 0; i < 5; i++) point(sample.factors[i], scratch, i * 3);
    let ax = scratch[6] - scratch[3], ay = scratch[7] - scratch[4], az = scratch[8] - scratch[5];
    let bx = scratch[12] - scratch[9], by = scratch[13] - scratch[10], bz = scratch[14] - scratch[11];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const an = Math.hypot(ax, ay, az) || 1, bn = Math.hypot(bx, by, bz) || 1, nn = Math.hypot(nx, ny, nz) || 1;
    const v = sample.coordinates;
    v[0] = scratch[0]; v[1] = scratch[1]; v[2] = scratch[2];
    v[3] = nx / nn; v[4] = ny / nn; v[5] = nz / nn;
    v[6] = ax / an; v[7] = ay / an; v[8] = az / an;
    v[9] = bx / bn; v[10] = by / bn; v[11] = bz / bn;
    return v;
  }
  function writePrepared(sample, normalOffset, edgeOffset, target, offset = 0) {
    const v = evaluate(sample), thickness = sample.thickness;
    const normal = thickness * normalOffset, across = thickness * edgeOffset * sample.edgeAcross;
    const along = thickness * edgeOffset * sample.edgeAlong;
    const x = v[0] + normal * v[3] + across * v[6] + along * v[9];
    const y = v[1] + normal * v[4] + across * v[7] + along * v[10];
    const z = v[2] + normal * v[5] + across * v[8] + along * v[11];
    const rx = x * cosine - z * sine, rz = x * sine + z * cosine;
    if (!petal.basis) { target[offset] = rx; target[offset + 1] = y; target[offset + 2] = rz; }
    else for (let axis = 0; axis < 3; axis++) target[offset + axis] = petal.anchor[axis] * anchorScale
      + rx * petal.basis[0][axis] + y * petal.basis[1][axis] + rz * petal.basis[2][axis];
  }
  return { prepare, writePrepared, shell(t, across, normalOffset = .5, edgeOffset = 0) {
    const result = [0, 0, 0]; writePrepared(prepare(t, across), normalOffset, edgeOffset, result); return result;
  } };
}

export function fusionCenterProfile(profile) {
  const r = fusionRecipe(profile);
  return { kind: r.cluster ? 'cluster' : r.disc ? 'disc' : 'heart', radius: r.center, recipe: r.name };
}
