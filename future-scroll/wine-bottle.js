const stage = document.querySelector('[data-wine-stage]');
if (stage) initWineBottle(stage);

function createRoomDomeTexture(THREE) {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  // Soft, natural room gradient (ceiling -> warm neutral walls -> dark table/floor)
  // Glass Fresnel (~4%) scales this down into rich dark antique glass with soft form, never flat black
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, '#7c7a74');
  g.addColorStop(0.32, '#5c5b56');
  g.addColorStop(0.55, '#464540');
  g.addColorStop(0.78, '#2d2b27');
  g.addColorStop(1.0, '#1c1a17');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWindowTexture(THREE) {
  const w = 256;
  const h = 384;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);

  // Soft diffused daylight window — gentle gradient, broad soft falloff (never harsh glare)
  ctx.filter = 'blur(18px)';
  const g = ctx.createLinearGradient(32, 24, 32, h - 24);
  g.addColorStop(0, '#ebe6dc');
  g.addColorStop(0.55, '#d2cbc0');
  g.addColorStop(1, '#9c968b');
  ctx.fillStyle = g;
  ctx.fillRect(36, 28, w - 72, h - 56);
  ctx.filter = 'none';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSoftCardTexture(THREE, peak = 1.0, tint = '#f7f2ea') {
  const w = 128;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 4, w * 0.5, h * 0.5, w * 0.48);
  const col = new THREE.Color(tint);
  const r = Math.round(col.r * 255);
  const gr = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);
  g.addColorStop(0, `rgba(${r},${gr},${b},${peak})`);
  g.addColorStop(0.62, `rgba(${r},${gr},${b},${peak * 0.45})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createTastingRoomEnvironment(THREE, renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x2a2925);

  // Soft natural room dome so dark glass reflects gentle room depth instead of solid black
  const domeGeo = new THREE.SphereGeometry(14, 32, 16);
  const domeTex = createRoomDomeTexture(THREE);
  const domeMat = new THREE.MeshBasicMaterial({
    map: domeTex,
    color: new THREE.Color().setRGB(1.15, 1.15, 1.12),
    side: THREE.BackSide,
    toneMapped: false,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  // Broad, soft warm room bounce in front/right for organic glass curvature depth
  const roomTex = createSoftCardTexture(THREE, 1.0, '#ddd7cc');
  const roomMat = new THREE.MeshBasicMaterial({
    map: roomTex,
    color: new THREE.Color().setRGB(1.18, 1.16, 1.11),
    toneMapped: false,
  });
  const roomMesh = new THREE.Mesh(new THREE.PlaneGeometry(12, 9), roomMat);
  roomMesh.position.set(1.8, 1.0, 7.2);
  roomMesh.lookAt(0, 0, 0);
  envScene.add(roomMesh);

  // Primary soft diffused daylight window (upper-right) — restrained so glass never looks "way too shiny"
  const winTex = createWindowTexture(THREE);
  const winMat = new THREE.MeshBasicMaterial({
    map: winTex,
    color: new THREE.Color().setRGB(1.42, 1.39, 1.34),
    toneMapped: false,
  });
  const winMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 6.4), winMat);
  winMesh.position.set(5.6, 2.2, 4.6);
  winMesh.lookAt(0, 0.2, 0);
  envScene.add(winMesh);

  // Broad soft room wall reflection on the left so the dark left shoulder has natural curved depth
  const rimTex = createSoftCardTexture(THREE, 1.0, '#e3e5e8');
  const rimMat = new THREE.MeshBasicMaterial({
    map: rimTex,
    color: new THREE.Color().setRGB(1.30, 1.31, 1.33),
    toneMapped: false,
  });
  const rimMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 6.8), rimMat);
  rimMesh.position.set(-6.0, 1.4, 2.8);
  rimMesh.lookAt(0, 0, 0);
  envScene.add(rimMesh);

  // Soft overhead room ceiling reflection for smooth neck & shoulder roll-off
  const topTex = createSoftCardTexture(THREE, 1.0, '#f3eee4');
  const topMat = new THREE.MeshBasicMaterial({
    map: topTex,
    color: new THREE.Color().setRGB(1.15, 1.13, 1.08),
    toneMapped: false,
  });
  const topMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.8), topMat);
  topMesh.position.set(0.6, 7.2, 2.4);
  topMesh.lookAt(0, 0, 0);
  envScene.add(topMesh);

  // Subtle warm table/floor bounce below (exact approved PR #46 front-view environment)
  const floorTex = createSoftCardTexture(THREE, 1.0, '#efe8dc');
  const floorMat = new THREE.MeshBasicMaterial({
    map: floorTex,
    color: new THREE.Color().setRGB(0.85, 0.80, 0.72),
    toneMapped: false,
  });
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.2), floorMat);
  floorMesh.position.set(0, -6.2, 0.6);
  floorMesh.lookAt(0, 0, 0);
  envScene.add(floorMesh);

  const envRT = pmrem.fromScene(envScene, 0.035);

  domeGeo.dispose();
  domeTex.dispose();
  domeMat.dispose();
  roomTex.dispose();
  roomMat.dispose();
  winTex.dispose();
  winMat.dispose();
  rimTex.dispose();
  rimMat.dispose();
  topTex.dispose();
  topMat.dispose();
  floorTex.dispose();
  floorMat.dispose();
  pmrem.dispose();

  return envRT;
}

/**
 * 1D vertical-fade linear studio ribbon texture (zero circular/radial falloff) so reflections
 * inside the concave bottle punt follow the glass curve as long, smooth highlights instead of
 * round grey blotches.
 */
function createSoftPlumeTexture(THREE) {
  const w = 128;
  const h = 64;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    const sv = Math.pow(Math.sin(Math.PI * v), 2.2);
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const su = Math.pow(Math.sin(Math.PI * u), 1.8);
      const a = Math.round(255 * su * sv);
      const idx = (y * w + x) * 4;
      img.data[idx] = 253;
      img.data[idx + 1] = 250;
      img.data[idx + 2] = 244;
      img.data[idx + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Dedicated reflection environment for the real 3D modeled bottle bottom (`BottleBase` +
 * `BottleBaseMarks`) only. Deep dark room dome with soft-ended curved light plumes so
 * reflections stay mostly dark, curve smoothly around the 3-step punt bowl (zero flat grey
 * panels), and catch small crisp glints on the 80 real 3D black-glass ridges and beveled
 * 3D lettering/stamp — without altering a single pixel of the approved front view above the heel.
 */
function createPuntBaseEnvironment(THREE, renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();

  // Deep dark tasting-room dome so the bottom reads as pure glossy black glass, never grey
  const domeCanvas = document.createElement('canvas');
  domeCanvas.width = 64;
  domeCanvas.height = 128;
  const dctx = domeCanvas.getContext('2d');
  const dg = dctx.createLinearGradient(0, 0, 0, 128);
  dg.addColorStop(0.0, '#161915');
  dg.addColorStop(0.35, '#0e100d');
  dg.addColorStop(0.55, '#090b09');
  dg.addColorStop(0.80, '#10120f');
  dg.addColorStop(1.0, '#181a16');
  dctx.fillStyle = dg;
  dctx.fillRect(0, 0, 64, 128);
  const domeTex = new THREE.CanvasTexture(domeCanvas);
  domeTex.colorSpace = THREE.SRGBColorSpace;

  const domeGeo = new THREE.SphereGeometry(28, 32, 16);
  const domeMat = new THREE.MeshBasicMaterial({
    map: domeTex,
    side: THREE.BackSide,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const plumeTex = createSoftPlumeTexture(THREE);
  const keyPlumeMat = new THREE.MeshBasicMaterial({
    map: plumeTex,
    color: new THREE.Color().setRGB(2.6, 2.52, 2.40),
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rimPlumeMat = new THREE.MeshBasicMaterial({
    map: plumeTex,
    color: new THREE.Color().setRGB(1.35, 1.30, 1.24),
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glintPlumeMat = new THREE.MeshBasicMaterial({
    map: plumeTex,
    color: new THREE.Color().setRGB(1.85, 1.80, 1.72),
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const geos = [];
  const addArcPlume = (radius, height, thetaStart, thetaLength, yPos, mat) => {
    const g = new THREE.CylinderGeometry(radius, radius, height, 48, 1, true, thetaStart, thetaLength);
    geos.push(g);
    const m = new THREE.Mesh(g, mat);
    m.position.y = yPos;
    envScene.add(m);
  };

  // Primary soft-ended curved highlight sweeping along the lower-right punt slope & inner well
  addArcPlume(10.0, 2.6, -Math.PI * 0.25, Math.PI * 0.78, -3.6, keyPlumeMat);
  // Secondary softer curved highlight wrapping the opposite upper-left curve
  addArcPlume(10.0, 2.2, Math.PI * 0.68, Math.PI * 0.72, 3.8, rimPlumeMat);
  // Narrow grazing rim plumes around the equator so every real 3D rope ridge catches a crisp glint
  addArcPlume(10.5, 1.5, -Math.PI * 0.85, Math.PI * 0.65, -0.4, glintPlumeMat);
  addArcPlume(10.5, 1.5, Math.PI * 0.15, Math.PI * 0.55, 0.8, rimPlumeMat);
  // Subtle overhead soft plume so the beveled 3D edges of 75cl, 63mm, and the S stamp catch clean glints
  const topGeo = new THREE.PlaneGeometry(14.0, 3.6);
  geos.push(topGeo);
  const topPlume = new THREE.Mesh(topGeo, rimPlumeMat);
  topPlume.position.set(0.0, 4.8, 7.2);
  topPlume.lookAt(0, 0, 0);
  envScene.add(topPlume);

  const baseEnvRT = pmrem.fromScene(envScene, 0.025);

  domeGeo.dispose();
  domeTex.dispose();
  domeMat.dispose();
  plumeTex.dispose();
  keyPlumeMat.dispose();
  rimPlumeMat.dispose();
  glintPlumeMat.dispose();
  for (const g of geos) g.dispose();
  pmrem.dispose();

  return baseEnvRT;
}

function createFloorShadowMesh(THREE) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size * 0.5, size * 0.5, 2, size * 0.5, size * 0.5, size * 0.48);
  g.addColorStop(0, 'rgba(28, 22, 16, 0.24)');
  g.addColorStop(0.5, 'rgba(28, 22, 16, 0.10)');
  g.addColorStop(1, 'rgba(28, 22, 16, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), mat);
  mesh.rotation.x = -Math.PI * 0.5;
  mesh.position.y = -0.172;
  return mesh;
}

async function initWineBottle(stageEl) {
  const canvasWrap = stageEl.querySelector('.wine-canvas-wrap');
  const loaderEl = stageEl.querySelector('.wine-loader');
  const hintEl = stageEl.querySelector('.wine-hint');
  const viewsEl = stageEl.querySelector('.wine-views');
  const viewButtons = Array.from(stageEl.querySelectorAll('[data-wine-view]'));
  if (!canvasWrap) return;

  const modelUrl = stageEl.dataset.wineModel || 'assets/deo-favente-2023.glb?v=5';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function showUnavailable(message) {
    canvasWrap.classList.add('is-unavailable');
    if (loaderEl) loaderEl.setAttribute('hidden', '');
    if (hintEl) hintEl.setAttribute('hidden', '');
    if (viewsEl) viewsEl.setAttribute('hidden', '');
    for (const btn of viewButtons) btn.disabled = true;
    if (!canvasWrap.querySelector('.wine-error')) {
      const msg = document.createElement('p');
      msg.className = 'wine-error';
      msg.setAttribute('role', 'status');
      msg.textContent = message;
      canvasWrap.appendChild(msg);
    }
  }

  let THREE;
  let GLTFLoader;
  try {
    const [threeMod, loaderMod] = await Promise.all([
      import('three'),
      import('three/addons/loaders/GLTFLoader.js'),
    ]);
    THREE = threeMod;
    GLTFLoader = loaderMod.GLTFLoader;
  } catch {
    showUnavailable('Unable to load the 3D bottle preview right now.');
    return;
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    showUnavailable('Interactive 3D bottle preview is unavailable on this browser.');
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.domElement.className = 'wine-canvas';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  canvasWrap.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const envRT = createTastingRoomEnvironment(THREE, renderer);
  const baseEnvRT = createPuntBaseEnvironment(THREE, renderer);
  scene.environment = envRT.texture;

  // Camera slightly below center looking gently up so the bottle feels like it's floating above you
  const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 10);
  camera.position.set(0, -0.025, 0.86);
  camera.lookAt(0, -0.004, 0);

  // Directional natural light calibrated to match approved warm ivory label, subtle paper ribbing & muted dark burgundy foil
  const hemi = new THREE.HemisphereLight(0xfaf4ea, 0xb2a89b, 1.12);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff7ec, 1.62);
  keyLight.position.set(3.0, 2.2, 2.4);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xeef1f5, 0.30);
  fillLight.position.set(-3.2, 0.8, 1.8);
  scene.add(fillLight);

  const underFill = new THREE.DirectionalLight(0xf2e8d8, 0.38);
  underFill.position.set(0.5, -2.5, 2.2);
  scene.add(underFill);

  const shadowMesh = createFloorShadowMesh(THREE);
  scene.add(shadowMesh);

  // Outer pitch group (tilts up/down so you can see the bottom & recessed punt)
  // Inner yaw group (spins cleanly 360° around the bottle's own axis)
  const floatGroup = new THREE.Group();
  const tiltGroup = new THREE.Group();
  const spinGroup = new THREE.Group();
  floatGroup.add(tiltGroup);
  tiltGroup.add(spinGroup);
  scene.add(floatGroup);

  const TWO_PI = Math.PI * 2;
  const AUTO_SPEED = 0.26;
  const DEFAULT_PITCH = -0.10; // ~-5.7° hero angle: subtle hint of the rounded heel while keeping label crisp
  const MIN_PITCH = -1.35;     // ~-77° tilted up so you can inspect the full knurled ring, punt & embossed marks
  const MAX_PITCH = 0.34;      // ~+19° tilted down to peek at the burgundy foil top & embossed flag mark

  let rotY = 0;
  let velY = 0;
  let rotX = DEFAULT_PITCH;
  let velX = 0;
  let targetY = null;
  let targetX = null;

  let dragging = false;
  let activePointerId = null;
  let lastX = 0;
  let lastY = 0;
  let lastMoveTime = 0;
  let holdUntil = 0;
  let autoPaused = false;
  let visible = true;
  let floatPhase = 0;
  let modelReady = false;
  let loadFailed = false;

  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const loader = new GLTFLoader();
  loader.load(
    modelUrl,
    (gltf) => {
      const root = gltf.scene;
      root.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        const name = obj.name || '';
        const matName = obj.material.name || '';

        if (name.includes('BottleBase') || matName.includes('BurgundyGlassBase')) {
          obj.material.dispose();
          obj.material = new THREE.MeshPhysicalMaterial({
            color: new THREE.Color(0x090d09),
            roughness: 0.065,
            metalness: 0.0,
            ior: 1.52,
            reflectivity: 0.94,
            clearcoat: 1.0,
            clearcoatRoughness: 0.045,
            envMap: baseEnvRT.texture,
            envMapIntensity: 1.25,
          });
        } else if (name.includes('BottleGlass') || matName.includes('BurgundyGlass')) {
          obj.material.dispose();
          obj.material = new THREE.MeshPhysicalMaterial({
            color: new THREE.Color(0x0b100b),
            roughness: 0.105,
            metalness: 0.0,
            ior: 1.52,
            reflectivity: 0.85,
            clearcoat: 0.92,
            clearcoatRoughness: 0.095,
            envMapIntensity: 1.05,
          });
        } else if (name.includes('FrontLabel') || name.includes('BackLabel') || matName.includes('Label')) {
          const mat = obj.material;
          mat.color.setHex(0xffffff);
          mat.roughness = 0.90;
          mat.metalness = 0.0;
          mat.envMapIntensity = 0.10;
          mat.polygonOffset = true;
          mat.polygonOffsetFactor = -8;
          mat.polygonOffsetUnits = -8;
          obj.renderOrder = 2;
          if (mat.normalScale) mat.normalScale.set(0.55, 0.55);
          const isFrontLabel = name.includes('FrontLabel') || matName.includes('FrontLabel');
          for (const mapKey of ['map', 'normalMap', 'metalnessMap', 'roughnessMap']) {
            if (mat[mapKey]) {
              mat[mapKey].wrapS = THREE.ClampToEdgeWrapping;
              mat[mapKey].wrapT = THREE.ClampToEdgeWrapping;
              if (mapKey === 'map' && isFrontLabel) {
                mat[mapKey].generateMipmaps = false;
                mat[mapKey].minFilter = THREE.LinearFilter;
                mat[mapKey].magFilter = THREE.LinearFilter;
              } else {
                mat[mapKey].anisotropy = maxAniso;
              }
              mat[mapKey].needsUpdate = true;
            }
          }
          mat.needsUpdate = true;
        } else if (name.includes('FoilCapsule') || matName.includes('BurgundyFoil')) {
          obj.material.color.setHex(0x5c282c);
          obj.material.envMapIntensity = 0.24;
          obj.material.roughness = 0.58;
          obj.material.metalness = 0.10;
          obj.material.needsUpdate = true;
        } else if (name.includes('FoilTopMark') || matName.includes('FoilTopMark')) {
          obj.material.envMapIntensity = 0.65;
          obj.material.needsUpdate = true;
        }
      });

      // Center bounding box cleanly at origin
      const box = new THREE.Box3().setFromObject(root);
      const center = box.getCenter(new THREE.Vector3());
      root.position.sub(center);

      spinGroup.add(root);
      modelReady = true;
      if (loaderEl) loaderEl.setAttribute('hidden', '');
      applyTransforms();
      renderer.render(scene, camera);
    },
    undefined,
    () => {
      loadFailed = true;
      showUnavailable('Unable to load the 3D bottle preview right now.');
    }
  );

  function resize() {
    const rect = canvasWrap.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const compact = w < 640;

    camera.aspect = w / h;
    // Frame the bottle cleanly with breathing room for floating bob, bottom tilt, and bottom bar
    const baseDist = compact ? 0.79 : 0.84;
    const aspectScale = camera.aspect < 0.85 ? 0.85 / camera.aspect : 1.0;
    camera.position.set(0, -0.022, baseDist * aspectScale);
    camera.lookAt(0, compact ? -0.002 : -0.006, 0);
    camera.updateProjectionMatrix();

    renderer.setSize(w, h, false);
    if (modelReady) renderer.render(scene, camera);
  }
  resize();
  new ResizeObserver(resize).observe(canvasWrap);

  const io = new IntersectionObserver(
    (entries) => { visible = entries[0]?.isIntersecting ?? true; },
    { threshold: 0.05 }
  );
  io.observe(stageEl);

  function dismissHint() {
    if (hintEl && hintEl.dataset.dismissed !== 'true') {
      hintEl.dataset.dismissed = 'true';
    }
  }

  function normAngle(a) {
    let r = a % TWO_PI;
    if (r < 0) r += TWO_PI;
    return r;
  }

  function shortestDelta(from, to) {
    let d = ((to - from + Math.PI) % TWO_PI) - Math.PI;
    if (d < -Math.PI) d += TWO_PI;
    return d;
  }

  function clampPitch(x) {
    return Math.max(MIN_PITCH, Math.min(MAX_PITCH, x));
  }

  function updatePresetState() {
    const a = normAngle(rotY);
    let active = 'front';
    const dFront = Math.min(a, TWO_PI - a);
    const dSide = Math.min(Math.abs(a - Math.PI * 0.5), Math.abs(a - Math.PI * 1.5));
    const dBack = Math.abs(a - Math.PI);
    if (dBack < dFront && dBack < dSide) active = 'back';
    else if (dSide < dFront && dSide < dBack) active = 'side';
    for (const btn of viewButtons) {
      btn.setAttribute('aria-pressed', btn.dataset.wineView === active ? 'true' : 'false');
    }
  }

  function applyTransforms() {
    const lift = reducedMotion ? 0 : Math.sin(floatPhase);
    floatGroup.position.y = lift * 0.0055;
    tiltGroup.rotation.x = rotX;
    spinGroup.rotation.y = rotY;

    const s = 1.0 - lift * 0.045;
    shadowMesh.scale.set(s, s, 1);
    shadowMesh.material.opacity = 0.88 - lift * 0.14;
  }

  // 2-axis Pointer & Touch Drag: horizontal spins 360°, vertical tilts to inspect the bottom & top
  canvasWrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragging = true;
    activePointerId = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    lastMoveTime = performance.now();
    velY = 0;
    velX = 0;
    targetY = null;
    targetX = null;
    canvasWrap.setPointerCapture(e.pointerId);
    canvasWrap.classList.add('is-dragging');
    dismissHint();
  });

  canvasWrap.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    const now = performance.now();
    const dt = Math.max(0.004, (now - lastMoveTime) / 1000);
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    lastMoveTime = now;

    // Drag right -> spin bottle counter-clockwise; drag up -> tilt bottom up toward viewer
    const stepY = dx * 0.0095;
    const stepX = dy * 0.0075;
    rotY += stepY;
    rotX = clampPitch(rotX + stepX);
    velY = (stepY / dt) * 0.42 + velY * 0.58;
    velX = (stepX / dt) * 0.35 + velX * 0.65;
  });

  function endDrag(e) {
    if (!dragging || (e && e.pointerId !== activePointerId)) return;
    dragging = false;
    activePointerId = null;
    canvasWrap.classList.remove('is-dragging');
    const idleMs = performance.now() - lastMoveTime;
    velY = idleMs > 80 ? 0 : Math.max(-12, Math.min(12, velY));
    velX = idleMs > 80 ? 0 : Math.max(-4, Math.min(4, velX));
    holdUntil = performance.now() + 2800;
  }
  canvasWrap.addEventListener('pointerup', endDrag);
  canvasWrap.addEventListener('pointercancel', endDrag);

  // Keyboard support (Left/Right spin, Up/Down tilt, Space toggles auto-spin)
  canvasWrap.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      targetY = null;
      velY = 0;
      rotY -= 0.35;
      holdUntil = performance.now() + 2800;
      dismissHint();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      targetY = null;
      velY = 0;
      rotY += 0.35;
      holdUntil = performance.now() + 2800;
      dismissHint();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      targetX = null;
      velX = 0;
      rotX = clampPitch(rotX - 0.16);
      holdUntil = performance.now() + 3200;
      dismissHint();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      targetX = null;
      velX = 0;
      rotX = clampPitch(rotX + 0.16);
      holdUntil = performance.now() + 3200;
      dismissHint();
    } else if (e.key === ' ') {
      e.preventDefault();
      autoPaused = !autoPaused;
    }
  });

  // Front / Side / Back preset pills
  const PRESET_ANGLES = { front: 0, side: -Math.PI * 0.5, back: Math.PI };
  for (const btn of viewButtons) {
    btn.addEventListener('click', () => {
      const view = btn.dataset.wineView;
      if (!(view in PRESET_ANGLES)) return;
      targetY = PRESET_ANGLES[view];
      targetX = DEFAULT_PITCH;
      velY = 0;
      velX = 0;
      holdUntil = performance.now() + 4500;
      dismissHint();
    });
  }

  // Deterministic inspection API for tests & screenshots
  window.__wineBottle = {
    setAngle(yawDeg, pause = true, pitchDeg = null) {
      rotY = -(yawDeg * Math.PI) / 180;
      if (pitchDeg !== null && pitchDeg !== undefined) {
        rotX = clampPitch((pitchDeg * Math.PI) / 180);
      } else {
        rotX = DEFAULT_PITCH;
      }
      velY = 0;
      velX = 0;
      targetY = null;
      targetX = null;
      autoPaused = pause;
      updatePresetState();
      applyTransforms();
      if (modelReady) renderer.render(scene, camera);
    },
    getState() {
      return {
        yawDeg: ((-rotY * 180) / Math.PI) % 360,
        pitchDeg: (rotX * 180) / Math.PI,
        loaded: modelReady,
      };
    },
    resume() {
      autoPaused = false;
      holdUntil = 0;
    },
    isLoaded() {
      return modelReady && !loadFailed;
    },
  };

  let prevTime = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    if (!visible || !modelReady) return;

    const dt = Math.min(0.05, (now - prevTime) / 1000);
    prevTime = now;

    if (!reducedMotion) {
      floatPhase += dt * 1.35;
    }

    if (!dragging) {
      if (targetY !== null) {
        const deltaY = shortestDelta(rotY, targetY);
        if (Math.abs(deltaY) < 0.004) {
          rotY = targetY;
          targetY = null;
        } else {
          rotY += deltaY * Math.min(1, dt * 7.5);
        }
      } else if (Math.abs(velY) > 0.012) {
        rotY += velY * dt;
        velY *= Math.exp(-3.4 * dt);
      } else {
        velY = 0;
        if (!reducedMotion && !autoPaused && now > holdUntil) {
          rotY += AUTO_SPEED * dt;
        }
      }

      if (targetX !== null) {
        const deltaX = targetX - rotX;
        if (Math.abs(deltaX) < 0.004) {
          rotX = targetX;
          targetX = null;
        } else {
          rotX += deltaX * Math.min(1, dt * 7.0);
        }
      } else if (Math.abs(velX) > 0.01) {
        rotX = clampPitch(rotX + velX * dt);
        velX *= Math.exp(-5.0 * dt);
      } else {
        velX = 0;
        // Gently ease vertical tilt back to the subtle hero angle once idle auto-spin resumes
        if (!reducedMotion && !autoPaused && now > holdUntil) {
          const backDelta = DEFAULT_PITCH - rotX;
          if (Math.abs(backDelta) > 0.002) {
            rotX += backDelta * Math.min(1, dt * 1.8);
          }
        }
      }
    }

    updatePresetState();
    applyTransforms();
    renderer.render(scene, camera);
  }
  requestAnimationFrame(tick);
}
