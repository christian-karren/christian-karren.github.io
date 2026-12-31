import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const stage = document.querySelector('[data-wine-stage]');
if (stage) initWineBottle(stage);

function createSoftboxTexture(peak = 1.0, tint = '#f7f3eb') {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const col = new THREE.Color(tint);
  for (let y = 0; y < h; y++) {
    const ny = (y / (h - 1)) * 2 - 1;
    const fy = Math.pow(Math.max(0, Math.cos(ny * Math.PI * 0.5)), 1.35);
    for (let x = 0; x < w; x++) {
      const nx = (x / (w - 1)) * 2 - 1;
      const fx = Math.exp(-nx * nx * 3.4) * Math.max(0, 1 - Math.abs(nx));
      const a = Math.min(1, fx * fy * peak);
      const idx = (y * w + x) * 4;
      img.data[idx] = Math.round(col.r * 255 * a);
      img.data[idx + 1] = Math.round(col.g * 255 * a);
      img.data[idx + 2] = Math.round(col.b * 255 * a);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createStudioEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x161513);

  // Muted dark-room surround so Burgundy glass reads like a real bottle in soft daylight
  const domeGeo = new THREE.SphereGeometry(12, 32, 16);
  const domeMat = new THREE.MeshBasicMaterial({ color: 0x181715, side: THREE.BackSide });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  // One broad, soft-feathered daylight window reflection on the left (no hard white stripes)
  const keyTex = createSoftboxTexture(1.0, '#f4efe6');
  const keyGeo = new THREE.PlaneGeometry(3.8, 12.0);
  const keyMat = new THREE.MeshBasicMaterial({
    map: keyTex,
    color: new THREE.Color(1.65, 1.62, 1.56),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const keyBox = new THREE.Mesh(keyGeo, keyMat);
  keyBox.position.set(-4.4, 0.3, 3.8);
  keyBox.lookAt(0, 0, 0);
  envScene.add(keyBox);

  // Very subtle warm ambient bounce on the right so the glass contour stays grounded
  const fillTex = createSoftboxTexture(0.9, '#e8e2d6');
  const fillGeo = new THREE.PlaneGeometry(3.8, 9.0);
  const fillMat = new THREE.MeshBasicMaterial({
    map: fillTex,
    color: new THREE.Color(0.38, 0.37, 0.35),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fillBox = new THREE.Mesh(fillGeo, fillMat);
  fillBox.position.set(5.2, 0.2, 1.8);
  fillBox.lookAt(0, 0, 0);
  envScene.add(fillBox);

  // Soft warm ceiling & table bounce for natural depth around the capsule and heel
  const topGeo = new THREE.PlaneGeometry(5.5, 5.5);
  const topMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.42, 0.40, 0.37) });
  const topCard = new THREE.Mesh(topGeo, topMat);
  topCard.position.set(-1.0, 6.5, 1.5);
  topCard.lookAt(0, 0, 0);
  envScene.add(topCard);

  const floorGeo = new THREE.PlaneGeometry(8.0, 8.0);
  const floorMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.20, 0.18) });
  const floorCard = new THREE.Mesh(floorGeo, floorMat);
  floorCard.position.set(0, -5.5, 0);
  floorCard.lookAt(0, 0, 0);
  envScene.add(floorCard);

  const envRT = pmrem.fromScene(envScene, 0.055);
  pmrem.dispose();
  for (const d of [domeGeo, domeMat, keyTex, keyGeo, keyMat, fillTex, fillGeo, fillMat, topGeo, topMat, floorGeo, floorMat]) {
    d.dispose();
  }
  return envRT.texture;
}

function createShadowTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(18, 16, 14, 0.34)');
  g.addColorStop(0.35, 'rgba(18, 16, 14, 0.18)');
  g.addColorStop(0.7, 'rgba(18, 16, 14, 0.05)');
  g.addColorStop(1, 'rgba(18, 16, 14, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function initWineBottle(container) {
  const canvasWrap = container.querySelector('.wine-canvas-wrap');
  const loaderEl = container.querySelector('.wine-loader');
  const hintEl = container.querySelector('.wine-hint');
  const viewButtons = [...container.querySelectorAll('[data-wine-view]')];
  const viewsEl = container.querySelector('.wine-views');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function showUnavailable(message) {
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

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    console.error('WebGL unavailable for 3D bottle:', err);
    showUnavailable('3D preview unavailable in this browser.');
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.domElement.className = 'wine-canvas';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  canvasWrap.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.environment = createStudioEnvironment(renderer);

  const camera = new THREE.PerspectiveCamera(27, 1, 0.05, 10);
  camera.position.set(0, 0.005, 0.74);
  camera.lookAt(0, 0, 0);

  // Soft natural daylight so warm textured cotton labels read bright & true without glossy glass glare
  const hemi = new THREE.HemisphereLight(0xfffdf7, 0xe8e0d4, 1.85);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff9f0, 0.36);
  keyLight.position.set(-1.6, 1.5, 2.4);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xf6f3ec, 0.14);
  fillLight.position.set(1.8, 0.6, 1.6);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xfff6ea, 0.14);
  rimLight.position.set(0.4, 1.0, -1.8);
  scene.add(rimLight);

  // Floating bottle hierarchy
  const floatRig = new THREE.Group();
  scene.add(floatRig);

  const bottlePivot = new THREE.Group();
  floatRig.add(bottlePivot);

  // Soft studio floor shadow that breathes as the bottle floats
  const shadowGeo = new THREE.PlaneGeometry(0.155, 0.155);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: createShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.9,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, -0.172, 0);
  scene.add(shadowMesh);

  // Motion & interaction state
  const AUTO_SPEED = 0.28; // rad/s (~22s per full revolution)
  let rotY = 0;
  let rotX = 0;
  let velY = 0;
  let dragging = false;
  let activePointerId = null;
  let lastX = 0;
  let lastY = 0;
  let lastMoveTime = 0;
  let targetAngle = null;
  let holdUntil = 0;
  let autoPaused = false;
  let visible = true;
  let loaded = false;
  let floatPhase = 0;

  function resize() {
    const w = Math.max(1, canvasWrap.clientWidth);
    const h = Math.max(1, canvasWrap.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const narrow = w < 520;
    camera.position.z = narrow ? 0.77 : 0.73;
    camera.position.y = 0.004;
    camera.lookAt(0, -0.004, 0);
    camera.updateProjectionMatrix();
  }
  resize();
  new ResizeObserver(resize).observe(canvasWrap);

  // Load 2023 Deo Favente GLB
  const gltfLoader = new GLTFLoader();
  gltfLoader.load(
    'assets/deo-favente-2023.glb?v=4',
    (gltf) => {
      const root = gltf.scene;
      const maxAniso = renderer.capabilities.getMaxAnisotropy();

      root.traverse((obj) => {
        if (!obj.isMesh) return;
        const name = obj.material?.name || obj.name;

        if (name === 'BurgundyGlass' || obj.name === 'BottleGlass') {
          obj.material = new THREE.MeshPhysicalMaterial({
            color: new THREE.Color(0x090d07),
            roughness: 0.15,
            metalness: 0.0,
            clearcoat: 0.26,
            clearcoatRoughness: 0.22,
            ior: 1.5,
            reflectivity: 0.42,
            envMapIntensity: 0.78,
          });
        } else if (name === 'CrimsonCapsule' || obj.name === 'FoilCapsule') {
          obj.material = new THREE.MeshPhysicalMaterial({
            color: new THREE.Color(0x882b33),
            metalness: 0.14,
            roughness: 0.48,
            clearcoat: 0.05,
            clearcoatRoughness: 0.5,
            envMapIntensity: 0.65,
          });
        } else if (obj.material) {
          if (obj.material.map) {
            obj.material.map.anisotropy = maxAniso;
            obj.material.map.colorSpace = THREE.SRGBColorSpace;
          }
          if (obj.material.normalMap) {
            obj.material.normalMap.wrapS = THREE.RepeatWrapping;
            obj.material.normalMap.wrapT = THREE.RepeatWrapping;
            obj.material.normalMap.repeat.set(6, 5);
            obj.material.normalMap.anisotropy = maxAniso;
            obj.material.normalScale.set(0.38, 0.38);
          }
          obj.material.roughness = 0.96;
          obj.material.metalness = 0.0;
          obj.material.envMapIntensity = 0.0;
        }
      });

      bottlePivot.add(root);
      loaded = true;
      if (loaderEl) loaderEl.setAttribute('hidden', '');
      container.dataset.loaded = 'true';
      renderer.render(scene, camera);
    },
    undefined,
    (err) => {
      console.error('Failed to load 3D bottle:', err);
      showUnavailable('Unable to load 3D bottle.');
    }
  );

  // Angle preset helpers
  const VIEW_ANGLES = {
    front: 0,
    side: Math.PI / 2,
    back: Math.PI,
  };

  function setActiveButton(key) {
    for (const btn of viewButtons) {
      btn.setAttribute('aria-pressed', btn.dataset.wineView === key ? 'true' : 'false');
    }
  }

  function normalizeAngle(a) {
    return ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  }

  function shortestDelta(from, to) {
    let d = normalizeAngle(to) - normalizeAngle(from);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  function goToView(key, instant = false) {
    if (!(key in VIEW_ANGLES)) return;
    const dest = VIEW_ANGLES[key];
    setActiveButton(key);
    velY = 0;
    if (instant) {
      rotY = dest;
      rotX = 0;
      targetAngle = null;
      holdUntil = performance.now() + 6000;
      bottlePivot.rotation.set(rotX, rotY, 0);
      renderer.render(scene, camera);
    } else {
      targetAngle = rotY + shortestDelta(rotY, dest);
      holdUntil = performance.now() + 4500;
    }
  }

  for (const btn of viewButtons) {
    btn.addEventListener('click', () => {
      goToView(btn.dataset.wineView);
    });
  }

  function dismissHint() {
    if (hintEl && !hintEl.dataset.dismissed) {
      hintEl.dataset.dismissed = 'true';
    }
  }

  // Pointer drag-to-spin with smooth inertia
  canvasWrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragging = true;
    activePointerId = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    lastMoveTime = performance.now();
    velY = 0;
    targetAngle = null;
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

    const dAngle = dx * 0.011;
    rotY += dAngle;
    velY = THREE.MathUtils.lerp(velY, dAngle / dt, 0.55);

    if (e.pointerType !== 'touch') {
      rotX = THREE.MathUtils.clamp(rotX + dy * 0.0045, -0.32, 0.32);
    }
  });

  function endDrag(e) {
    if (!dragging || e.pointerId !== activePointerId) return;
    dragging = false;
    activePointerId = null;
    canvasWrap.classList.remove('is-dragging');
    const idleMs = performance.now() - lastMoveTime;
    velY = idleMs > 80 ? 0 : THREE.MathUtils.clamp(velY, -14, 14);
    holdUntil = performance.now() + 900;
  }

  canvasWrap.addEventListener('pointerup', endDrag);
  canvasWrap.addEventListener('pointercancel', endDrag);

  // Keyboard support
  canvasWrap.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      targetAngle = null;
      velY = -3.4;
      dismissHint();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      targetAngle = null;
      velY = 3.4;
      dismissHint();
    } else if (e.key === ' ') {
      e.preventDefault();
      autoPaused = !autoPaused;
    }
  });

  // Pause rendering when offscreen
  new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
    },
    { threshold: 0.02 }
  ).observe(container);

  // Expose deterministic inspection API for verification
  window.__wineBottle = {
    setAngle(deg, pause = true) {
      autoPaused = pause;
      targetAngle = null;
      velY = 0;
      rotY = THREE.MathUtils.degToRad(deg);
      rotX = 0;
      bottlePivot.rotation.set(0, rotY, 0);
      floatRig.position.y = 0;
      floatRig.rotation.z = 0;
      const norm = ((deg % 360) + 360) % 360;
      if (norm < 35 || norm > 325) setActiveButton('front');
      else if (norm >= 55 && norm <= 125) setActiveButton('side');
      else if (norm >= 145 && norm <= 215) setActiveButton('back');
      else setActiveButton('');
      renderer.render(scene, camera);
    },
    resume() {
      autoPaused = false;
      holdUntil = 0;
    },
    isLoaded() {
      return loaded;
    },
  };

  let prevTime = performance.now();

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;

    if (!visible || !loaded) return;

    const reduce = reducedMotion.matches;

    if (dragging) {
      // Direct pointer control
    } else if (targetAngle !== null) {
      const diff = targetAngle - rotY;
      if (Math.abs(diff) < 0.002) {
        rotY = targetAngle;
        targetAngle = null;
      } else {
        rotY += diff * (1 - Math.exp(-8.5 * dt));
      }
      rotX *= Math.exp(-6.0 * dt);
    } else {
      // Apply spin inertia
      if (Math.abs(velY) > 0.004) {
        rotY += velY * dt;
        velY *= Math.exp(-2.8 * dt);
      } else {
        velY = 0;
        if (!reduce && !autoPaused && now > holdUntil) {
          rotY += AUTO_SPEED * dt;
        }
      }
      // Spring pitch gently back to upright
      rotX *= Math.exp(-5.0 * dt);
    }

    // Gentle weightless floating bob & subtle breathing shadow
    if (!reduce && !autoPaused) {
      floatPhase += dt;
      const bob = Math.sin(floatPhase * 1.45) * 0.0075;
      floatRig.position.y = bob;
      floatRig.rotation.z = Math.sin(floatPhase * 0.92) * 0.018;

      const lift = (bob + 0.0075) / 0.015; // 0 (low) .. 1 (high)
      const shadowScale = 1.0 + lift * 0.14;
      shadowMesh.scale.set(shadowScale, shadowScale, 1);
      shadowMat.opacity = 0.92 - lift * 0.22;
    } else {
      floatRig.position.y = 0;
      floatRig.rotation.z = 0;
      shadowMesh.scale.set(1, 1, 1);
      shadowMat.opacity = 0.85;
    }

    bottlePivot.rotation.set(rotX, rotY, 0);

    // Sync active view pill passively when near a cardinal angle
    if (!dragging && targetAngle === null) {
      const deg = (THREE.MathUtils.radToDeg(normalizeAngle(rotY)) + 360) % 360;
      if (deg < 35 || deg > 325) setActiveButton('front');
      else if (deg >= 55 && deg <= 125) setActiveButton('side');
      else if (deg >= 145 && deg <= 215) setActiveButton('back');
      else setActiveButton('');
    }

    renderer.render(scene, camera);
  }

  requestAnimationFrame(tick);
}
