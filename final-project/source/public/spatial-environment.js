import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createBasalFoliage } from './spatial-botany.js?v=bcbd878f2df5';

export const GARDEN_FOG_COLOR = '#9b839e';

function retainNearLeafVolumes(geometry) {
  const positions = geometry.attributes.position;
  const source = geometry.index;
  if (!source) return;
  const parent = Int32Array.from({ length: positions.count }, (_, i) => i);
  const find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const join = (a, b) => { parent[find(a)] = find(b); };
  const welded = new Map();
  for (let i = 0; i < positions.count; i++) {
    const key = [positions.getX(i), positions.getY(i), positions.getZ(i)].map(v => v.toFixed(5)).join(',');
    if (welded.has(key)) join(i, welded.get(key)); else welded.set(key, i);
  }
  for (let i = 0; i < source.count; i += 3) {
    join(source.getX(i), source.getX(i + 1)); join(source.getX(i), source.getX(i + 2));
  }
  const centers = new Map();
  for (let i = 0; i < positions.count; i++) {
    const id = find(i), entry = centers.get(id) ?? { z: 0, count: 0 };
    entry.z += positions.getZ(i); entry.count++; centers.set(id, entry);
  }
  const indices = [], distantIndices = [];
  for (let i = 0; i < source.count; i += 3) {
    const center = centers.get(find(source.getX(i)));
    const target = center.z / center.count > 2.5 ? indices : distantIndices;
    target.push(source.getX(i), source.getX(i + 1), source.getX(i + 2));
  }
  // Retain whole closed leaves, including their undersides and rounded walls.
  geometry.setIndex(indices);
  return distantIndices;
}

// A real surrounding sky, kept separate from the flowers' reflection setup.
export function createGardenAtmosphere(scene) {
  // Connected, low planting inside the garden, independent of memory count.
  // Bake the rooted clumps into two meshes so density does not add a draw call
  // per leaf. Their rounded geometry stays convincing while the camera rises.
  const understory = new THREE.Group();
  understory.name = 'Continuous low pink-jade planting';
  scene.add(understory);
  const understoryMaterials = [];
  let plantingCount = 0;
  let disposed = false;
  let plantingGround = [];
  let plantingLeafSurface = {};
  const plantingRay = new THREE.Raycaster();
  const geometry = new THREE.SphereGeometry(42, 40, 24);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uUpper: { value: new THREE.Color('#66536f') },
      uHorizon: { value: new THREE.Color(GARDEN_FOG_COLOR) },
      uWarm: { value: new THREE.Color('#ffe0ca') },
      uGlowDirection: { value: new THREE.Vector3(-.40, .74, -.60).normalize() },
    },
    vertexShader: `varying vec3 vDirection;
      void main(){vDirection=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `varying vec3 vDirection;
      uniform vec3 uUpper,uHorizon,uWarm,uGlowDirection;
      void main(){
        vec3 d=normalize(vDirection);
        // Below the horizon, match the scene's fully fogged ground exactly.
        // The clearing then disappears into atmosphere, without a stage edge.
        vec3 c=mix(uHorizon,uUpper,smoothstep(0.0,.65,d.y));
        float glow=pow(max(0.0,dot(d,uGlowDirection)),7.0);
        c=mix(c,uWarm,glow*.58);
        gl_FragColor=vec4(c,1.0);
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const sky = new THREE.Mesh(geometry, material);
  sky.name = 'Soft peach light beyond the garden';
  sky.renderOrder = -1000;
  sky.raycast = () => {};
  scene.add(sky);
  // Reuse only the original image's soft upper/central woodland atmosphere.
  // Close flowers and leaves remain real geometry, with no photographic props.
  const distantTexture = new THREE.TextureLoader().load('assets/garden-distance.jpg');
  distantTexture.colorSpace = THREE.SRGBColorSpace;
  const distantGeometry = new THREE.BufferGeometry();
  const distantVertices = [], distantUvs = [], distantIndices = [];
  const steps = 48, centerAngle = Math.PI + .56, arc = 3.8;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, angle = centerAngle + (t - .5) * arc;
    for (const height of [-9, 12]) {
      distantVertices.push(Math.sin(angle) * 23, height, Math.cos(angle) * 23);
      distantUvs.push(t, height === -9 ? 0 : 1);
    }
    if (i < steps) {
      const a = i * 2;
      distantIndices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  distantGeometry.setAttribute('position', new THREE.Float32BufferAttribute(distantVertices, 3));
  distantGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(distantUvs, 2));
  distantGeometry.setIndex(distantIndices);
  const distantMaterial = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: distantTexture }, uOpacity: { value: .58 } },
    vertexShader: `varying vec2 vUv;varying float vHeight;void main(){vUv=uv;vHeight=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `varying vec2 vUv;varying float vHeight;uniform sampler2D uMap;uniform float uOpacity;
      void main(){
        vec2 p=vec2(.14+vUv.x*.70,.45+vUv.y*.53);
        vec3 c=texture2D(uMap,p).rgb*.36;
        c+=(texture2D(uMap,p+vec2(.018,0.0)).rgb+texture2D(uMap,p-vec2(.018,0.0)).rgb)*.16;
        c+=(texture2D(uMap,p+vec2(0.0,.023)).rgb+texture2D(uMap,p-vec2(0.0,.023)).rgb)*.16;
        float edge=smoothstep(0.0,.16,vUv.x)*smoothstep(0.0,.16,1.0-vUv.x);
        edge*=smoothstep(0.0,.32,vUv.y)*smoothstep(0.0,.25,1.0-vUv.y);
        edge*=smoothstep(.25,4.0,vHeight);
        gl_FragColor=vec4(c,edge*uOpacity);
      }`,
    side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false,
  });
  const distantWoodland = new THREE.Mesh(distantGeometry, distantMaterial);
  distantWoodland.name = 'Original garden distant woodland atmosphere';
  distantWoodland.raycast = () => {};
  distantWoodland.renderOrder = -950;
  scene.add(distantWoodland);
  const botanicalTexture = new THREE.TextureLoader().load('assets/botanical-distance-v1.png');
  botanicalTexture.colorSpace = THREE.SRGBColorSpace;
  const botanicalGeometry = new THREE.PlaneGeometry(1, 1);
  const botanicalLayers = [
    { x: -5, z: -6.3, height: 4.2, tint: '#c5b7d0', opacity: .92, lilac: .46 },
    { x: .7, z: -9, height: 4, tint: '#b5acd1', opacity: .76, lilac: .50, flip: true },
    { x: 5.7, z: -5.7, height: 3.9, tint: '#d0bdd0', opacity: .92, lilac: .36, flip: true },
    { x: 6.5, z: 1.2, height: 3, tint: '#b5a7c4', opacity: .88, lilac: .28 },
    { x: 7, z: 4.2, height: 2.4, tint: '#a79bb8', opacity: .94, lilac: .28, flip: true },
    { x: 7.3, z: -2.7, height: 2.75, tint: '#b7a5c0', opacity: .94, lilac: .32, flip: true },
    { x: -5, z: 1.5, height: 3.4, tint: '#b2a3c7', opacity: .64, lilac: .52 },
  ].map(settings => {
    const botanicalMaterial = new THREE.MeshBasicMaterial({
      map: botanicalTexture, color: settings.tint, transparent: true,
      opacity: settings.opacity, alphaTest: .015, depthWrite: false,
      side: THREE.DoubleSide, fog: true,
    });
    botanicalMaterial.onBeforeCompile = shader => {
      shader.uniforms.uLilacMix = { value: settings.lilac };
      shader.fragmentShader = 'uniform float uLilacMix;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float botanicalLuma=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
        vec3 duskLight=botanicalLuma*vec3(1.15,.76,1.23);
        diffuseColor.rgb=mix(diffuseColor.rgb,duskLight,uLilacMix);
        diffuseColor.a*=smoothstep(.02,.28,vMapUv.y);`);
    };
    const mesh = new THREE.Mesh(botanicalGeometry, botanicalMaterial);
    mesh.name = 'Soft distant botanical layer';
    mesh.position.set(settings.x, settings.height * .5 + .20, settings.z);
    mesh.scale.set(settings.height * 1.5 * (settings.flip ? -1 : 1), settings.height, 1);
    mesh.renderOrder = -700;
    mesh.raycast = () => {};
    scene.add(mesh);
    const contact = createRootShadow();
    contact.name = 'Distant planting soft soil contact';
    contact.scale.set(settings.height * .85, settings.height * .42, 1);
    contact.visible = false;
    scene.add(contact);
    return { mesh, opacity: settings.opacity, contact, settings };
  });
  const hazeGeometry = new THREE.PlaneGeometry(1, 1);
  const haze = [
    { position: [-4.5, 1.6, -7], size: [12, 8], color: '#dda2c1', opacity: .32 },
    { position: [6, 1.3, -5.5], size: [9, 7], color: '#aca2d8', opacity: .22 },
  ].map(settings => {
    const hazeMaterial = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(settings.color) }, uOpacity: { value: settings.opacity } },
      vertexShader: `varying vec2 vUv;void main(){vUv=uv;vec4 p=modelViewMatrix*vec4(0.0,0.0,0.0,1.0);p.xy+=position.xy*vec2(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz));gl_Position=projectionMatrix*p;}`,
      fragmentShader: `varying vec2 vUv;uniform vec3 uColor;uniform float uOpacity;void main(){float r=length((vUv-.5)*2.0);float a=pow(max(0.0,1.0-r),2.5)*uOpacity;gl_FragColor=vec4(uColor,a);}`,
      transparent: true, depthWrite: false, fog: false,
    });
    const mesh = new THREE.Mesh(hazeGeometry, hazeMaterial);
    mesh.name = 'Distant feathered garden light';
    mesh.position.fromArray(settings.position);
    mesh.scale.set(...settings.size, 1);
    mesh.renderOrder = -900;
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    scene.add(mesh);
    return { mesh, opacity: settings.opacity };
  });
  // Cache the ground and shared vein textures; regenerate only after planting
  // or importing records. No geometry is rebuilt by the animation loop.
  function clearPlanting() {
    understory.children.slice().forEach(mesh => {
      mesh.geometry.dispose(); mesh.material.dispose(); mesh.removeFromParent();
    });
    understoryMaterials.length = 0;
    plantingCount = 0;
  }
  function rebuildPlanting(flowers = []) {
    if (disposed || !plantingGround.length) return;
    flowers = Array.isArray(flowers) ? flowers.filter(Boolean) : [];
    clearPlanting();
      const patches = [
        // Small drifts connect the flowers, rather than outlining a clearing.
        [-3.3, -2.5, 1.12, .49], [-2.2, -1.7, 1.04, .44], [-1.1, -2.5, 1.20, .53],
        [.1, -.2, 1.09, .48], [-1.1, .8, 1.13, .44], [-2.8, 1.4, 1.24, .51],
        [1.2, -2.5, 1.05, .52], [2.3, -1.5, .97, .43], [1.6, -.3, .82, .36],
        [1.0, 1.9, 1.15, .48], [2.4, 2.4, 1.20, .53], [.1, 3.2, 1.16, .48],
        [-1.5, 3.4, 1.13, .51], [-3.2, 3.0, 1.00, .47], [-3.7, -.4, .90, .42],
        // A deeper foreground bank conceals the lower stems without closing
        // the sightline to the glass crowns or the open ground used to orbit.
        [3.4, -3.2, 1.32, .66], [3.5, -1.9, 1.24, .57], [3.7, -.5, 1.17, .53],
        [3.7, .9, 1.26, .57], [3.7, 2.2, 1.34, .64], [3.8, 3.6, 1.38, .68],
        [4.9, -3.8, 1.48, .69], [5.0, -2.2, 1.42, .65], [5.1, -.7, 1.38, .61],
        [5.1, .9, 1.41, .63], [5.0, 2.6, 1.46, .68], [5.0, 4.2, 1.43, .66],
      ];
      // Overlapping sprays make each drift read as a planted bed, not a row
      // of isolated decorative objects. Keep an irregular outline and heights.
      const sprays = patches.flatMap(([x, z, scale, height], index) => {
        const angle = index * 2.399963;
        return [[x, z, scale, height],
          [x + Math.cos(angle) * .43, z + Math.sin(angle) * .43, scale * .86, height * .83],
          [x + Math.cos(angle + 2.4) * .48, z + Math.sin(angle + 2.4) * .48, scale * .92, height * 1.12],
          [x + Math.cos(angle + 4.3) * .66, z + Math.sin(angle + 4.3) * .66, scale * .77, height * .72],
          [x + Math.cos(angle + 1.1) * .75, z + Math.sin(angle + 1.1) * .75, scale * .94, height * 1.02]];
      });
      const batches = [[], []], materials = [];
      sprays.forEach(([x, z, scale, height], index) => {
        // Each memory already has its own movable basal leaves.
        if (flowers.some(flower => Array.isArray(flower.position) && Math.hypot(x - flower.position[0], z - flower.position[2]) < .43)) return;
        plantingRay.set(new THREE.Vector3(x, 20, z), new THREE.Vector3(0, -1, 0));
        const y = plantingRay.intersectObjects(plantingGround, false)[0]?.point.y ?? 0;
        const clump = createBasalFoliage({ seed: 41 + index * 7, scale, height });
        clump.group.position.set(x, y - .012, z);
        clump.group.rotation.y = index * 1.173;
        clump.group.updateMatrixWorld(true);
        clump.group.children.forEach((mesh, part) => {
          if (!materials[part]) materials[part] = mesh.material.clone();
          batches[part].push(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
        });
        clump.dispose();
        plantingCount++;
      });
      batches.forEach((batch, part) => {
        if (!batch.length) return;
        const merged = mergeGeometries(batch);
        batch.forEach(geometry => geometry.dispose());
        const material = materials[part];
        material.color.set(part === 0 ? '#f5e1e9' : '#756477').multiplyScalar(part === 0 ? .84 : .72);
        material.envMapIntensity = part === 0 ? .48 : .12;
        material.specularIntensity = part === 0 ? .25 : .08;
        material.clearcoat = part === 0 ? .34 : 0;
        material.roughness = part === 0 ? .38 : .76;
        if (part === 1) material.transmission = 0;
        if (part === 0) {
          material.map = plantingLeafSurface.map ?? null;
          material.bumpMap = plantingLeafSurface.bumpMap ?? null;
          material.bumpScale = .014;
        }
        const mesh = new THREE.Mesh(merged, material);
        mesh.name = part ? 'Merged low-plant petioles' : 'Merged closed low-plant leaves';
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        mesh.raycast = () => {};
        understory.add(mesh);
        understoryMaterials.push({ material, color: material.color.clone(), intensity: material.envMapIntensity,
          transmission: material.transmission, clearcoat: material.clearcoat, specular: material.specularIntensity });
      });
      understory.userData.clumpCount = plantingCount;
  }

  // Tapered world-space light shafts follow the camera only around their axis.
  // This avoids flat rectangles while keeping the effect to six small draws.
  const shaftGeometry = new THREE.PlaneGeometry(2, 1);
  const sunShafts = [
    { start: [-4.1, 10.4, -5.4], end: [2.7, -.15, -2.6], width: [.08, .75], opacity: .14 },
    { start: [-4.9, 11.1, -5.6], end: [1.4, -.10, -.5], width: [.05, .49], opacity: .10 },
    { start: [-3.5, 10.8, -4.9], end: [4.0, -.10, 1.3], width: [.09, 1.06], opacity: .13 },
    { start: [-2.9, 10.1, -4.1], end: [4.7, -.10, -1.0], width: [.035, .38], opacity: .11 },
    { start: [-5.2, 11.4, -4.7], end: [.6, -.10, 2.5], width: [.06, .66], opacity: .085 },
    { start: [-2.1, 10.4, -3.9], end: [5.0, -.10, 2.6], width: [.035, .47], opacity: .075 },
  ].map(settings => {
    const shaftMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uStart: { value: new THREE.Vector3().fromArray(settings.start) },
        uEnd: { value: new THREE.Vector3().fromArray(settings.end) },
        uWidth: { value: new THREE.Vector2().fromArray(settings.width) },
        uColor: { value: new THREE.Color('#ffe4be') },
        uOpacity: { value: settings.opacity }, uTime: { value: 0 },
      },
      vertexShader: `varying vec2 vUv;uniform vec3 uStart,uEnd;uniform vec2 uWidth;
        void main(){
          vUv=uv;vec3 axis=normalize(uEnd-uStart);
          vec3 center=mix(uStart,uEnd,uv.y);
          vec3 side=normalize(cross(axis,cameraPosition-center));
          vec3 p=center+side*position.x*mix(uWidth.x,uWidth.y,uv.y);
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);
        }`,
      fragmentShader: `varying vec2 vUv;uniform vec3 uColor;uniform float uOpacity,uTime;
        void main(){
          float edge=pow(max(0.0,1.0-abs(vUv.x*2.0-1.0)),2.0);
          float lengthFade=smoothstep(0.0,.09,vUv.y)*(1.0-smoothstep(.54,1.0,vUv.y));
          float veil=.90+.10*sin(vUv.y*12.0+uTime*.12);
          gl_FragColor=vec4(uColor,edge*lengthFade*veil*uOpacity);
        }`,
      transparent: true, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
    const mesh = new THREE.Mesh(shaftGeometry, shaftMaterial);
    mesh.name = 'Warm canopy sunlight shaft';
    mesh.renderOrder = 5; mesh.frustumCulled = false; mesh.raycast = () => {};
    scene.add(mesh);
    return { mesh, opacity: settings.opacity };
  });
  const sunMoteSeeds = Array.from({ length: 24 }, (_, i) => {
    const angle = i * 2.399963;
    return [Math.cos(angle) * (1.8 + i % 5), 1.2 + (i * 7 % 19) * .28,
      Math.sin(angle) * (1.3 + i % 4), (i * 13 % 17) / 17];
  });
  const sunMoteGeometry = new THREE.BufferGeometry();
  const sunMotePositions = new Float32Array(sunMoteSeeds.length * 3);
  sunMoteGeometry.setAttribute('position', new THREE.BufferAttribute(sunMotePositions, 3));
  const sunMoteMaterial = new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: .54 } },
    vertexShader: `void main(){vec4 p=modelViewMatrix*vec4(position,1.0);gl_Position=projectionMatrix*p;
      gl_PointSize=clamp(24.0/max(1.0,-p.z),1.4,4.2);}`,
    fragmentShader: `uniform float uOpacity;void main(){float d=length(gl_PointCoord-.5)*2.0;
      gl_FragColor=vec4(1.0,.86,.66,pow(max(0.0,1.0-d),2.4)*uOpacity);}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const sunMotes = new THREE.Points(sunMoteGeometry, sunMoteMaterial);
  sunMotes.name = 'A few dust motes in the sunlight'; sunMotes.raycast = () => {};
  sunMotes.frustumCulled = false;
  scene.add(sunMotes);
  return {
    get plantingCount() { return plantingCount; },
    updatePlanting(flowers = []) { rebuildPlanting(flowers); },
    ground(courtyard, flowers = [], leafSurface = {}) {
      courtyard.updateMatrixWorld(true);
      plantingGround = [];
      plantingLeafSurface = leafSurface;
      courtyard.traverse(object => {
        if (object.isMesh && object.name.includes('planting-surface')) plantingGround.push(object);
      });
      botanicalLayers.forEach(({ mesh, contact, settings }) => {
        plantingRay.set(new THREE.Vector3(settings.x, 20, settings.z), new THREE.Vector3(0, -1, 0));
        const y = plantingRay.intersectObjects(plantingGround, false)[0]?.point.y ?? 0;
        mesh.position.y = y + settings.height * .435;
        contact.position.set(settings.x, y + .012, settings.z);
      });
      rebuildPlanting(flowers);
    },
    update(focusAmount, camera) {
      if (disposed) return;
      const now = performance.now() * .001;
      sunShafts.forEach(({ mesh, opacity }) => {
        mesh.material.uniforms.uOpacity.value = opacity * (1 - focusAmount * .97);
        mesh.material.uniforms.uTime.value = now;
      });
      sunMoteSeeds.forEach(([x, y, z, phase], index) => {
        sunMotePositions[index * 3] = x + Math.sin(now * .10 + phase * 9) * .18;
        sunMotePositions[index * 3 + 1] = y + Math.sin(now * .12 + phase * 12) * .20;
        sunMotePositions[index * 3 + 2] = z + Math.cos(now * .08 + phase * 7) * .14;
      });
      sunMoteGeometry.attributes.position.needsUpdate = true;
      sunMoteMaterial.uniforms.uOpacity.value = .54 * (1 - focusAmount * .9);
      understoryMaterials.forEach(({ material, color, intensity, transmission, clearcoat, specular }) => {
        material.color.copy(color).multiplyScalar(1 - focusAmount * .84);
        material.envMapIntensity = intensity * (1 - focusAmount * .92);
        material.transmission = transmission * (1 - focusAmount * .94);
        material.clearcoat = clearcoat * (1 - focusAmount * .90);
        material.specularIntensity = specular * (1 - focusAmount * .94);
      });
      distantMaterial.uniforms.uOpacity.value = .58 * (1 - focusAmount);
      const highAngle = THREE.MathUtils.smoothstep(camera.position.y / camera.position.length(), .50, .76);
      botanicalLayers.forEach(({ mesh, opacity, contact }) => {
        mesh.lookAt(camera.position.x, mesh.position.y, camera.position.z);
        mesh.material.opacity = opacity * (1 - focusAmount) * (1 - highAngle);
        mesh.visible = mesh.material.opacity > .005;
        contact.visible = mesh.visible;
        contact.material.uniforms.uOpacity.value = mesh.material.opacity;
      });
      haze.forEach(({ mesh, opacity }) => { mesh.material.uniforms.uOpacity.value = opacity * (1 - focusAmount * .8); });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearPlanting(); understory.removeFromParent();
      shaftGeometry.dispose();
      sunShafts.forEach(({ mesh }) => { mesh.material.dispose(); mesh.removeFromParent(); });
      sunMoteGeometry.dispose(); sunMoteMaterial.dispose(); sunMotes.removeFromParent();
      geometry.dispose(); material.dispose(); sky.removeFromParent(); hazeGeometry.dispose();
      distantGeometry.dispose(); distantMaterial.dispose(); distantTexture.dispose(); distantWoodland.removeFromParent();
      botanicalGeometry.dispose(); botanicalTexture.dispose();
      botanicalLayers.forEach(({ mesh, contact }) => {
        mesh.material.dispose(); mesh.removeFromParent(); contact.geometry.dispose(); contact.material.dispose(); contact.removeFromParent();
      });
      haze.forEach(({ mesh }) => { mesh.material.dispose(); mesh.removeFromParent(); });
    },
  };
}

// Small, locally generated height fields add surface detail to the scenery.
// They never touch the interactive glass flowers or their reflection setup.
export function applyGardenSurfaceDetail(courtyard) {
  const depthSupport = [];
  const makeSurfaceMap = (size, sample) => {
    const pixels = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const sampleValue = sample(x / size, y / size);
        const channels = Array.isArray(sampleValue) ? sampleValue : [sampleValue, sampleValue, sampleValue];
        const offset = (y * size + x) * 4;
        for (let c = 0; c < 3; c++) pixels[offset + c] = Math.round(THREE.MathUtils.clamp(channels[c], 0, 1) * 255);
        pixels[offset + 3] = 255;
      }
    }
    const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 2;
    texture.needsUpdate = true;
    return texture;
  };
  const grain = (u, v) => {
    const n = Math.sin((u * 941 + v * 1319) * 12.9898) * 43758.5453;
    return n - Math.floor(n);
  };
  const valueNoise = (u, v, frequency) => {
    const x = u * frequency, y = v * frequency, ix = Math.floor(x), iy = Math.floor(y);
    const sx = THREE.MathUtils.smoothstep(x - ix, 0, 1), sy = THREE.MathUtils.smoothstep(y - iy, 0, 1);
    const at = (a, b) => grain((a + frequency) % frequency, (b + frequency) % frequency);
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(ix, iy), at(ix + 1, iy), sx),
      THREE.MathUtils.lerp(at(ix, iy + 1), at(ix + 1, iy + 1), sx), sy);
  };
  const soil = makeSurfaceMap(256, (u, v) => .48
    + .13 * Math.sin(u * Math.PI * 22) * Math.cos(v * Math.PI * 26)
    + .09 * Math.sin((u + v) * Math.PI * 56)
    + .18 * (grain(u, v) - .5));
  const soilTone = makeSurfaceMap(256, (u, v) => {
    const n = valueNoise(u, v, 7) * .55 + valueNoise(u, v, 19) * .3 + valueNoise(u, v, 41) * .15;
    const moss = THREE.MathUtils.smoothstep(n, .39, .70), fine = .92 + .08 * grain(u, v);
    return [(.87 - moss * .08) * fine, (.78 + moss * .03) * fine, (.94 - moss * .07) * fine];
  });
  soilTone.repeat.set(.12, .12);
  const veins = makeSurfaceMap(256, (u, v) => {
    const across = Math.abs(u - .5) * 2;
    const midrib = Math.exp(-across * across * 650);
    const branch = Math.pow(Math.max(0, Math.cos((v - Math.pow(across, .78) * .24) * Math.PI * 22)), 18);
    return .35 + midrib * .32 + branch * .15 * (1 - across * .65)
      + .025 * Math.sin(v * Math.PI * 78 + across * 6) + .018 * grain(u, v);
  });
  const leafTone = makeSurfaceMap(256, (u, v) => {
    const across = Math.abs(u - .5) * 2;
    const midrib = Math.exp(-across * across * 650);
    const branch = Math.pow(Math.max(0, Math.cos((v - Math.pow(across, .78) * .24) * Math.PI * 22)), 18);
    return .68 + midrib * .20 + branch * .11 * (1 - across * .55)
      + .055 * Math.sin(v * Math.PI * 6 + across * 4) * Math.sin(u * Math.PI * 8)
      + .024 * (grain(u, v) - .5);
  });
  courtyard.traverse(object => {
    if (!object.isMesh) return;
    const isTerrain = object.name.includes('planting-surface');
    const isFoliage = /understory|fern|grass|botanical/.test(object.name);
    const colors = object.geometry.attributes.color;
    if (colors && (isTerrain || isFoliage)) {
      const amount = isTerrain ? .82 : .24;
      for (let i = 0; i < colors.count; i++) {
        const r = colors.getX(i), g = colors.getY(i), b = colors.getZ(i);
        const luma = r * .2126 + g * .7152 + b * .0722;
        colors.setXYZ(i, THREE.MathUtils.lerp(r, luma * 1.08, amount),
          THREE.MathUtils.lerp(g, luma * .76, amount), THREE.MathUtils.lerp(b, luma * 1.24, amount));
      }
      colors.needsUpdate = true;
    }
    if (object.name.includes('groundcover') || /^moss/.test(object.name)) object.visible = false;
    if (object.name.includes('understory')) {
      const farIndices = retainNearLeafVolumes(object.geometry);
      if (farIndices?.length) {
        const far = object.clone(false);
        far.name = 'understory distant depth support';
        far.geometry = object.geometry.clone(); far.geometry.setIndex(farIndices);
        far.material = object.material.clone();
        far.material.map = leafTone; far.material.bumpMap = veins; far.material.bumpScale = .014;
        far.material.transparent = true; far.material.depthWrite = false; far.material.opacity = 0;
        far.visible = false;
        depthSupport.push({ mesh: far, parent: object.parent });
      }
    }
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    if (object.name.includes('planting-surface')) {
      const positions = object.geometry.attributes.position;
      const uv = new Float32Array(positions.count * 2);
      for (let i = 0; i < positions.count; i++) {
        uv[i * 2] = positions.getX(i) * .7;
        uv[i * 2 + 1] = positions.getZ(i) * .7;
      }
      object.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      materials.forEach(material => { material.map = soilTone; material.bumpMap = soil; material.bumpScale = .035; material.needsUpdate = true; });
    } else if (/leaves|leaf|fern|understory/i.test(object.name) && object.geometry.attributes.uv) {
      materials.forEach(material => {
        material.map = leafTone;
        material.bumpMap = veins;
        material.bumpScale = .014;
        material.needsUpdate = true;
      });
    }
  });
  depthSupport.forEach(({ mesh, parent }) => parent.add(mesh));
  return {
    // Shared read-only textures; this surface-detail owner disposes them.
    leafSurface: { map: leafTone, bumpMap: veins },
    update(focusAmount, camera) {
      const highAngle = THREE.MathUtils.smoothstep(camera.position.y / camera.position.length(), .50, .76);
      depthSupport.forEach(({ mesh }) => {
        mesh.material.opacity = highAngle * (1 - focusAmount);
        mesh.visible = mesh.material.opacity > .005;
      });
    },
    dispose() {
      soil.dispose(); soilTone.dispose(); veins.dispose(); leafTone.dispose();
      depthSupport.forEach(({ mesh }) => { mesh.geometry.dispose(); mesh.material.dispose(); mesh.removeFromParent(); });
    },
  };
}

export function createRootShadow() {
  const geometry = new THREE.PlaneGeometry(1.15, 1.15);
  const material = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color('#251c30') }, uOpacity: { value: 1 } },
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader: `varying vec2 vUv;uniform vec3 uColor;uniform float uOpacity;void main(){float r=length((vUv-.5)*2.0);float a=pow(max(0.0,1.0-r),2.5)*.24*uOpacity;gl_FragColor=vec4(uColor,a);}`,
    transparent: true, depthWrite: false, fog: false,
  });
  const shadow = new THREE.Mesh(geometry, material);
  shadow.name = 'Soft soil contact';
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = .009;
  shadow.raycast = () => {};
  return shadow;
}
