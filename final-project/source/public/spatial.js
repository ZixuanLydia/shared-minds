import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createGlassFlower } from './spatial-flower.js?v=bcbd878f2df5';
import { rankConnections, POSITION_RADIUS } from './memory-data.js?v=bcbd878f2df5';
import { createAccountAuth } from './memory-auth.js?v=bcbd878f2df5';
import { createAccountMemoryStore } from './memory-account-store.js?v=bcbd878f2df5';
import { mountAccountUI } from './memory-account-ui.js?v=bcbd878f2df5';
import { createMemoryUI, flowerChoiceIcon } from './memory-ui.js?v=bcbd878f2df5';
import { createMemoryAI, createGenerationScope } from './memory-ai.js?v=bcbd878f2df5';
import { VIEW_LIMITS, dragGardenView, wheelGardenView, zoomGardenView, bodyGroundDelta } from './garden-view-input.js?v=bcbd878f2df5';
import { fitFocusView, connectionPreviewLayout, previewWorldRadius } from './focus-presentation.js?v=bcbd878f2df5';
import { createFlowerFocusPass } from './focus-render-pass.js?v=bcbd878f2df5';
import { measureCrownBounds, projectedCrownRadius, CROWN_VIEW_AXIS } from './focus-crown-bounds.js?v=bcbd878f2df5';
import { createPlantPreviewInput, dragShape } from './plant-preview-input.js?v=bcbd878f2df5';
import { createHomeGuidance } from './home-guidance.js?v=bcbd878f2df5';
import { createRootedFlowerPose } from './rooted-flower-pose.js?v=bcbd878f2df5';
import { leanVector } from './flower-lean.js?v=bcbd878f2df5';
import { createMemoryAudio } from './memory-audio.js?v=bcbd878f2df5';
import { GARDEN_FOG_COLOR, createGardenAtmosphere, applyGardenSurfaceDetail, createRootShadow } from './spatial-environment.js?v=bcbd878f2df5';
import './memory-body.js?v=bcbd878f2df5';

const $ = id => document.getElementById(id);
const study = $('study');
const GARDEN_CANVAS_LABEL='3D memory garden. Drag a flower to move it. Drag the background or swipe to look around and overhead. Pinch to zoom, or use arrow keys and plus or minus.';
const PLANT_HINT='Spread to open · Pinch to close · Drag or swipe to tilt';
const HOME = Object.freeze({ theta: 1.74, phi: 1.24924, radius: 12.85763 });
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = v => v * v * v * (v * (v * 6 - 15) + 10);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const accountAuth = createAccountAuth();
let store, records = [];
let stopAccountIdentity = () => {}, accountChangeCleanup = () => {};
const accountIdentity = user => user ? user.uid + ':' + String(user.emailVerified) : 'guest';
async function bootGarden() {
  await accountAuth.ready;
  const user = accountAuth.user, identity = accountIdentity(user);
  let switching = false;
  stopAccountIdentity = accountAuth.subscribe(state => {
    if (state.loading || accountIdentity(state.user) === identity || switching) return;
    switching = true;
    document.body.dataset.accountSwitching = 'true';
    accountChangeCleanup(); store?.dispose?.();
    location.reload();
  });
  let storage = null, cloud = null;
  try { storage = globalThis.localStorage; } catch {}
  if (user?.emailVerified) { try { cloud = await accountAuth.createCloud(); } catch {} }
  store = await createAccountMemoryStore({storage, user, cloud});
  await store.ready;
  if (switching) { store.dispose?.(); return; }
  records = store.list();
  await start();
}
const seedFor = id => Array.from(id).reduce((n,c) => (Math.imul(n,31) + c.charCodeAt(0)) >>> 0, 17) % 100003;
const formLabel = id => ({sunflower:'Sunflower',waterlily:'Water Lily',tulip:'Tulip',cherry:'Cherry Blossom',hydrangea:'Hydrangea'}[id] || id);
function persistRecord(index, patch) {
  const next = store.update(records[index].id, patch);
  records[index] = next;
  return next;
}

function announce(message) { $('announcement').textContent = message; }

async function start() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(GARDEN_FOG_COLOR);
  scene.fog = new THREE.Fog(GARDEN_FOG_COLOR, 13, 29);
  const atmosphere = createGardenAtmosphere(scene);
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, .1, 65);
  camera.layers.enable(1);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .99;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.transmissionResolutionScale = .65;
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label',GARDEN_CANVAS_LABEL);
  $('viewport').append(renderer.domElement);
  const canvas = renderer.domElement;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, .055);
  scene.environment = environment.texture;
  scene.environmentIntensity = .72;
  room.dispose();
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight('#ffe7d8', '#755a80', .95));
  const sun = new THREE.DirectionalLight('#ffe4ce', 2.2);
  sun.position.set(-4, 8, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -8;
  sun.shadow.camera.right = sun.shadow.camera.top = 8;
  sun.shadow.normalBias = .04;
  sun.shadow.bias = -.0002;
  sun.shadow.radius = 4;
  scene.add(sun);
  const cool = new THREE.DirectionalLight('#b5d9ff', 1.4);
  cool.position.set(4, 5, -4);
  scene.add(cool);
  const peach = new THREE.PointLight('#ffc8a5', 12, 16, 2);
  peach.position.set(-3.8, 3.8, 1.5);
  scene.add(peach);
  const lilac = new THREE.PointLight('#d7bcff', 10, 14, 2);
  lilac.position.set(3.5, 2.8, -3);
  scene.add(lilac);

  const gltf = await new GLTFLoader().loadAsync('assets/memory-courtyard.glb?v=natural-garden-4');
  const courtyard = gltf.scene;
  const surfaceDetail = applyGardenSurfaceDetail(courtyard);
  atmosphere.ground(courtyard, records, surfaceDetail.leafSurface);
  study.dataset.understoryClumps = String(atmosphere.plantingCount);
  const courtyardMaterials = new Map();
  courtyard.traverse(object => {
    if (!object.isMesh) return;
    object.receiveShadow = true;
    object.castShadow = !object.name.includes('surface') && !object.name.includes('path');
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach(material => {
      // Retain the Blender palette and material differences across foliage,
      // moss, soil and stones instead of tinting every object the same mauve.
      material.envMapIntensity = material.transmission ? .45 : .22;
      // A white exported sheen masks the muted vertex palette under the
      // existing garden lights. Keep the vegetation soft and matte.
      if ('sheen' in material) material.sheen = 0;
      if ('specularIntensity' in material) material.specularIntensity = object.name.includes('surface') ? .18 : .32;
      if (object.name.includes('planting-surface')) material.color.multiplyScalar(.68);
      if (object.name.includes('groundcover')) material.color.multiplyScalar(.32);
      if (object.name.includes('understory') && material.isMeshPhysicalMaterial) {
        material.color.multiplyScalar(.70);
        material.roughness = .26;
        material.clearcoat = .44;
        material.clearcoatRoughness = .22;
        material.transmission = .38;
        material.thickness = .18;
        material.ior = 1.36;
        material.attenuationColor.set('#85a87e');
        material.attenuationDistance = .75;
        material.envMapIntensity = .65;
      }
      if (material.transmission > .55 || material.transparent) object.castShadow = false;
      if (!courtyardMaterials.has(material)) courtyardMaterials.set(material, {color:material.color.clone(),opacity:material.opacity,transparent:material.transparent,depthWrite:material.depthWrite});
    });
  });
  scene.add(courtyard);

  function makeActor(record, index) {
    const params = record.parameters;
    const flower = createGlassFlower({ ...record, ...params, openness:params.openness, seed:params.seed ?? seedFor(record.id) });
    flower.group.name = record.title;
    flower.group.position.fromArray(record.position);
    const rootedPose=createRootedFlowerPose(flower.group,flower.blossom,{tilt:params.tilt,yaw:params.yaw??0,tiltAzimuth:params.tiltAzimuth??0});
    flower.group.traverse(object => {
      object.userData.flowerIndex = index;
      if (object.isMesh && object.material?.transmission) object.castShadow = false;
      if (object.userData.kind === 'basal-leaves') {
        object.material.map = surfaceDetail.leafSurface.map;
        object.material.bumpMap = surfaceDetail.leafSurface.bumpMap;
        object.material.bumpScale = .014;
      }
      if(object.userData.kind === 'glass-petal' && object.material?.isMeshPhysicalMaterial) {
        const clarity = clamp(params.transparency,.35,1);
        object.material.transmission = object.material.userData.fusionGlass ? 1 - (1 - clarity) * .55 : clarity;
      }
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(.37,.385,64),new THREE.MeshBasicMaterial({color:'#ffe0bb',transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide}));
    ring.rotation.x=-Math.PI/2;ring.position.y=.017;ring.raycast=()=>{};flower.group.add(ring);
    const rootShadow=createRootShadow();flower.group.add(rootShadow);scene.add(flower.group);
    flower.group.traverse(object=>object.layers.set(1));
    const materials=[], unique=new Set();
    flower.group.traverse(object=>{
      if(!object.material?.color||unique.has(object.material)||object===ring)return;
      unique.add(object.material);
      materials.push({material:object.material,color:object.material.color.clone(),intensity:object.material.envMapIntensity??1,
        specular:object.material.specularIntensity??1,opacity:object.material.opacity,transparent:object.material.transparent,depthWrite:object.material.depthWrite,
        animatedEmission:object.name==='Warm luminous heart'||object.userData.kind==='glass-petal',
        petal:object.userData.kind==='glass-petal'});
    });
    const stem=flower.group.getObjectByName('Curved glass stem');
    const stemBase=stem?.geometry.attributes.position.array.slice();
    const leaves=[];flower.group.traverse(object=>{if(object.name==='Sculpted glass leaf')leaves.push({object,y:object.position.y});});
    return {...flower,ring,rootShadow,materials,currentBloom:params.openness,baseScale:params.scale,baseHeight:params.height,
      stem,stemBase,leaves,rootedPose,tiltValue:params.tilt,tiltAzimuthValue:params.tiltAzimuth??0,baseTilt:0,baseYaw:params.yaw??0,bodyGlow:0,bodySway:0,plantedAt:-100};
  }
  const actors = records.map(makeActor);
  function disposeActor(actor) {
    actor.rootShadow.geometry.dispose();actor.rootShadow.material.dispose();
    actor.ring.geometry.dispose();actor.ring.material.dispose();actor.dispose();
  }
  function setActorHeight(actor,height) {
    actor.blossom.position.y=height;
    if(actor.stem&&actor.stemBase){
      const attr=actor.stem.geometry.attributes.position;
      for(let i=0;i<attr.count;i++)attr.setXYZ(i,actor.stemBase[i*3],actor.stemBase[i*3+1]*height/actor.baseHeight,actor.stemBase[i*3+2]);
      attr.needsUpdate=true;actor.stem.geometry.computeVertexNormals();actor.stem.geometry.computeBoundingSphere();actor.stem.geometry.computeBoundingBox();
      actor.leaves.forEach(({object,y})=>object.position.y=y*height/actor.baseHeight);
      const calyx=actor.group.getObjectByName('Glass calyx');if(calyx)calyx.position.y=height-.012;
    }
  }

  const moteCount = 28;
  const motePositions = new Float32Array(moteCount * 3);
  const moteSeeds = [];
  for (let i = 0; i < moteCount; i++) {
    const a = i * 2.399963, r = 1 + ((i * 17) % 23) / 23 * 5.4;
    moteSeeds.push([Math.cos(a) * r, .5 + ((i * 11) % 17) / 17 * 3.1, Math.sin(a) * r]);
  }
  const moteGeometry = new THREE.BufferGeometry();
  moteGeometry.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMaterial = new THREE.ShaderMaterial({
    uniforms: { uPixelRatio: { value: Math.min(devicePixelRatio, 1.5) } },
    vertexShader: 'uniform float uPixelRatio; void main(){vec4 v=modelViewMatrix*vec4(position,1.0);gl_Position=projectionMatrix*v;gl_PointSize=clamp(28.0/max(1.0,-v.z),1.0,5.0)*uPixelRatio;}',
    fragmentShader: 'void main(){float d=length(gl_PointCoord-.5)*2.0;float a=pow(max(0.0,1.0-d),2.5)*.55;gl_FragColor=vec4(1.0,.83,.64,a);}',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  scene.add(new THREE.Points(moteGeometry, moteMaterial));

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const foregroundCamera=camera.clone();
  const flowerFocusPass=createFlowerFocusPass(scene,foregroundCamera,RenderPass);
  composer.addPass(flowerFocusPass);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .2, .65, 1.65);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  const target = new THREE.Vector3(0, .85, 0);
  const orbit = { ...HOME };
  const goal = { ...HOME };
  const raycaster = new THREE.Raycaster();
  raycaster.layers.set(1);
  const pointer = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const worldPoint = new THREE.Vector3();
  const head = new THREE.Vector3();
  const dimColor = new THREE.Color('#755d84');
  let hover = -1;
  let gesture = null;
  let focus = null;
  let queued = null;
  let pendingAction = null;
  let plant = null, connections = null, fusion = null;
  let bodyHand = null, bodyGrab = null, bodyOwner = null, bodyLastSave = 0;
  let bodyResumeAt = 0, bodyContext = 'garden', bodyTarget = null;
  const audio = createMemoryAudio();
  const memoryAI=createMemoryAI(),plantGeneration=createGenerationScope(),fusionGeneration=createGenerationScope();
  const body = window.MemoryBodyCamera.setup();
  const ui = createMemoryUI({store,onFocus:id=>requestFocus(records.findIndex(r=>r.id===id)),
    onPlant:beginPlant,onPreview:previewPlant,onCancelPlant:cancelPlant,onPlantSubmit:commitPlant,
    onPlantWithoutAI:values=>commitPlant(values,{withoutAI:true}),onFusionRetry:generateFusionDraft,
    onFusionEdit:()=>{fusionGeneration.cancel();if(fusion)fusion.aiPending=false;},
    onConnections:toggleConnections,onCombine:id=>beginFusion(records.findIndex(record=>record.id===id)),
    onFusionSave:saveFusion,onSeparate:()=>separateFusion(),onImport:syncRecords,draftStorage:store.draftStorage});
  let remoteRecordsPending = false;
  const accountUI = mountAccountUI({auth:accountAuth,store,study,onImport:()=>{remoteRecordsPending=true;}});
  const stopRemoteRecords = store.subscribe(snapshot=>{if(snapshot.reason==='remote')remoteRecordsPending=true;});
  accountChangeCleanup = () => {
    plantGeneration.cancel();fusionGeneration.cancel();
    if(bodyGrab)releaseBodyGrab(true);
    body.dispose();
  };
  document.querySelector('.brand-mark').innerHTML=flowerChoiceIcon('cherry');
  const guidance=createHomeGuidance({study,hint:$('hint'),home:$('home'),canvas});
  const previewInput=createPlantPreviewInput({target:canvas,getShape:()=>plant?.direction>0&&!plant.aiPending&&!gesture?plant.values.parameters:null,
    onChange:patch=>setPreviewShape(patch,true),pageHeight:()=>innerHeight});
  let last = performance.now();
  let time = 0;
  let frameNumber = 0;
  let running = true;
  let gardenPinching = false, gardenPinchScale = 1;
  let focusLayoutPending = false;

  function focusLayoutObstacles(){
    const panel=$('body-panel');
    if(panel.hidden)return [];
    const rect=panel.getBoundingClientRect();
    return rect.width>0&&rect.height>0?[{left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom}]:[];
  }

  function queueFocusLayout(){focusLayoutPending=true;}
  const focusLayoutResize=new ResizeObserver(queueFocusLayout);
  focusLayoutResize.observe($('body-panel'));
  focusLayoutResize.observe($('focus-reading'));
  const focusLayoutState=new MutationObserver(queueFocusLayout);
  focusLayoutState.observe($('body-panel'),{attributes:true,attributeFilter:['hidden','data-state','data-context','data-variant']});

  function phase(value) { study.dataset.viewPhase = value; }
  function orbitCamera() {
    camera.position.set(Math.sin(orbit.phi) * Math.sin(orbit.theta), Math.cos(orbit.phi), Math.sin(orbit.phi) * Math.cos(orbit.theta)).multiplyScalar(orbit.radius).add(target);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
  }
  orbitCamera();

  function viewOffset(amount) {
    if (amount <= .00001) camera.clearViewOffset();
    else {
      const frame=focus.frame;
      camera.setViewOffset(innerWidth, innerHeight, frame.viewOffsetX * amount, frame.viewOffsetY * amount, innerWidth, innerHeight);
    }
  }

  function measureFlower(actor){
    if(actor.focusMetric)return actor.focusMetric;
    actor.focusMetric=measureCrownBounds(actor);
    return actor.focusMetric;
  }

  function crownFor(actor){
    const metric=measureFlower(actor);actor.group.updateWorldMatrix(true,true);
    return actor.blossom.localToWorld(metric.localCenter.clone());
  }

  function refreshFocusLayout(){
    if(!focus)return;
    const card=$('focus-reading').getBoundingClientRect(),actor=actors[focus.index];
    const metric=measureFlower(actor);
    focus.frame=fitFocusView({width:innerWidth,height:innerHeight,cardLeft:card.left,cardTop:card.top,
      mainRadius:metric.radiusPerScale*actor.baseScale,crownBounds:metric,crownScale:actor.baseScale,fov:camera.fov,
      obstacles:focusLayoutObstacles()});
    study.dataset.focusFrame=JSON.stringify(focus.frame);
  }

  function relayoutConnections(animate=false){
    if(!focus||!connections||connections.returning)return;
    const count=connections.items.size,slots=connectionPreviewLayout({frame:focus.frame,count});
    const center=headFor(actors[focus.index]);let order=0;
    for(const [index,item]of connections.items){
      const actor=actors[index];
      item.presentation=slots[order];
      const scale=connectionScale(order,count,actor),slot=connectionSlot(order++,count,actor,scale,center);
      const changed=item.slot.distanceToSquared(slot)>.000001||Math.abs(item.smallScale-scale)>.00001;
      item.smallScale=scale;item.slot.copy(slot);
      if(animate&&changed){
        item.reflowAt=time;item.reflowFromScale=actor.group.scale.x;returnRelated(index);
      }
    }
  }

  function applyPendingFocusLayout(){
    if(!focusLayoutPending)return;
    if(!focus){focusLayoutPending=false;return;}
    // A layout change must never shift the target beneath a held mouse or hand.
    if(focus.amount<1||focus.direction<0||gesture||bodyGrab||fusion)return;
    if(body.active&&(bodyHand?.pinchPending||bodyHand?.grabbing||bodyHand?.pinchReleasing))return;
    if(connections&&(connections.returning||connections.amount<1||[...connections.items.values()].some(item=>item.dragging||item.returningAt!==null)))return;
    focusLayoutPending=false;
    const before=JSON.stringify(focus.frame);refreshFocusLayout();
    if(before===JSON.stringify(focus.frame))return;
    updateFocus(0);relayoutConnections(true);
  }

  function requestFocus(index) {
    if (!Number.isInteger(index) || !actors[index]) return;
    if(bodyGrab)releaseBodyGrab(true);
    ui.toggleMemories(false);
    if(plant){pendingAction=()=>requestFocus(index);cancelPlant();return;}
    if(fusion){separateFusion(()=>requestFocus(index));return;}
    if (gesture) cancelGesture();
    if (focus) {
      if (focus.index === index && focus.direction > 0) return;
      queued = index;
      leaveFocus();
      return;
    }
    Object.assign(goal, orbit);
    focus = { index, amount: 0, direction: 1, previewBloom: 1,
      position: camera.position.clone(), quaternion: camera.quaternion.clone(), up: camera.up.clone(),
      target: target.clone(), orbit: { ...orbit }, savedBloom: actors[index].currentBloom,
      returnElement: document.activeElement };
    study.dataset.focusOrigin = camera.position.toArray().map(n => n.toFixed(5)).join(',');
    ui.showMemory(records[index]);
    $('focus-reading').hidden = false;
    refreshFocusLayout();
    $('back').hidden = false;
    $('back').focus({ preventScroll: true });
    $('bloom').disabled = true;
    $('bloom').value = 100;
    study.dataset.selected = records[index].id;
    $('hint').textContent = 'A change of perspective. Let the flower open.';
    phase('entering');
    audio.event('focus',headFor(actors[index]).toArray(),seedFor(records[index].id));
  }

  function leaveFocus() {
    if (!focus) return;
    if(fusion){separateFusion(()=>leaveFocus());return;}
    clearConnections();
    focus.direction = -1;
    phase('returning');
    $('bloom').disabled = true;
    $('hint').textContent = 'Returning to your garden…';
  }

  function restoreFocus() {
    finishConnections();
    const old = focus;
    actors[old.index].setOpenness(old.savedBloom);
    actors[old.index].currentBloom = old.savedBloom;
    camera.position.copy(old.position);
    camera.quaternion.copy(old.quaternion);
    camera.up.copy(old.up);
    target.copy(old.target);
    Object.assign(orbit, old.orbit);
    Object.assign(goal, old.orbit);
    camera.clearViewOffset();
    study.dataset.cameraPosition = camera.position.toArray().map(n => n.toFixed(5)).join(',');
    focus = null;
    hover = -1;
    phase('garden');
    delete study.dataset.selected;
    delete study.dataset.focusFrame;
    $('focus-reading').hidden = true;
    $('back').hidden = true;

    if (old.returnElement?.isConnected) old.returnElement.focus({ preventScroll: true });
    $('hint').textContent = GARDEN_HINT;
    announce('Garden view restored.');
    if(pendingAction){const action=pendingAction;pendingAction=null;action();return;}
    if (queued !== null) { const next = queued; queued = null; requestFocus(next); }
  }

  function resetView() {
    if(bodyGrab)releaseBodyGrab(true);
    cancelGesture();queued=null;
    if(plant){pendingAction=()=>Object.assign(goal,HOME);cancelPlant();}
    else if(focus){pendingAction=()=>Object.assign(goal,HOME);leaveFocus();}
    else Object.assign(goal,HOME);
    announce('Returning to the opening view. Your memories stay in place.');
  }

  function updateFocus(delta) {
    const session = focus;
    session.amount = clamp(session.amount + session.direction * delta / (reduced ? .18 : 2), 0, 1);
    const amount = ease(session.amount);
    head.copy(crownFor(actors[session.index]));
    const distance=session.frame.distance;
    const end = head.clone().add(new THREE.Vector3(...CROWN_VIEW_AXIS).normalize().multiplyScalar(distance));
    const first = session.position.clone().lerp(end, .33);
    first.y = Math.max(first.y, head.y + distance*.9);
    const second = session.position.clone().lerp(end, .72);
    second.y = Math.max(second.y, head.y + distance*1.03);
    const inverse = 1 - amount;
    camera.position.copy(session.position).multiplyScalar(inverse ** 3)
      .addScaledVector(first, 3 * inverse ** 2 * amount)
      .addScaledVector(second, 3 * inverse * amount ** 2)
      .addScaledVector(end, amount ** 3);
    const looking = session.target.clone().lerp(head, amount);
    camera.lookAt(looking);
    viewOffset(amount);
    actors[session.index].currentBloom = THREE.MathUtils.lerp(session.savedBloom, session.previewBloom, amount);
    actors[session.index].setOpenness(actors[session.index].currentBloom);
    $('bloom-value').textContent = Math.round(actors[session.index].currentBloom * 100) + '%';
    if (session.amount === 1 && session.direction > 0 && study.dataset.viewPhase !== 'focused') {
      phase('focused');
      $('bloom').disabled = false;
      $('hint').textContent = 'Explore the petals · Adjust the bloom · Press Esc to return';
      announce(records[session.index].title + '. Overhead view.');
    }
    if (session.amount === 0 && session.direction < 0) restoreFocus();
    return amount;
  }

  function pointerRay(event) {
    const bounds = canvas.getBoundingClientRect();
    pointer.set((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1);
    camera.updateMatrixWorld(true);
    raycaster.setFromCamera(pointer, camera);
  }
  function hitFlower(event) {
    pointerRay(event);
    if(focus&&connections&&!connections.returning&&!fusion){
      const relatedHits=raycaster.intersectObjects([...connections.items.keys()].map(index=>actors[index].group).filter(group=>group.visible),true);
      if(relatedHits.length)return relatedHits[0].object.userData.flowerIndex;
    }
    const hits=raycaster.intersectObjects(actors.filter(actor=>actor.group.visible).map(actor=>actor.group),true);
    return hits[0]?.object.userData.flowerIndex ?? -1;
  }
  function groundAt(event) {
    pointerRay(event);
    return raycaster.ray.intersectPlane(plane, worldPoint) ? worldPoint.clone() : null;
  }

  function endCapture() {
    const id = gesture?.id;
    gesture = null;
    delete canvas.dataset.gesture;
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  function cancelGesture() {
    if (!gesture) return;
    if(gesture.kind==='preview'&&plant?.direction>0)setPreviewShape(gesture.startShape);
    if (gesture.kind === 'flower') actors[gesture.index].group.position.copy(gesture.startPosition);
    if(gesture.kind==='connection')returnRelated(gesture.index);
    if (gesture.kind === 'orbit') { Object.assign(orbit, gesture.startOrbit); Object.assign(goal, gesture.startOrbit); orbitCamera(); }
    endCapture();
  }

  canvas.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0||gesture||(focus&&study.dataset.viewPhase!=='focused'))return;
    if(plant){
      if(plant.direction<0||plant.aiPending||!hitPreview(event))return;
      gesture={id:event.pointerId,kind:'preview',x:event.clientX,y:event.clientY,moved:false,
        startShape:{tilt:plant.values.parameters.tilt,tiltAzimuth:plant.values.parameters.tiltAzimuth??0}};
    }else{
      const index=hitFlower(event);study.dataset.pointerHit=String(index);
      gesture={id:event.pointerId,x:event.clientX,y:event.clientY,lastX:event.clientX,lastY:event.clientY,index,kind:'pending',focused:Boolean(focus),
        startOrbit:{...orbit},startPosition:index>=0?actors[index].group.position.clone():null,ground:index>=0?groundAt(event):null};
    }
    canvas.setPointerCapture(event.pointerId);canvas.focus({preventScroll:true});
  });
  canvas.addEventListener('pointermove',event=>{
    if(!gesture){if(plant)canvas.dataset.previewHover=String(plant.direction>0&&!plant.aiPending&&hitPreview(event));else hover=hitFlower(event);return;}
    if(event.pointerId!==gesture.id)return;
    const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
    if(gesture.kind==='preview'){
      if(!gesture.moved&&Math.hypot(dx,dy)<3)return;
      gesture.moved=true;canvas.dataset.gesture='tilting';setPreviewShape(dragShape(gesture.startShape,dx,dy),true);return;
    }
    if(gesture.kind==='pending'&&Math.hypot(dx,dy)>=6){
      gesture.kind=gesture.focused?(connections?.items.has(gesture.index)&&!fusion?'connection':'ignore'):gesture.index>=0?'flower':'orbit';
      canvas.dataset.gesture=gesture.kind==='flower'||gesture.kind==='connection'?'dragging':'orbiting';
      if(gesture.kind==='flower')$('hint').textContent='Place your flower · Release to keep it here · Esc to cancel';
    }
    if(gesture.kind==='connection')moveRelated(gesture.index,event);
    if(gesture.kind==='flower'&&gesture.ground){
      const point=groundAt(event);if(!point)return;
      actors[gesture.index].group.position.copy(limitPosition(gesture.startPosition.clone().add(point.sub(gesture.ground))));
    }
    if(gesture.kind==='orbit'){
      Object.assign(goal,dragGardenView(goal,event.clientX-gesture.lastX,event.clientY-gesture.lastY));
      gesture.lastX=event.clientX;gesture.lastY=event.clientY;
    }
  });
  canvas.addEventListener('pointerup',event=>{
    if(!gesture||gesture.id!==event.pointerId)return;
    const session=gesture;study.dataset.lastGesture=session.kind;endCapture();
    if(session.kind==='flower'){persistRecord(session.index,{position:actors[session.index].group.position.toArray()});ui.renderMemories();announce(records[session.index].title+' placed.');}
    if(session.kind==='connection')releaseRelated(session.index);
    if(session.kind==='pending'){
      const hit=hitFlower(event);
      if(session.focused&&hit<0){if(fusion)separateFusion();else leaveFocus();}
      else if(hit===session.index&&hit>=0){
        if(connections?.items.has(hit))selectConnection(records[hit].id);
        else requestFocus(hit);
      }
    }
    if(!focus&&!plant)$('hint').textContent=GARDEN_HINT;
  });
  canvas.addEventListener('pointercancel', cancelGesture);
  canvas.addEventListener('lostpointercapture', () => { if (gesture) cancelGesture(); });
  canvas.addEventListener('pointerleave', () => { if (!gesture){hover=-1;delete canvas.dataset.previewHover;} });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    if (focus || gesture || plant || gardenPinching) return;
    if(bodyGrab)releaseBodyGrab(true);bodyTarget=null;delete study.dataset.bodyTarget;
    Object.assign(goal,wheelGardenView(event,goal,innerHeight));
    guidance.interaction();
  }, { passive: false });
  canvas.addEventListener('gesturestart', event => {
    if(focus||gesture||plant)return;
    event.preventDefault();gardenPinching=true;gardenPinchScale=1;
    if(bodyGrab)releaseBodyGrab(true);bodyTarget=null;delete study.dataset.bodyTarget;
  }, {passive:false});
  canvas.addEventListener('gesturechange', event => {
    if(!gardenPinching||focus||gesture||plant||!Number.isFinite(event.scale)||event.scale<=0)return;
    event.preventDefault();Object.assign(goal,zoomGardenView(goal,event.scale/gardenPinchScale));
    gardenPinchScale=event.scale;guidance.interaction();
  }, {passive:false});
  canvas.addEventListener('gestureend', event => {
    if(gardenPinching)event.preventDefault();gardenPinching=false;gardenPinchScale=1;
  }, {passive:false});

  $('back').addEventListener('click', () => {
    queued = null;
    if(fusion)separateFusion();
    else if(connections&&!connections.returning)clearConnections();
    else leaveFocus();
  });
  $('home').addEventListener('click',resetView);
  $('sound-toggle').addEventListener('click',async()=>{
    try{await audio.setEnabled(!audio.state.enabled);$('sound-toggle').setAttribute('aria-pressed',String(audio.state.enabled));$('sound-toggle').setAttribute('aria-label',audio.state.enabled?'Turn off music and sound effects':'Turn on music and sound effects');}
    catch(error){announce('Sound is unavailable. The garden still works.');}
  });
  $('bloom').addEventListener('input', event => {
    if(focus&&study.dataset.viewPhase==='focused'){
      focus.previewBloom=Number(event.target.value)/100;focus.savedBloom=focus.previewBloom;
      persistRecord(focus.index,{parameters:{...records[focus.index].parameters,openness:focus.previewBloom}});
      ui.renderMemories();
    }
  });
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if(!$('memories-panel').hidden){ui.toggleMemories(false);return;}
      if(plant){cancelPlant();return;}
      if(fusion){separateFusion();return;}
      if (gesture) cancelGesture();
      else if (focus) { queued = null; if(connections&&!connections.returning)clearConnections();else if (focus.direction < 0) restoreFocus(); else leaveFocus(); }
      return;
    }
    if (document.activeElement !== canvas || focus || plant) return;
    if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-','r','R'].includes(event.key)) event.preventDefault();
    if (event.key === 'ArrowLeft') goal.theta += .11;
    if (event.key === 'ArrowRight') goal.theta -= .11;
    if (event.key === 'ArrowUp') goal.phi = clamp(goal.phi - .07, VIEW_LIMITS.minPhi, VIEW_LIMITS.maxPhi);
    if (event.key === 'ArrowDown') goal.phi = clamp(goal.phi + .07, VIEW_LIMITS.minPhi, VIEW_LIMITS.maxPhi);
    if (event.key === '+' || event.key === '=') goal.radius = clamp(goal.radius - .6, VIEW_LIMITS.minRadius, VIEW_LIMITS.maxRadius);
    if (event.key === '-') goal.radius = clamp(goal.radius + .6, VIEW_LIMITS.minRadius, VIEW_LIMITS.maxRadius);
    if (event.key.toLowerCase() === 'r') resetView();
  });
  const cancelViewInput=()=>{cancelGesture();gardenPinching=false;gardenPinchScale=1;};
  window.addEventListener('blur', cancelViewInput);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelViewInput(); last = performance.now(); });
  window.addEventListener('resize', () => {
    cancelGesture();
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
    queueFocusLayout();
  });

  const GARDEN_HINT='Drag or swipe the background to look around · Pinch to zoom';
  const connectionPoints=new Float32Array(4*24*2*3), dustPoints=new Float32Array(16*3);
  const connectionGeometry=new THREE.BufferGeometry();
  connectionGeometry.setAttribute('position',new THREE.BufferAttribute(connectionPoints,3));connectionGeometry.setDrawRange(0,0);
  const connectionLine=new THREE.LineSegments(connectionGeometry,new THREE.LineBasicMaterial({color:'#ffd7ab',transparent:true,opacity:.24,depthWrite:false}));
  connectionLine.raycast=()=>{};scene.add(connectionLine);
  const dustGeometry=new THREE.BufferGeometry();dustGeometry.setAttribute('position',new THREE.BufferAttribute(dustPoints,3));dustGeometry.setDrawRange(0,0);
  const connectionDust=new THREE.Points(dustGeometry,new THREE.PointsMaterial({color:'#ffe1ae',size:.035,transparent:true,opacity:.8,depthWrite:false,blending:THREE.AdditiveBlending}));
  connectionDust.raycast=()=>{};scene.add(connectionDust);
  const fusionGlow=new THREE.PointLight('#ffd1a1',0,4,2);scene.add(fusionGlow);
  scene.traverse(object=>{
    if(object.isLight){object.layers.enable(1);object.shadow?.camera.layers.enable(1);}
  });
  function headFor(actor){actor.group.updateWorldMatrix(true,true);return actor.blossom.getWorldPosition(new THREE.Vector3());}
  function limitPosition(point){const r=Math.hypot(point.x,point.z);if(r>POSITION_RADIUS){point.x*=POSITION_RADIUS/r;point.z*=POSITION_RADIUS/r;}point.y=0;return point;}
  function freePosition(){
    let best=new THREE.Vector3(),clearance=-1;
    for(let i=0;i<55;i++){
      const a=(records.length+i)*2.399963,r=.8+((i*17+records.length*7)%31)/31*2.7;
      const p=new THREE.Vector3(Math.cos(a)*r,0,Math.sin(a)*r);
      const gap=Math.min(...records.map(record=>Math.hypot(record.position[0]-p.x,record.position[2]-p.z)),6);
      if(gap>clearance){best=p;clearance=gap;}
    }return best.toArray();
  }
  function syncRecords(){
    if(focus){pendingAction=syncRecords;leaveFocus();return;}
    const latest=store.list();
    for(const record of latest){
      const i=records.findIndex(r=>r.id===record.id);
      if(i<0){records.push(record);actors.push(makeActor(record,records.length-1));}
      else if(JSON.stringify(records[i])!==JSON.stringify(record)){records[i]=record;disposeActor(actors[i]);actors[i]=makeActor(record,i);}
    }
    ui.renderMemories();atmosphere.updatePlanting?.(records);
    study.dataset.flowerCount=String(records.length);
  }
  function hitPreview(event){
    if(!plant)return false;
    pointerRay(event);return raycaster.intersectObject(plant.actor.rootedPose.pivot,true).length>0;
  }
  function setPreviewShape(patch,interacted=false){
    if(!plant||plant.direction<0||plant.aiPending)return;
    const previous=plant.values.parameters,next={...previous,...patch};
    const safe=plant.actor.rootedPose.constrain(next.tilt,next.tiltAzimuth,next.yaw??0);
    Object.assign(next,safe);
    const from=leanVector(previous),to=leanVector(next);
    const changed=Math.hypot(from.x-to.x,from.y-to.y)>1e-5||Math.abs(next.openness-previous.openness)>1e-7;
    Object.assign(previous,next);ui.setPlantShape({...patch,...safe});
    if(interacted&&changed)guidance.finishPlantInteraction();
  }
  function beginPlant(values){
    if(focus){ui.closePlant();pendingAction=()=>ui.startPlant();leaveFocus();return;}
    if(plant){const fresh=values.draftId&&values.draftId!==plant.id;previewPlant(values);if(fresh)guidance.beginPlant();return;}
    cancelGesture();ui.toggleMemories(false);
    if(bodyGrab)releaseBodyGrab(true);
    if(bodyOwner!==null){saveBodyBloom();bodyOwner=null;}
    bodyHand=null;body.setContext('blocked');
    const id=values.draftId||crypto.randomUUID(), draft={id,title:'A new memory',thought:'',form:values.form,color:values.color,tint:'#dec1f4',
      parameters:{...values.parameters,seed:seedFor(id)},position:[0,0,0]};
    plant={id,values,actor:makeActor(draft,-1),amount:0,direction:1,position:camera.position.clone(),quaternion:camera.quaternion.clone(),
      up:camera.up.clone(),target:target.clone(),orbit:{...orbit},seed:draft.parameters.seed,switchedAt:time-1};
    $('plant-toggle').disabled=true;study.dataset.mode='plant';phase('planting');$('hint').textContent=PLANT_HINT;canvas.setAttribute('aria-label','Flower preview. Drag the flower in any direction to tilt, or use the Flower settings controls.');
    guidance.beginPlant();
    audio.event('plant',[0,1.7,0],plant.seed);
  }
  function previewPlant(values){
    if(!plant||plant.direction<0)return;
    const previous=plant.values;plant.values=values;
    const fresh=values.draftId&&values.draftId!==plant.id;
    if(fresh){plantGeneration.cancel();plant.aiPending=false;ui.setPlantAIState({});if(gesture?.kind==='preview')endCapture();plant.id=values.draftId;plant.seed=seedFor(plant.id);previewInput.reset();}
    if(fresh||previous.form!==values.form||previous.color!==values.color){
      disposeActor(plant.actor);
      plant.actor=makeActor({id:plant.id,title:'A new memory',form:values.form,color:values.color,position:[0,0,0],
        parameters:{...values.parameters,seed:plant.seed}},-1);plant.switchedAt=time;
    }
    const actor=plant.actor,p=values.parameters;
    setActorHeight(actor,p.height);actor.group.scale.setScalar(p.scale);actor.baseScale=p.scale;actor.tiltValue=p.tilt;actor.tiltAzimuthValue=p.tiltAzimuth??0;actor.baseYaw=p.yaw??0;
    setPreviewShape({});
    actor.materials.forEach(({material,petal})=>{if(petal)material.transmission=p.transparency;});
  }
  function cancelPlant(){
    if(!plant)return;
    plantGeneration.cancel();plant.aiPending=false;ui.setPlantAIState({});
    previewInput.reset();guidance.endPlant();delete canvas.dataset.previewHover;plant.direction=-1;ui.closePlant();$('hint').textContent='Returning to your garden…';
  }
  function updatePlant(delta){
    const current=plant;current.amount=clamp(current.amount+current.direction*delta/(reduced ? .12 : 1.2));
    const amount=ease(current.amount),actor=current.actor;
    const looking=new THREE.Vector3(0,current.values.parameters.height*.72,0);
    const end=looking.clone().add(new THREE.Vector3(4.6,2.6,5.0));
    camera.position.copy(current.position).lerp(end,amount);camera.position.y+=Math.sin(Math.PI*amount)*.5;
    camera.lookAt(current.target.clone().lerp(looking,amount));
    camera.setViewOffset(innerWidth,innerHeight,-innerWidth*.12*amount,0,innerWidth,innerHeight);
    actor.currentBloom=THREE.MathUtils.lerp(actor.currentBloom,current.values.parameters.openness,1-Math.exp(-delta*12));actor.setOpenness(actor.currentBloom);
    const safe=actor.rootedPose.constrain(current.values.parameters.tilt,current.values.parameters.tiltAzimuth,current.values.parameters.yaw??0);
    if(safe.tilt<current.values.parameters.tilt-1e-4){Object.assign(current.values.parameters,safe);ui.setPlantShape(safe);}
    actor.rootedPose.update(current.values.parameters.tilt,current.values.parameters.yaw??0,delta,current.values.parameters.tiltAzimuth);
    actor.group.scale.setScalar(current.values.parameters.scale*(.82+.18*ease(clamp((time-current.switchedAt)/.35))));
    study.dataset.previewForm=current.values.form;study.dataset.previewBloom=actor.currentBloom.toFixed(3);study.dataset.previewYaw=actor.group.rotation.y.toFixed(4);study.dataset.previewTilt=actor.rootedPose.tilt.toFixed(4);study.dataset.previewAzimuth=actor.rootedPose.azimuth.toFixed(4);
    if(frameNumber%8===0){study.dataset.previewRoot=actor.group.position.toArray().map(v=>v.toFixed(4)).join(',');const tip=headFor(actor).project(camera);study.dataset.previewHead=[(tip.x+1)*innerWidth/2,(1-tip.y)*innerHeight/2].map(v=>v.toFixed(2)).join(',');}
    if(current.amount===0&&current.direction<0){
      disposeActor(actor);camera.position.copy(current.position);camera.quaternion.copy(current.quaternion);camera.up.copy(current.up);
      target.copy(current.target);Object.assign(orbit,current.orbit);Object.assign(goal,current.orbit);camera.clearViewOffset();
      plant=null;canvas.setAttribute('aria-label',GARDEN_CANVAS_LABEL);$('plant-toggle').disabled=false;study.dataset.mode='garden';delete study.dataset.previewForm;delete study.dataset.previewBloom;delete study.dataset.previewYaw;delete study.dataset.previewTilt;delete study.dataset.previewAzimuth;delete study.dataset.previewRoot;delete study.dataset.previewHead;phase('garden');body.setContext('garden');$('hint').textContent=GARDEN_HINT;
      if(pendingAction){const action=pendingAction;pendingAction=null;action();}
    }
    return amount*.65;
  }
  async function commitPlant(values,{withoutAI=false}={}){
    if(!plant||plant.direction<0||plant.aiPending)return;
    if(!values.thought){$('plant-feedback').textContent='Write a moment you would like to keep.';return;}
    const current=plant,draftId=current.id;
    // Freeze the submitted draft. A late response may never plant a newer draft.
    values={...values,parameters:{...values.parameters}};
    if(gesture?.kind==='preview')endCapture();previewInput.reset();delete canvas.dataset.previewHover;
    const request=plantGeneration.start();current.aiPending=true;
    ui.setPlantAIState({pending:true});
    try{
      const generated=withoutAI?{title:'Your memory'}:await memoryAI.title(values.thought,{signal:request.controller.signal});
      if(!running||plant!==current||current.id!==draftId||current.direction<0||!plantGeneration.current(request))return;
      values={...values,title:generated.title,...(!withoutAI?{titleSource:'openai'}:{})};
      plant.actor.setOpenness(values.parameters.openness);plant.actor.currentBloom=values.parameters.openness;
      const safe=plant.actor.rootedPose.constrain(values.parameters.tilt,values.parameters.tiltAzimuth,values.parameters.yaw??0);
      values={...values,parameters:{...values.parameters,...safe}};ui.setPlantShape(safe);
      if(values.nickname)store.setNickname(values.nickname);
      const record=store.create({...values,id:plant.id,parameters:{...values.parameters,seed:plant.seed},position:freePosition()});
      records.push(record);const actor=makeActor(record,records.length-1);actor.plantedAt=time;actors.push(actor);
      ui.renderMemories();study.dataset.flowerCount=String(records.length);atmosphere.updatePlanting?.(records);
      audio.event('plant',headFor(actor).toArray(),seedFor(record.id));
      announce('Your memory is planted. '+(store.status.persisted?(store.status.mode==='account'?'Saved on this device. Account sync is pending.':'Saved on this computer.'):store.status.message));
      ui.clearPlantDraft();cancelPlant();
    }catch(error){
      if(plant===current&&current.id===draftId&&current.direction>0&&plantGeneration.current(request))
        ui.setPlantAIState({error:error.message+' Your words are still here.',allowWithoutAI:!withoutAI});
    }finally{
      if(plant===current&&current.id===draftId&&plantGeneration.current(request))current.aiPending=false;
    }
  }
  function connectionScale(order,count,actor){
    const frame=focus.frame,slots=connectionPreviewLayout({frame,count});
    const slot=slots[order];if(!slot)return actor.baseScale*.12;
    const depth=camera.position.distanceTo(crownFor(actors[focus.index]));
    return previewWorldRadius(slot.radiusPx,depth,frame.focalPx)/Math.max(.001,measureFlower(actor).radiusPerScale);
  }
  function connectionSlot(order,count,actor,smallScale,center){
    const slot=connectionPreviewLayout({frame:focus.frame,count})[order]||focus.frame.center;
    pointerRay({clientX:slot.x,clientY:slot.y});
    const normal=camera.getWorldDirection(new THREE.Vector3());
    const mainCenter=crownFor(actors[focus.index]);
    const crown=raycaster.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal,mainCenter),new THREE.Vector3())||mainCenter.clone();
    const offset=crownFor(actor).sub(actor.group.position).multiplyScalar(smallScale/actor.group.scale.x);
    return crown.sub(offset);
  }
  function selectConnection(id){
    if(!connections||connections.returning||fusion)return;
    const index=records.findIndex(record=>record.id===id);
    if(!connections.items.has(index))return;
    connections.selected=index;ui.selectConnection(id);
    for(const [i,item]of connections.items)item.label.dataset.selected=String(i===index);
    study.dataset.relatedSelected=id;
  }
  function toggleConnections(){
    if(!focus||focus.amount<1||fusion||connections?.returning)return;
    if(connections){clearConnections();return;}
    const matches=rankConnections(records[focus.index],records,3);
    const center=headFor(actors[focus.index]),items=new Map();
    for(let j=0;j<matches.length;j++){
      const match=matches[j],index=records.findIndex(r=>r.id===match.record.id);if(index<0||index===focus.index)continue;
      const actor=actors[index],scale=connectionScale(j,matches.length,actor),position=connectionSlot(j,matches.length,actor,scale,center);
      const presentation=connectionPreviewLayout({frame:focus.frame,count:matches.length})[j];
      const label=document.createElement('button');label.className='related-label';label.type='button';label.dataset.relatedId=records[index].id;
      label.setAttribute('aria-label','Select '+match.record.title);
      const name=document.createElement('strong');name.textContent=match.record.title;
      label.append(name);label.addEventListener('click',()=>selectConnection(match.record.id));$('related-labels').append(label);
      items.set(index,{origin:actor.group.position.clone(),scale:actor.baseScale,slot:position,smallScale:scale,presentation,savedBloom:actor.currentBloom,warmth:0,label,match,returningAt:null});
    }
    connections={items,amount:0,returning:false,selected:items.keys().next().value??-1};
    ui.setConnections(matches,selectConnection);
    if(connections.selected>=0)selectConnection(records[connections.selected].id);
    study.dataset.connections='gathering';$('back').textContent='← Back to Memory';
    $('hint').textContent='';body.setContext('connections');
    audio.event('bloom',center.toArray(),seedFor(records[focus.index].id));
  }
  function resetConnectionUI(){
    ui.clearConnections();delete study.dataset.dropReady;delete study.dataset.relatedSelected;
    $('back').textContent='← Back to Garden';
    $('hint').textContent=focus?'Explore the petals · Adjust the bloom · Press Esc to return':GARDEN_HINT;
  }
  function finishConnections(){
    if(!connections)return;
    connections.items.forEach((item,index)=>{
      const actor=actors[index];actor.group.position.copy(item.origin);actor.group.scale.setScalar(item.scale);
      actor.currentBloom=item.savedBloom;actor.setOpenness(item.savedBloom);actor.group.visible=true;item.label.remove();
    });
    connections=null;delete study.dataset.connections;connectionGeometry.setDrawRange(0,0);dustGeometry.setDrawRange(0,0);resetConnectionUI();
  }
  function clearConnections(){
    if(!connections)return;
    if(bodyGrab)releaseBodyGrab(true);
    connections.returning=true;study.dataset.connections='returning';
    connections.items.forEach(item=>{item.label.hidden=true;item.returningAt=null;});
    resetConnectionUI();
  }
  function dragPoint(event,y=0){
    pointerRay(event);const dragPlane=new THREE.Plane(new THREE.Vector3(0,1,0),-y);
    return raycaster.ray.intersectPlane(dragPlane,new THREE.Vector3());
  }
  function relatedReady(index){
    if(!focus||!connections?.items.has(index))return false;
    const first=headFor(actors[index]),second=headFor(actors[focus.index]);
    const a=first.clone().project(camera),b=second.clone().project(camera);
    const pixels=Math.hypot((a.x-b.x)*innerWidth/2,(a.y-b.y)*innerHeight/2);
    return first.distanceTo(second)<.68||pixels<Math.min(80,innerHeight*.12);
  }
  function moveRelated(index,event){
    const item=connections?.items.get(index);if(!item||fusion||connections.returning)return;
    pointerRay(event);
    const center=headFor(actors[focus.index]),normal=camera.getWorldDirection(new THREE.Vector3());
    const point=raycaster.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(normal,center),new THREE.Vector3());
    if(!point)return;
    const actor=actors[index],offset=headFor(actor).sub(actor.group.position);
    actor.group.position.copy(point.sub(offset));item.dragging=true;item.returningAt=null;
    selectConnection(records[index].id);ui.markConnectionInteraction();
    const ready=relatedReady(index);item.label.dataset.ready=String(ready);
    if(ready){study.dataset.dropReady=records[index].id;actors[focus.index].bodyGlow=1;}
    else delete study.dataset.dropReady;
    if(bodyGrab)body.feedback('grabbing',ready?'Release to preview':'Bring it to the main flower');
  }
  function releaseRelated(index){
    const item=connections?.items.get(index);if(!item)return;item.dragging=false;
    delete study.dataset.dropReady;delete item.label.dataset.ready;
    if(relatedReady(index)){ui.markConnectionInteraction();beginFusion(index);return;}
    returnRelated(index);
  }
  function returnRelated(index){
    const item=connections?.items.get(index);if(!item)return;
    item.dragging=false;item.returningAt=time;item.returnFrom=actors[index].group.position.clone();
    delete study.dataset.dropReady;delete item.label.dataset.ready;
  }
  function updateConnections(delta){
    let segment=0,dust=0;
    if(!connections||!focus){connectionGeometry.setDrawRange(0,0);dustGeometry.setDrawRange(0,0);return;}
    const current=connections;current.amount=clamp(current.amount+(current.returning?-1:1)*delta/(reduced ? .12 : 1.7));
    const center=headFor(actors[focus.index]);
    for(const [index,item]of current.items){
      // Complete travel and shrinking while hidden, then reveal the small
      // preview. Returning performs the same sequence in reverse.
      const actor=actors[index],amount=ease(clamp(current.amount/.65));
      if(!item.dragging&&!fusion){
        if(item.returningAt!==null&&!current.returning){
          const t=ease(clamp((time-item.returningAt)/1.1));actor.group.position.copy(item.returnFrom).lerp(item.slot,t);actor.group.position.y+=Math.sin(Math.PI*t)*.24;if(t===1)item.returningAt=null;
        }else actor.group.position.copy(item.origin).lerp(item.slot,amount);
      }else if(current.returning)actor.group.position.copy(item.origin).lerp(item.slot,amount);
      if(item.reflowAt!==undefined&&!current.returning){
        const t=ease(clamp((time-item.reflowAt)/1.1));
        actor.group.scale.setScalar(THREE.MathUtils.lerp(item.reflowFromScale,item.smallScale,t));
        if(t===1){delete item.reflowAt;delete item.reflowFromScale;}
      }else actor.group.scale.setScalar(THREE.MathUtils.lerp(item.scale,item.smallScale,amount));
      const tip=headFor(actor),distance=tip.distanceTo(center),near=clamp(1-distance/1.8);
      item.warmth=THREE.MathUtils.lerp(item.warmth,near,.1);
      if(!fusion){actor.currentBloom=THREE.MathUtils.lerp(item.savedBloom,1,near*.85);actor.setOpenness(actor.currentBloom);}
      const direction=tip.clone().sub(center);actor.group.rotation.z=actor.baseTilt-direction.x*.15*near;actor.group.rotation.x=direction.z*.15*near;
      actors[focus.index].group.rotation.z=actors[focus.index].baseTilt+direction.x*.055*near;
      const visual=crownFor(actor).project(camera),presentation=item.presentation;
      item.label.style.left=clamp((visual.x+1)*innerWidth/2,72,innerWidth-72)+'px';item.label.style.top=clamp((1-visual.y)*innerHeight/2+(presentation?.labelOffset??42),150,innerHeight-45)+'px';
      if(presentation)item.label.style.maxWidth=presentation.labelMaxWidth+'px';
      item.label.hidden=Boolean(current.returning||fusion||current.amount<.9||!presentation);
      if(!current.returning&&!fusion){
        let previous=center.clone();
        for(let s=1;s<=24;s++){
          const t=s/24,p=center.clone().lerp(tip,t);p.y+=Math.sin(Math.PI*t)*.13;
          previous.toArray(connectionPoints,segment*6);p.toArray(connectionPoints,segment*6+3);segment++;previous=p;
        }
        for(let i=0;i<4;i++){
          const t=(time*.23+i*.23+index*.11)%1,p=center.clone().lerp(tip,t);p.y+=Math.sin(Math.PI*t)*.13;p.toArray(dustPoints,dust*3);dust++;
        }
      }
    }
    connectionGeometry.setDrawRange(0,segment*2);connectionGeometry.attributes.position.needsUpdate=true;
    dustGeometry.setDrawRange(0,dust);dustGeometry.attributes.position.needsUpdate=true;
    if(current.amount===1&&!current.returning)study.dataset.connections='gathered';
    if(current.amount===0&&current.returning){
      current.items.forEach((item,index)=>{const actor=actors[index];actor.group.position.copy(item.origin);actor.group.scale.setScalar(item.scale);actor.currentBloom=item.savedBloom;actor.setOpenness(item.savedBloom);item.label.remove();});
      connections=null;delete study.dataset.connections;connectionGeometry.setDrawRange(0,0);dustGeometry.setDrawRange(0,0);resetConnectionUI();
    }
  }
  function beginFusion(index){
    if(fusion||!focus||!connections?.items.has(index)||connections.returning)return;
    const first=records[focus.index],second=records[index],id=crypto.randomUUID();
    let plan;
    try{plan=store.planFusion(first.id,second.id,{id});}
    catch(error){$('connection-feedback').textContent=error.message;return;}
    ui.markConnectionInteraction();delete study.dataset.dropReady;
    const parameters={...plan.parameters,openness:1,tilt:0,tiltAzimuth:0};
    plan={...plan,parameters};
    const actor=makeActor({...plan,title:'A new memory',position:[0,0,0]},-1);
    // Keep one render variant for the whole reveal instead of recompiling at
    // the first transparent frame and again when the flower is fully open.
    actor.materials.forEach(({material})=>{material.transparent=true;material.opacity=0;material.needsUpdate=true;});
    const center=headFor(actors[focus.index]);actor.group.position.copy(center);actor.group.position.y-=parameters.height*parameters.scale;
    actor.group.scale.setScalar(parameters.scale*.72);
    fusion={first:focus.index,second:index,id,actor,parameters,plan,amount:0,direction:1,center,
      otherFrom:actors[index].group.position.clone(),sourceBloom:actors[focus.index].currentBloom,
      otherBloom:actors[index].currentBloom,
      sourceBlossomScale:actors[focus.index].blossom.scale.clone(),otherBlossomScale:actors[index].blossom.scale.clone(),
      performance:{frameMs:[],cpuMs:[]},saved:false,onEnd:null};
    delete study.dataset.fusionPerformance;
    ui.showFusion(first,second,{text:'',title:''},plan);study.dataset.fusion='joining';
    study.dataset.fusionSources=String(plan.fusion?.sourceCount??2);
    study.dataset.fusionForms=(plan.fusion?.baseForms??[plan.form,plan.secondForm]).join('|');
    $('hint').textContent='';
    audio.event('fusion',center.toArray(),seedFor(id));
    generateFusionDraft();
  }
  async function generateFusionDraft(){
    if(!fusion||fusion.direction<0||fusion.saved)return;
    const current=fusion,request=fusionGeneration.start(),expected=ui.fusionValues();
    current.aiPending=true;
    const source=record=>({id:record.id,title:record.title,thought:record.thought});
    const payload={first:source(records[current.first]),second:source(records[current.second]),
      originals:(current.plan.originals??current.plan.sources??[]).map(source)};
    ui.setFusionAIState({pending:true});
    try{
      const draft=await memoryAI.fusion(payload,{signal:request.controller.signal});
      if(!running||fusion!==current||current.direction<0||!fusionGeneration.current(request))return;
      current.aiPending=false;
      if(ui.applyFusionDraft(draft,expected))current.aiTitle=draft.title;
      ui.setFusionAIState({});
    }catch(error){
      if(fusion===current&&current.direction>0&&fusionGeneration.current(request)){
        current.aiPending=false;ui.setFusionAIState({error:error.message+' Write your own reflection, or try again.',retry:true});
      }
    }
  }
  function separateFusion(onEnd=null){
    if(!fusion){onEnd?.();return;}
    if(fusion.direction<0){if(onEnd)fusion.onEnd=onEnd;return;}
    fusionGeneration.cancel();fusion.direction=-1;fusion.onEnd=onEnd;study.dataset.fusion='separating';
    $('fusion-save').disabled=true;
  }
  function updateFusion(delta){
    if(!fusion){fusionGlow.intensity=0;return;}
    const current=fusion;current.amount=clamp(current.amount+current.direction*delta/(reduced ? .12 : 2.25));
    const progress=current.amount;
    const gather=ease(clamp(progress/.42)),emerge=ease(clamp((progress-.18)/.40));
    const bloom=ease(clamp((progress-.40)/.60));
    const size=current.parameters.scale*(.72+.28*emerge);
    current.actor.group.scale.setScalar(size);
    current.actor.group.position.copy(current.center);current.actor.group.position.y-=current.parameters.height*size;
    current.actor.group.rotation.y=current.actor.baseYaw+Math.sin(emerge*Math.PI)*.11;
    current.actor.setOpenness(.045+.955*bloom);current.actor.update(time,delta);
    current.actor.materials.forEach(({material,opacity,transparent,petal})=>{
      material.opacity=opacity*emerge;
      if(petal)material.emissiveIntensity+=Math.sin(Math.PI*bloom)*.065;
    });
    const source=actors[current.first],other=actors[current.second],item=connections?.items.get(current.second);
    // Parents gather and dissolve with a temporary rigid contraction. Only the
    // new flower needs the expensive exact petal opening; stored parent poses
    // and their geometry stay untouched throughout the transition.
    const narrow=1-.48*gather,stretch=1+.08*gather;
    const a=current.sourceBlossomScale,b=current.otherBlossomScale;
    source.blossom.scale.set(a.x*narrow,a.y*stretch,a.z*narrow);
    other.blossom.scale.set(b.x*narrow,b.y*stretch,b.z*narrow);
    if(item){const target=current.center.clone();target.y-=records[current.second].parameters.height*item.smallScale;other.group.position.copy(current.otherFrom).lerp(target,gather);}
    source.group.rotation.y=source.baseYaw+Math.sin(Math.PI*gather)*.10;other.group.rotation.y=other.baseYaw-Math.sin(Math.PI*gather)*.12;
    fusionGlow.position.copy(current.center);fusionGlow.intensity=Math.sin(Math.PI*progress)*.85+.06*emerge;
    if(current.amount===1&&current.direction>0)study.dataset.fusion='joined';
    if(current.amount===0&&current.direction<0){
      source.group.visible=other.group.visible=true;source.group.rotation.y=source.baseYaw;other.group.rotation.y=other.baseYaw;
      source.blossom.scale.copy(current.sourceBlossomScale);other.blossom.scale.copy(current.otherBlossomScale);
      disposeActor(current.actor);fusion=null;delete study.dataset.fusion;delete study.dataset.fusionSources;delete study.dataset.fusionForms;fusionGlow.intensity=0;
      ui.hideFusion(records[current.first]);if(connections&&!connections.returning){ui.setConnections([...connections.items.values()].map(item=>item.match),selectConnection);selectConnection(records[current.second].id);}returnRelated(current.second);
      $('hint').textContent='';
      current.onEnd?.();
    }
  }
  function saveFusion(values){
    if(!fusion||fusion.direction<0||fusion.aiPending||fusion.saved||!values.thought)return;
    fusionGeneration.cancel();
    const current=fusion;current.saved=true;$('fusion-save').disabled=true;
    try{
      const record=store.createFusion(records[current.first].id,records[current.second].id,{
        id:current.id,title:values.title||'Your memory',thought:values.thought,
        ...(values.title&&values.title===current.aiTitle?{titleSource:'openai'}:{}),
        parameters:current.parameters,position:freePosition()});
      records.push(record);const actor=makeActor(record,records.length-1);actors.push(actor);actor.plantedAt=time;
      ui.renderMemories();atmosphere.updatePlanting?.(records);study.dataset.flowerCount=String(records.length);
      $('fusion-feedback').textContent=store.status.persisted?'Memory saved.':store.status.message;
      announce(store.status.persisted?'A new memory is saved.':store.status.message);
      const next=records.length-1;
      separateFusion(()=>{queued=next;leaveFocus();});
    }catch(error){current.saved=false;$('fusion-save').disabled=false;$('fusion-feedback').textContent=error.message;}
  }
  function releaseBodyGrab(cancel=false){
    if(!bodyGrab)return;
    const current=bodyGrab;bodyGrab=null;
    if(current.related){if(cancel)returnRelated(current.index);else releaseRelated(current.index);}
    else{
      persistRecord(current.index,{position:actors[current.index].group.position.toArray()});ui.renderMemories();
      if(!cancel)body.feedback('success','Flower placed');
    }
    delete study.dataset.bodyGrabbed;delete study.dataset.dropReady;
  }
  function saveBodyBloom(){
    if(bodyOwner===null||!records[bodyOwner])return;
    const actor=actors[bodyOwner];
    if(Math.abs(records[bodyOwner].parameters.openness-actor.currentBloom)<.008)return;
    persistRecord(bodyOwner,{parameters:{...records[bodyOwner].parameters,openness:actor.currentBloom}});
    if(focus?.index===bodyOwner)focus.savedBloom=actor.currentBloom;
    ui.renderMemories();
  }
  function showBodyCursor(element,hand){
    element.hidden=!hand;
    if(!hand)return;
    const x=hand.x,y=hand.y;
    element.style.left=x*innerWidth+'px';element.style.top=y*innerHeight+'px';
    element.dataset.pinching=String(Boolean(hand.grabbing));
    element.dataset.grabbing=String(Boolean(hand.grabbing));
    element.dataset.pending=String(Boolean(hand.pinchPending));
    delete element.dataset.target;delete element.dataset.dropReady;
  }
  function updateBody(now,delta){
    const nextContext=plant?'blocked':focus?(connections&&!connections.returning?'connections':'focus'):'garden';
    ui.setBodyHint(body.active);
    if(nextContext!==bodyContext){
      if(bodyGrab)releaseBodyGrab(true);saveBodyBloom();bodyOwner=null;
      bodyContext=nextContext;body.setContext(nextContext);bodyHand=null;bodyTarget=null;bodyResumeAt=now+250;
    }
    actors.forEach(actor=>actor.bodyGlow*=Math.exp(-delta*3));
    const cursor=$('hand-cursor');
    study.dataset.bodyInteraction=!body.active?'inactive':plant?'blocked':nextContext==='focus'?'bloom':nextContext==='connections'?'combine':'move';
    if(plant||!body.active){cursor.hidden=true;if(bodyGrab)releaseBodyGrab(true);if(bodyOwner!==null){saveBodyBloom();bodyOwner=null;}bodyTarget=null;delete study.dataset.bodyTarget;return;}
    const sample=body.read(now);
    if(!sample){
      cursor.hidden=true;
      // Losing tracking cancels a fusion drop; only a deliberate release may combine.
      if(bodyGrab)releaseBodyGrab(true);
      if(bodyOwner!==null){saveBodyBloom();bodyOwner=null;}bodyHand=null;bodyTarget=null;delete study.dataset.bodyTarget;return;
    }
    if(gesture||fusion||(focus&&focus.amount<1)||!$('memories-panel').hidden||study.dataset.accountOpen==='true'){
      cursor.hidden=true;if(bodyGrab)releaseBodyGrab(true);bodyTarget=null;delete study.dataset.bodyTarget;return;
    }
    if(now<bodyResumeAt)return;
    const hands=sample.hands||[sample];
    const hand=bodyGrab?hands.find(value=>value.id===bodyGrab.handId):sample;
    if(!hand){if(bodyGrab)releaseBodyGrab(true);bodyTarget=null;delete study.dataset.bodyTarget;return;}
    bodyHand=hand;showBodyCursor(cursor,hand);
    body.display({x:hand.x,y:hand.y,opacity:1});
    if(hand.tracking===false){body.feedback('tracking','Keep your hand in view');return;}
    const event={clientX:hand.x*innerWidth,clientY:hand.y*innerHeight};
    const pending=Boolean(hand.pinchPending),releasing=Boolean(hand.pinchReleasing);
    // Reading a flower owns only its bloom. A forming or held pinch is neutral
    // here, and never starts a move or changes flower openness accidentally.
    if(nextContext==='focus'){
      bodyTarget=null;delete study.dataset.bodyTarget;
      if(pending||releasing||hand.grabbing||hand.pinch>.35)return;
      bodyOwner=focus.index;const actor=actors[focus.index];actor.bodyGlow=1;
      const previous=actor.currentBloom;
      actor.currentBloom=THREE.MathUtils.lerp(previous,hand.openness,1-Math.exp(-delta*8));actor.setOpenness(actor.currentBloom);
      focus.previewBloom=actor.currentBloom;$('bloom').value=Math.round(actor.currentBloom*100);
      if(Math.abs(previous-actor.currentBloom)>.006)body.feedback('success','Open hand to bloom · Fist to close');
      if(now-bodyLastSave>1000){saveBodyBloom();bodyLastSave=now;}return;
    }
    const aim={clientX:(hand.aimX??hand.x)*innerWidth,clientY:(hand.aimY??hand.y)*innerHeight};
    let closest=-1,distance=Math.min(135,innerHeight*.18);
    const candidates=nextContext==='connections'?[...connections.items.keys()]:actors.map((_,i)=>i);
    for(const i of candidates){
      const p=headFor(actors[i]).project(camera);
      if(p.z< -1||p.z>1)continue;
      const gap=Math.hypot(aim.clientX-(p.x+1)*innerWidth/2,aim.clientY-(1-p.y)*innerHeight/2);
      if(gap<distance){distance=gap;closest=i;}
    }
    cursor.dataset.target=String(closest>=0);
    if(bodyGrab){
      if(!hand.grabbing){
        if(hand.releaseConfirmed){releaseBodyGrab();bodyTarget=null;delete study.dataset.bodyTarget;}
        else body.feedback('tracking','Separate thumb and index to release');
        return;
      }
      if(hand.fist||hand.pinchUncertain||releasing){body.feedback('tracking','Separate thumb and index to release');return;}
      if(bodyGrab.related){moveRelated(bodyGrab.index,event);cursor.dataset.dropReady=String(relatedReady(bodyGrab.index));}
      else{
        const offset=bodyGroundDelta(event.clientX-bodyGrab.x,event.clientY-bodyGrab.y,bodyGrab.view);
        actors[bodyGrab.index].group.position.copy(limitPosition(bodyGrab.position.clone().add(new THREE.Vector3().fromArray(offset))));
        body.feedback('grabbing','Move your hand · Release to place');
      }
      actors[bodyGrab.index].bodyGlow=1;return;
    }
    if(bodyTarget?.handId!==hand.id)bodyTarget=null;
    if(!pending&&!hand.grabbing&&!releasing){
      if(closest<0){bodyTarget=null;delete study.dataset.bodyTarget;return;}
      if(!bodyTarget||bodyTarget.index!==closest)bodyTarget={handId:hand.id,index:closest,at:now,locked:false};
      if(now-bodyTarget.at>=80)bodyTarget.locked=true;
      study.dataset.bodyTarget=records[closest].id;actors[closest].bodyGlow=Math.max(actors[closest].bodyGlow,.65);
      body.feedback('ready','Point at a flower · Pinch to pick up');return;
    }
    // Freeze the pre-pinch target before the index tip moves to the contact
    // midpoint. A pinch begun off-target cannot catch a different flower later.
    const targetIndex=bodyTarget?.locked?bodyTarget.index:-1;
    if(targetIndex>=0){actors[targetIndex].bodyGlow=1;cursor.dataset.target='true';}
    if(pending){body.feedback('ready',targetIndex>=0?'Pinch to hold this flower':'Point at a flower before pinching');return;}
    if(hand.grabbing){
      if(targetIndex>=0&&(!focus||connections?.items.has(targetIndex))){
        saveBodyBloom();bodyOwner=null;
        bodyGrab={index:targetIndex,handId:hand.id,related:Boolean(focus),x:event.clientX,y:event.clientY,
          view:{theta:orbit.theta,radius:camera.position.distanceTo(actors[targetIndex].group.position),fov:camera.fov,height:innerHeight},
          position:actors[targetIndex].group.position.clone()};
        study.dataset.bodyGrabbed=records[targetIndex].id;actors[targetIndex].bodyGlow=1;
        if(focus)selectConnection(records[targetIndex].id);
        body.feedback('grabbed',focus?'Bring it to the main flower':'Flower held');
      }else body.feedback('ready','Open your hand · Point at a flower · Pinch');
      return;
    }
  }

  function focusVisibility(index,amount){
    if(!focus||index===focus.index)return 1;
    const item=connections?.items.get(index);
    if(!item)return 1-ease(clamp(amount/.52));
    if(!item.presentation)return 0;
    // Related flowers only appear after their travel and shrink are almost
    // complete; their original large crowns never cross the reading view.
    return .92*ease(clamp((connections.amount-.65)/.35));
  }

  function frame(now) {
    if(!running)return;
    const fusionPerformance=fusion?.direction>0&&fusion.amount<1?fusion.performance:null;
    const frameStarted=fusionPerformance?performance.now():0,frameInterval=now-last;
    const delta=Math.min((now-last)/1000,.05);last=now;
    if(!document.hidden){
      time+=delta;
      if(remoteRecordsPending&&!focus&&!plant&&!fusion&&!gesture&&!bodyGrab&&
        !(body.active&&(bodyHand?.pinchPending||bodyHand?.grabbing||bodyHand?.pinchReleasing))){
        remoteRecordsPending=false;syncRecords();
      }
      applyPendingFocusLayout();
      actors.forEach((actor,index)=>{
        actor.rootedPose.update(actor.tiltValue,actor.baseYaw,delta,actor.tiltAzimuthValue);actor.group.rotation.x=0;actor.group.rotation.z=actor.baseTilt;
        actor.setSelected(focus?focus.index===index||connections?.items.has(index):hover===index||actor.bodyGlow>.15);
        actor.update(time,delta);
        if(!focus&&!plant&&time-actor.plantedAt<1.3)actor.group.scale.setScalar(actor.baseScale*Math.max(.03,ease(clamp((time-actor.plantedAt)/1.3))));
      });
      let amount=0;
      if(plant){amount=updatePlant(delta);plant?.actor.update(time,delta);}
      else if(focus)amount=updateFocus(delta);
      else{const smoothing=reduced?1:1-Math.exp(-delta*10);for(const key of ['theta','phi','radius'])orbit[key]=THREE.MathUtils.lerp(orbit[key],goal[key],smoothing);orbitCamera();}
      updateConnections(delta);updateFusion(delta);updateBody(now,delta);
      actors.forEach((actor,index)=>{
        const ringOpacity=study.dataset.dropReady&&focus?.index===index ? .48 : !focus&&!plant&&(hover===index||gesture?.index===index||actor.bodyGlow>.15) ? .36 : 0;
        actor.ring.material.opacity=THREE.MathUtils.lerp(actor.ring.material.opacity,ringOpacity,.12);
        const related=connections?.items.has(index)&&!connections.returning;
        const dim=(focus&&focus.index!==index?(related ? .55 : amount):plant ? .75 : 0);
        const focusOpacity=focusVisibility(index,amount);
        const fade=focusOpacity*(fusion&&(fusion.first===index||fusion.second===index)?1-ease(clamp(fusion.amount/.58)):1)*(plant?1-ease(plant.amount):1);
        actor.group.visible=fade>.015;
        actor.rootShadow.material.uniforms.uOpacity.value=fade*(focus?1-amount:1);
        actor.materials.forEach(({material,color,intensity,specular,animatedEmission,opacity,transparent,depthWrite,petal})=>{
          material.color.copy(color).lerp(dimColor,dim*.55);
          material.envMapIntensity=intensity*(1-dim*.68);if(material.isMeshPhysicalMaterial)material.specularIntensity=specular*(1-dim*.7);
          if(animatedEmission)material.emissiveIntensity*=1-dim*.75;
          if(petal&&related)material.emissiveIntensity+=connections.items.get(index).warmth*.10;
          if(petal&&actor.bodyGlow)material.emissiveIntensity+=actor.bodyGlow*.075;
          material.opacity=opacity*fade;material.depthWrite=fade<.999?false:depthWrite;
          if(material.transparent!==(transparent||fade<.999)){material.transparent=transparent||fade<.999;material.needsUpdate=true;}
        });
        if(frameNumber%8===0){
          const button=document.querySelector('[data-flower-id="'+CSS.escape(records[index].id)+'"]');
          const projected=headFor(actor).project(camera);
          if(button){
            button.dataset.worldX=actor.group.position.x.toFixed(4);button.dataset.worldZ=actor.group.position.z.toFixed(4);button.dataset.screenX=((projected.x+1)*innerWidth/2).toFixed(1);button.dataset.screenY=((1-projected.y)*innerHeight/2).toFixed(1);button.dataset.openness=actor.currentBloom.toFixed(3);
            button.dataset.visible=String(actor.group.visible);button.dataset.focusOpacity=focusOpacity.toFixed(3);button.dataset.renderScale=actor.group.scale.x.toFixed(4);
            if(actor.focusMetric){
              const center=crownFor(actor),screen=center.clone().project(camera),depth=-center.clone().applyMatrix4(camera.matrixWorldInverse).z;
              const radius=actor.focusMetric.radiusPerScale*actor.group.scale.x,focal=innerHeight/(2*Math.tan(camera.fov*Math.PI/360));
              const radiusPx=focus?.index===index?projectedCrownRadius(actor.focusMetric,depth,actor.group.scale.x,focal):focal*radius/Math.sqrt(Math.max(.001,depth*depth-radius*radius));
              button.dataset.crownX=((screen.x+1)*innerWidth/2).toFixed(1);button.dataset.crownY=((1-screen.y)*innerHeight/2).toFixed(1);button.dataset.screenRadius=radiusPx.toFixed(1);
            }
            button.setAttribute('aria-description',formLabel(records[index].form)+', '+Math.round(actor.currentBloom*100)+'% open.');
          }
        }
      });
      courtyard.visible=true;study.dataset.focusGardenOpacity='1.000';
      courtyardMaterials.forEach((base,material)=>{
        material.color.copy(base.color).multiplyScalar(1-amount*.68);material.opacity=base.opacity;
        material.depthWrite=base.depthWrite;
        if(material.transparent!==base.transparent){material.transparent=base.transparent;material.needsUpdate=true;}
      });
      scene.fog.near=13;scene.fog.far=29;
      surfaceDetail.update(amount,camera);atmosphere.update(amount,camera);
      moteSeeds.forEach((seed,i)=>{motePositions[i*3]=seed[0]+Math.sin(time*.14+i)*.09;motePositions[i*3+1]=seed[1]+Math.sin(time*.22+i*1.2)*.1;motePositions[i*3+2]=seed[2]+Math.cos(time*.13+i)*.08;});
      moteGeometry.attributes.position.needsUpdate=true;
      if(frameNumber%4===0)audio.update({camera,flowers:actors.map((actor,i)=>({id:records[i].id,position:headFor(actor).toArray(),openness:actor.currentBloom})),focusId:focus?records[focus.index].id:null,fusion:fusion?{amount:fusion.amount,sourceIds:[records[fusion.first].id,records[fusion.second].id],position:headFor(actors[fusion.first]).toArray()}:null,time});
      if(frameNumber%8===0){study.dataset.cameraPosition=camera.position.toArray().map(n=>n.toFixed(5)).join(',');study.dataset.orbit=[orbit.theta,orbit.phi,orbit.radius].map(n=>n.toFixed(5)).join(',');study.dataset.frame=String(frameNumber);study.dataset.flowerCount=String(actors.length);study.dataset.audioContext=audio.state.contextState;study.dataset.audioVoices=String(audio.state.voices);study.dataset.musicState=audio.state.musicState;study.dataset.musicTime=String(audio.state.musicCurrentTime);study.dataset.musicReady=String(audio.state.musicReadyState);study.dataset.musicLoop=String(audio.state.musicLoop);study.dataset.musicVolume=String(audio.state.musicVolume);}
      const isolated=Boolean(focus);
      camera.layers.set(0);if(!isolated)camera.layers.enable(1);
      flowerFocusPass.enabled=isolated;
      if(isolated){foregroundCamera.copy(camera);foregroundCamera.layers.set(1);}
      study.dataset.focusRender=isolated?'foreground':'garden';
      composer.render();frameNumber++;
      if(fusionPerformance){
        fusionPerformance.frameMs.push(frameInterval);fusionPerformance.cpuMs.push(performance.now()-frameStarted);
        if(fusion?.amount===1){
          const percentile=(values,p)=>[...values].sort((a,b)=>a-b)[Math.min(values.length-1,Math.floor(values.length*p))];
          study.dataset.fusionPerformance=JSON.stringify({frames:fusionPerformance.frameMs.length,
            frameMedianMs:+percentile(fusionPerformance.frameMs,.5).toFixed(2),frameP95Ms:+percentile(fusionPerformance.frameMs,.95).toFixed(2),
            cpuMedianMs:+percentile(fusionPerformance.cpuMs,.5).toFixed(2),cpuP95Ms:+percentile(fusionPerformance.cpuMs,.95).toFixed(2)});
        }
      }
    }
    requestAnimationFrame(frame);
  }
  // Compile the new glass and parent dissolve variants before interaction.
  // Retaining this off-scene owner keeps the GPU programs cached for the first
  // fusion as well as later ones; it is disposed with the rest of the scene.
  const fusionWarmup=createGlassFlower({form:'sunflower',secondForm:'waterlily',color:'peach',secondaryColor:'blue',openness:0,seed:0});
  fusionWarmup.group.traverse(object=>{if(object.material){object.material.transparent=true;object.material.needsUpdate=true;}});
  const sourceTransparency=new Map();
  actors.forEach(actor=>actor.materials.forEach(({material})=>{sourceTransparency.set(material,material.transparent);material.transparent=true;material.needsUpdate=true;}));
  courtyardMaterials.forEach((base,material)=>{sourceTransparency.set(material,base.transparent);material.transparent=true;material.needsUpdate=true;});
  const previousTarget=renderer.getRenderTarget();
  renderer.setRenderTarget(composer.renderTarget1);
  try{
    await renderer.compileAsync(fusionWarmup.group,camera,scene);
    await renderer.compileAsync(scene,camera);
    sourceTransparency.forEach((transparent,material)=>{material.transparent=transparent;material.needsUpdate=true;});
    await renderer.compileAsync(scene,camera);
  }finally{renderer.setRenderTarget(previousTarget);}
  study.dataset.renderState = 'ready';
  study.dataset.flowerCount = String(actors.length);
  $('loading').hidden = true;
  requestAnimationFrame(frame);
  window.addEventListener('pagehide', () => {
    plantGeneration.cancel();fusionGeneration.cancel();
    if(bodyGrab)releaseBodyGrab(true);saveBodyBloom();
    running = false;
    stopAccountIdentity();stopRemoteRecords();accountUI.dispose();store.dispose?.();accountChangeCleanup=()=>{};
    focusLayoutResize.disconnect();focusLayoutState.disconnect();
    actors.forEach(disposeActor);if(plant)disposeActor(plant.actor);if(fusion)disposeActor(fusion.actor);fusionWarmup.dispose();
    previewInput.dispose();guidance.dispose();body.dispose();audio.dispose();connectionLine.geometry.dispose();connectionLine.material.dispose();connectionDust.geometry.dispose();connectionDust.material.dispose();
    atmosphere.dispose();
    surfaceDetail.dispose();
    composer.dispose();
    environment.dispose();
    moteGeometry.dispose();
    moteMaterial.dispose();
    renderer.dispose();
  }, { once: true });
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
}

bootGarden().catch(error => {
  console.error('Memory garden could not start.', error);
  study.dataset.renderState = 'error';
  $('loading').hidden = true;
  $('error').hidden = false;
  if(error.code==='account/garden-open-elsewhere'||error.code==='account/unsupported-browser'){
    $('error').querySelector('h2').textContent=error.code==='account/garden-open-elsewhere'?'Your garden is open in another tab':'Please use a recent browser';
    $('error-message').textContent=error.code==='account/garden-open-elsewhere'?'Return to that tab to keep editing, or close it and reload this page. Your account memories are still saved.':'This browser cannot safely open your account garden. Please use a recent version of Chrome, Safari, Firefox or Edge.';
    const retry=$('error').querySelector('a');retry.href=location.pathname;retry.textContent='Reload the garden';
  }else $('error-message').textContent = 'Please use a recent desktop browser with WebGL enabled. ' + error.message;
});
