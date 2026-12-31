const stage = document.querySelector('[data-wine-stage]');
if (stage) initWineBottle(stage);

function initWineBottle(stageEl) {
  const canvasWrap = stageEl.querySelector('.wine-canvas-wrap');
  const loaderEl = stageEl.querySelector('.wine-loader');
  const hintEl = stageEl.querySelector('.wine-hint');
  const viewsEl = stageEl.querySelector('.wine-views');
  const viewButtons = Array.from(stageEl.querySelectorAll('[data-wine-view]'));
  if (!canvasWrap) return;

  const basePath = stageEl.dataset.wineFrames || 'assets/deo-favente-2023';
  const frameCount = Math.max(1, parseInt(stageEl.dataset.wineCount || '60', 10));
  const ext = stageEl.dataset.wineExt || 'webp';
  const ver = stageEl.dataset.wineV || '1';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const canvas = document.createElement('canvas');
  canvas.className = 'wine-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvasWrap.prepend(canvas);
  const ctx = canvas.getContext('2d');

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

  if (!ctx) {
    showUnavailable('Interactive bottle preview is unavailable on this browser.');
    return;
  }

  // Frame store: decoded HTMLImageElement per turntable angle
  const frames = new Array(frameCount).fill(null);
  let loadedCount = 0;
  let frontReady = false;
  let loadFailed = false;

  function frameUrl(idx) {
    const padded = String(idx).padStart(3, '0');
    return `${basePath}/frame_${padded}.${ext}?v=${ver}`;
  }

  function loadFrame(idx) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        frames[idx] = img;
        loadedCount += 1;
        resolve(true);
      };
      img.onerror = () => resolve(false);
      img.src = frameUrl(idx);
    });
  }

  // Load front frame first for fast first paint, then key cardinal angles, then remaining angles
  async function preloadTurntable() {
    const ok = await loadFrame(0);
    if (!ok) {
      loadFailed = true;
      showUnavailable('Unable to load the bottle preview right now.');
      return;
    }
    frontReady = true;
    if (loaderEl) loaderEl.setAttribute('hidden', '');
    drawFrame(true);

    // Build progressive load order: cardinals first, then interleaved so scrubbing works smoothly while streaming
    const order = [];
    const seen = new Set([0]);
    for (const step of [15, 5, 2, 1]) {
      for (let i = 0; i < frameCount; i += step) {
        if (!seen.has(i)) {
          seen.add(i);
          order.push(i);
        }
      }
    }

    const CONCURRENCY = 6;
    let cursor = 0;
    async function worker() {
      while (cursor < order.length) {
        const idx = order[cursor++];
        await loadFrame(idx);
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  }

  // Interaction & animation state (radians: 0 = front, PI/2 = side, PI = back)
  const TWO_PI = Math.PI * 2;
  const AUTO_SPEED = 0.24;
  let rotY = 0;
  let velY = 0;
  let dragging = false;
  let activePointerId = null;
  let lastX = 0;
  let lastMoveTime = 0;
  let targetAngle = null;
  let holdUntil = 0;
  let autoPaused = false;
  let visible = true;
  let floatPhase = 0;

  let viewW = 1;
  let viewH = 1;
  let dpr = 1;

  function resize() {
    const rect = canvasWrap.getBoundingClientRect();
    viewW = Math.max(1, rect.width);
    viewH = Math.max(1, rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    if (frontReady) drawFrame(true);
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

  function closestLoadedFrame(idx) {
    if (frames[idx]) return { img: frames[idx], actualIdx: idx };
    for (let offset = 1; offset < frameCount; offset++) {
      const fwd = (idx + offset) % frameCount;
      if (frames[fwd]) return { img: frames[fwd], actualIdx: fwd };
      const bwd = (idx - offset + frameCount) % frameCount;
      if (frames[bwd]) return { img: frames[bwd], actualIdx: bwd };
    }
    return null;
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

  let lastDrawnKey = '';
  function drawFrame(force = false) {
    if (!frontReady) return;
    const norm = normAngle(rotY);
    const idx = Math.round((norm / TWO_PI) * frameCount) % frameCount;
    const match = closestLoadedFrame(idx);
    if (!match) return;
    const { img, actualIdx } = match;

    const compact = viewW < 640;
    const floatPx = reducedMotion ? 0 : Math.sin(floatPhase) * (compact ? 4.5 : 6.0);
    const key = `${actualIdx}:${Math.round(floatPx * 2)}:${viewW}x${viewH}`;
    if (!force && key === lastDrawnKey) return;
    lastDrawnKey = key;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, viewW, viewH);

    // Bottle framing: tall centered hero with breathing room for floating bob & bottom metadata bar on desktop
    const imgAspect = img.naturalWidth / img.naturalHeight;
    const maxH = compact ? viewH * 0.88 : viewH * 0.84;
    const maxW = viewW * 0.72;
    let drawH = maxH;
    let drawW = drawH * imgAspect;
    if (drawW > maxW) {
      drawW = maxW;
      drawH = drawW / imgAspect;
    }

    const cx = viewW * 0.5;
    const baseCy = compact ? viewH * 0.50 : viewH * 0.485;
    const cy = baseCy + floatPx;

    // Soft breathing floor shadow beneath the floating bottle
    const lift = reducedMotion ? 0 : Math.sin(floatPhase);
    const shadowY = baseCy + drawH * 0.455;
    const shadowRx = drawW * (0.285 - lift * 0.018);
    const shadowRy = Math.max(6, drawW * 0.048);
    const shadowAlpha = 0.145 - lift * 0.025;

    ctx.save();
    ctx.translate(cx, shadowY);
    ctx.scale(1, shadowRy / shadowRx);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, shadowRx);
    grad.addColorStop(0, `rgba(28, 22, 16, ${shadowAlpha.toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(28, 22, 16, ${(shadowAlpha * 0.42).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(28, 22, 16, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, shadowRx, 0, TWO_PI);
    ctx.fill();
    ctx.restore();

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, cx - drawW * 0.5, cy - drawH * 0.5, drawW, drawH);
  }

  // Pointer & touch drag-to-spin
  canvasWrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragging = true;
    activePointerId = e.pointerId;
    lastX = e.clientX;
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
    lastX = e.clientX;
    lastMoveTime = now;

    // Drag right -> turn bottle counter-clockwise (natural grab-and-turn feel)
    const step = -dx * 0.0095;
    rotY += step;
    velY = (step / dt) * 0.42 + velY * 0.58;
  });

  function endDrag(e) {
    if (!dragging || (e && e.pointerId !== activePointerId)) return;
    dragging = false;
    activePointerId = null;
    canvasWrap.classList.remove('is-dragging');
    const idleMs = performance.now() - lastMoveTime;
    velY = idleMs > 80 ? 0 : Math.max(-14, Math.min(14, velY));
    holdUntil = performance.now() + 2600;
  }
  canvasWrap.addEventListener('pointerup', endDrag);
  canvasWrap.addEventListener('pointercancel', endDrag);

  // Keyboard support (Left/Right spin, Space toggles auto-spin)
  canvasWrap.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      targetAngle = null;
      velY = 0;
      rotY += 0.35;
      holdUntil = performance.now() + 2600;
      dismissHint();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      targetAngle = null;
      velY = 0;
      rotY -= 0.35;
      holdUntil = performance.now() + 2600;
      dismissHint();
    } else if (e.key === ' ') {
      e.preventDefault();
      autoPaused = !autoPaused;
    }
  });

  // Front / Side / Back preset pills
  const PRESET_ANGLES = { front: 0, side: Math.PI * 0.5, back: Math.PI };
  for (const btn of viewButtons) {
    btn.addEventListener('click', () => {
      const view = btn.dataset.wineView;
      if (!(view in PRESET_ANGLES)) return;
      targetAngle = PRESET_ANGLES[view];
      velY = 0;
      holdUntil = performance.now() + 4500;
      dismissHint();
    });
  }

  // Deterministic inspection API for tests & screenshots
  window.__wineBottle = {
    setAngle(deg, pause = true) {
      rotY = (deg * Math.PI) / 180;
      velY = 0;
      targetAngle = null;
      autoPaused = pause;
      updatePresetState();
      drawFrame(true);
    },
    resume() {
      autoPaused = false;
      holdUntil = 0;
    },
    isLoaded() {
      return frontReady && !loadFailed;
    },
    loadedFrames() {
      return loadedCount;
    },
    frameCount,
  };

  preloadTurntable();

  let prevTime = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    if (!visible || !frontReady) return;

    const dt = Math.min(0.05, (now - prevTime) / 1000);
    prevTime = now;

    if (!reducedMotion) {
      floatPhase += dt * 1.35;
    }

    if (!dragging) {
      if (targetAngle !== null) {
        const delta = shortestDelta(rotY, targetAngle);
        if (Math.abs(delta) < 0.005) {
          rotY = targetAngle;
          targetAngle = null;
        } else {
          rotY += delta * Math.min(1, dt * 7.5);
        }
      } else if (Math.abs(velY) > 0.015) {
        rotY += velY * dt;
        velY *= Math.exp(-3.4 * dt);
      } else {
        velY = 0;
        if (!reducedMotion && !autoPaused && now > holdUntil) {
          rotY += AUTO_SPEED * dt;
        }
      }
    }

    updatePresetState();
    drawFrame(false);
  }
  requestAnimationFrame(tick);
}
