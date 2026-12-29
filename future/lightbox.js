(() => {
  const trigger = document.querySelector('[data-poster-trigger]');
  const dialog = document.querySelector('.poster-lightbox');
  if (!trigger || !dialog?.showModal) return;

  const stage = dialog.querySelector('.poster-lightbox-stage');
  const status = dialog.querySelector('.poster-lightbox-status');
  const zoomIn = dialog.querySelector('[data-zoom-in]');
  const zoomOut = dialog.querySelector('[data-zoom-out]');
  const close = dialog.querySelector('[data-poster-close]');
  const maxZoom = 4;
  const pointers = new Map();
  let image, zoom = 1, x = 0, y = 0, pull = 0, moved = false, lastTap;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const point = event => ({ x: event.clientX, y: event.clientY });

  function render() {
    const ready = image?.parentNode === stage;
    const limit = (imageSize, stageSize) => zoom > 1 ? Math.max(0, (imageSize * zoom - stageSize) / 2) : 0;
    const maxX = limit(image?.offsetWidth || 0, stage.clientWidth);
    const maxY = limit(image?.offsetHeight || 0, stage.clientHeight);
    x = clamp(x, -maxX, maxX);
    y = clamp(y, -maxY, maxY);
    stage.style.setProperty('--poster-x', `${x}px`);
    stage.style.setProperty('--poster-y', `${y + pull}px`);
    stage.style.setProperty('--poster-zoom', zoom);
    stage.style.setProperty('--poster-scrim', 1 - Math.min(Math.abs(pull) / 180, 1) * .6);
    dialog.toggleAttribute('data-zoomed', zoom > 1);
    dialog.toggleAttribute('data-pulling', pull !== 0);
    const active = document.activeElement;
    zoomIn.disabled = !ready || zoom >= maxZoom;
    zoomOut.disabled = !ready || zoom <= 1;
    if (active === zoomIn && zoomIn.disabled) (zoomOut.disabled ? close : zoomOut).focus();
    if (active === zoomOut && zoomOut.disabled) (zoomIn.disabled ? close : zoomIn).focus();
  }

  function setZoom(value, from, to = from) {
    if (image?.parentNode !== stage) return;
    const next = clamp(value, 1, maxZoom);
    if (from) {
      const box = stage.getBoundingClientRect();
      const ratio = next / zoom;
      x = to.x - box.left - box.width / 2 - (from.x - box.left - box.width / 2 - x) * ratio;
      y = to.y - box.top - box.height / 2 - (from.y - box.top - box.height / 2 - y) * ratio;
    } else {
      x *= next / zoom;
      y *= next / zoom;
    }
    zoom = next;
    pull = 0;
    render();
  }

  function toggleZoom(at) {
    setZoom(zoom === 1 ? 2 : 1, at);
  }

  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (dialog.open) return;
    dialog.showModal();
    document.documentElement.classList.add('poster-lightbox-open');
    status.textContent = 'Loading poster…';
    const poster = new Image(1739, 2610);
    image = poster;
    poster.alt = dialog.querySelector('#poster-caption').textContent;
    poster.draggable = false;
    poster.onload = () => {
      if (!dialog.open || image !== poster) return;
      stage.append(poster);
      status.textContent = '';
      render();
    };
    poster.onerror = () => {
      if (dialog.open && image === poster) status.textContent = 'The poster could not be loaded.';
    };
    poster.src = trigger.href;
  });

  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    document.documentElement.classList.remove('poster-lightbox-open');
    image?.remove();
    image = lastTap = undefined;
    pointers.clear();
    dialog.removeAttribute('data-gesturing');
    zoom = 1;
    x = y = pull = 0;
    render();
    trigger.focus({ preventScroll: true });
  });
  close.addEventListener('click', () => dialog.close());
  zoomIn.addEventListener('click', () => setZoom(zoom * 2));
  zoomOut.addEventListener('click', () => setZoom(zoom / 2));
  window.addEventListener('resize', () => { if (dialog.open) render(); });

  dialog.addEventListener('keydown', event => {
    if (event.key === 'Tab') {
      const buttons = [...dialog.querySelectorAll('button:not(:disabled)')];
      const first = buttons[0];
      const last = buttons.at(-1);
      if (!buttons.includes(document.activeElement) ||
          document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    switch (event.key) {
      case '+': case '=': setZoom(zoom * 2); break;
      case '-': setZoom(zoom / 2); break;
      case '0': setZoom(1); break;
      case 'ArrowLeft': if (zoom === 1) return; x += 50; render(); break;
      case 'ArrowRight': if (zoom === 1) return; x -= 50; render(); break;
      case 'ArrowUp': if (zoom === 1) return; y += 50; render(); break;
      case 'ArrowDown': if (zoom === 1) return; y -= 50; render(); break;
      default: return;
    }
    event.preventDefault();
  });

  stage.addEventListener('wheel', event => {
    event.preventDefault();
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1;
    setZoom(zoom * Math.exp(-event.deltaY * units * .005), point(event));
  }, { passive: false });

  stage.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    const at = point(event);
    if (!pointers.size) moved = false;
    else moved = true;
    pointers.set(event.pointerId, { at, start: at, onImage: event.target === image });
    stage.setPointerCapture(event.pointerId);
    if (pointers.size === 2) {
      lastTap = undefined;
      pull = 0;
      dialog.setAttribute('data-gesturing', '');
      render();
    }
  });

  stage.addEventListener('pointermove', event => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    const at = point(event);
    const previous = pointer.at;
    if (!moved && distance(at, pointer.start) < 6) return;
    moved = true;
    lastTap = undefined;
    pointer.at = at;
    dialog.setAttribute('data-gesturing', '');

    if (pointers.size === 2) {
      const other = [...pointers.values()].find(item => item !== pointer).at;
      setZoom(zoom * distance(at, other) / Math.max(1, distance(previous, other)),
        midpoint(previous, other), midpoint(at, other));
    } else if (zoom > 1) {
      x += at.x - previous.x;
      y += at.y - previous.y;
      render();
    } else {
      const dy = at.y - pointer.start.y;
      if (pull || Math.abs(dy) > Math.abs(at.x - pointer.start.x)) pull = dy;
      render();
    }
  });

  function endGesture(event) {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    pointers.delete(event.pointerId);
    if (pointers.size) {
      const remaining = pointers.values().next().value;
      remaining.start = remaining.at;
      return;
    }
    dialog.removeAttribute('data-gesturing');
    if (event.type === 'pointerup') {
      if (Math.abs(pull) >= 110 || (!moved && !pointer.onImage && zoom === 1)) {
        dialog.close();
        return;
      }
      if (!moved && (pointer.onImage || zoom > 1)) {
        const at = point(event);
        if (lastTap?.type === event.pointerType && event.timeStamp - lastTap.time < 300 && distance(lastTap.at, at) < 30) {
          toggleZoom(at);
          lastTap = undefined;
        } else {
          lastTap = { at, time: event.timeStamp, type: event.pointerType };
        }
      }
    }
    pull = 0;
    render();
  }

  stage.addEventListener('pointerup', endGesture);
  stage.addEventListener('pointercancel', endGesture);
  stage.addEventListener('lostpointercapture', endGesture);
})();
