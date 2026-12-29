(() => {
  const triggers = document.querySelectorAll('[data-writing-view]');
  const dialog = document.querySelector('.poster-lightbox');
  if (!triggers.length || !dialog?.showModal) return;

  const stage = dialog.querySelector('.poster-lightbox-stage');
  const surface = dialog.querySelector('.writing-view-surface');
  const heading = dialog.querySelector('.writing-view-title');
  const date = dialog.querySelector('.writing-view-date');
  const content = dialog.querySelector('.writing-view-content');
  const reader = dialog.querySelector('.writing-view-document');
  const source = dialog.querySelector('.writing-view-source');
  const status = dialog.querySelector('.poster-lightbox-status');
  const zoomIn = dialog.querySelector('[data-zoom-in]');
  const zoomOut = dialog.querySelector('[data-zoom-out]');
  const close = dialog.querySelector('[data-poster-close]');
  const maxZoom = 4;
  const panGutter = 32;
  const pdfBase = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const sheetTiming = { duration: 460, easing: 'cubic-bezier(.4, 0, .6, 1)', fill: 'both' };
  const pointers = new Map();
  let image, zoom = 1, x = 0, y = 0, pull = 0, moved = false;
  let activeRow, opening = [], preparing = false, closing = false;
  let documentLoad;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const point = event => ({ x: event.clientX, y: event.clientY });
  const verticalLimit = scale => Math.max(0, (image.offsetHeight * scale - stage.clientHeight) / 2 + panGutter);

  function render() {
    const ready = image?.parentNode === stage;
    const limit = (imageSize, stageSize) => zoom > 1 ? Math.max(0, (imageSize * zoom - stageSize) / 2) : 0;
    const maxX = limit(image?.offsetWidth || 0, stage.clientWidth);
    const maxY = ready && zoom > 1 ? verticalLimit(zoom) : 0;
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
    if (closing || opening.length || image?.parentNode !== stage) return;
    const next = clamp(value, 1, maxZoom);
    if (!from && zoom === 1 && next > 1) {
      x = 0;
      y = verticalLimit(next);
    } else if (from) {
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

  function animateSheet(reverse) {
    const viewport = dialog.getBoundingClientRect();
    const row = activeRow.parentElement.getBoundingClientRect();
    const title = activeRow.querySelector('span').getBoundingClientRect();
    const destination = heading.firstElementChild.getBoundingClientRect();
    const rowDate = activeRow.querySelector('time').getBoundingClientRect();
    date.style.left = `${rowDate.left - viewport.left}px`;
    date.style.top = `${rowDate.top - viewport.top}px`;
    const sheet = {
      top: `${row.top - viewport.top}px`, left: `${row.left - viewport.left}px`,
      width: `${row.width}px`, height: `${row.height}px`,
      boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / .12), 0 4px 16px rgb(0 0 0 / .09)',
    };
    const fullscreen = { top: '0px', left: '0px', width: `${viewport.width}px`,
      height: `${viewport.height}px`, boxShadow: 'inset 0 0 0 1px transparent, 0 4px 16px transparent' };
    const rowTitle = { transform: `translate(${title.left - destination.left}px, ${title.top - destination.top}px)` };
    const headerTitle = { transform: 'none' };
    if (reverse) {
      const duration = 420;
      return [
        surface.animate([fullscreen, sheet], { ...sheetTiming, duration }),
        heading.animate([headerTitle, rowTitle], { ...sheetTiming, duration }),
        heading.animate([{ opacity: zoom > 1 ? 0 : 1 }, { opacity: 1 }],
          { duration: 140, fill: 'both' }),
        date.animate([{ opacity: 0 }, { opacity: 1 }],
          { duration: duration * .3, delay: duration * .7, fill: 'both' }),
      ];
    }
    const rowClip = `inset(${row.top - viewport.top}px ${viewport.right - row.right}px ${viewport.bottom - row.bottom}px ${row.left - viewport.left}px)`;
    return [
      surface.animate([sheet, fullscreen], sheetTiming),
      heading.animate([rowTitle, headerTitle], sheetTiming),
      date.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'both' }),
      content.animate([{ clipPath: rowClip }, { clipPath: 'inset(0px)' }], sheetTiming),
      content.animate([{ opacity: 0 }, { opacity: 1 }],
        { duration: 200, delay: 250, easing: 'ease-out', fill: 'both' }),
    ];
  }

  async function dismiss() {
    if (closing || !dialog.open) return;
    closing = true;
    if (preparing || reducedMotion.matches) {
      finishDismiss();
      return;
    }

    dialog.setAttribute('data-closing', '');
    await Promise.allSettled(opening.map(motion => motion.finished));
    dialog.setAttribute('data-transitioning', '');
    const fade = content.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(10px)' }],
      { duration: 140, easing: 'ease-in', fill: 'both' });
    await fade.finished;
    const collapse = animateSheet(true);
    await Promise.all(collapse.map(motion => motion.finished));
    finishDismiss();
    [fade, ...collapse].forEach(motion => motion.cancel());
  }

  function loadPoster(url) {
    status.textContent = 'Loading poster…';
    status.setAttribute('data-loading', '');
    const poster = new Image(1739, 2610);
    image = poster;
    poster.alt = heading.textContent;
    poster.draggable = false;
    poster.src = url;
    return poster.decode().then(() => {
      if (!dialog.open || closing || image !== poster) return;
      stage.append(poster);
      status.textContent = '';
      status.removeAttribute('data-loading');
      render();
    }).catch(() => {
      if (!dialog.open || closing || image !== poster) return;
      status.removeAttribute('data-loading');
      status.textContent = 'The poster could not be loaded.';
    });
  }

  function loadDocument(view, url, label) {
    documentLoad?.();
    documentLoad = undefined;
    if (view === 'article') {
      const frame = document.createElement('iframe');
      frame.title = label;
      frame.setAttribute('sandbox', 'allow-same-origin allow-popups allow-popups-to-escape-sandbox');
      frame.addEventListener('load', () => {
        frame.contentDocument?.addEventListener('keydown', event => {
          if (event.key === 'Escape') dismiss();
        });
      });
      const controller = new AbortController();
      documentLoad = () => controller.abort();
      status.textContent = 'Loading article…';
      status.setAttribute('data-loading', '');
      return fetch(url, { signal: controller.signal }).then(async response => {
        if (!response.ok) throw new Error('Could not load the article');
        const article = new DOMParser().parseFromString(await response.text(), 'text/html');
        if (controller.signal.aborted) return;
        const base = article.createElement('base');
        base.href = response.url;
        article.head.prepend(base);
        article.querySelectorAll('script').forEach(script => script.remove());
        frame.srcdoc = '<!doctype html>' + article.documentElement.outerHTML;
        await new Promise(resolve => {
          frame.addEventListener('load', resolve, { once: true });
          controller.signal.addEventListener('abort', resolve, { once: true });
          reader.append(frame);
        });
        if (controller.signal.aborted) return;
        status.textContent = '';
        status.removeAttribute('data-loading');
      }).catch(() => {
        if (controller.signal.aborted) return;
        status.removeAttribute('data-loading');
        status.textContent = 'The article could not be loaded. Open the original in a new tab.';
      });
    }

    let cancelled = false, job, rendering;
    documentLoad = () => {
      cancelled = true;
      rendering?.cancel();
      job?.destroy();
    };
    status.textContent = 'Loading slides…';
    status.setAttribute('data-loading', '');
    return import(pdfBase + 'pdf.mjs').then(async pdfjs => {
      if (cancelled) return;
      pdfjs.GlobalWorkerOptions.workerSrc = pdfBase + 'pdf.worker.mjs';
      job = pdfjs.getDocument({ url, isEvalSupported: false });
      const pdf = await job.promise;
      if (cancelled) return;
      const deck = document.createElement('div');
      deck.className = 'writing-view-deck';
      const canvas = document.createElement('canvas');
      canvas.className = 'writing-view-slide';
      canvas.setAttribute('role', 'img');
      const nav = document.createElement('nav');
      nav.setAttribute('aria-label', 'Slides');
      const count = document.createElement('span');
      count.setAttribute('aria-live', 'polite');
      function button(text, step) {
        const control = document.createElement('button');
        control.type = 'button';
        control.textContent = text;
        control.addEventListener('click', () => showSlide(page + step));
        return control;
      }
      const previous = button('Previous', -1);
      const next = button('Next', 1);
      let page = 1, busy = false;
      async function showSlide(number) {
        if (busy || cancelled || number < 1 || number > pdf.numPages) return;
        busy = true;
        try {
          const slide = await pdf.getPage(number);
          if (cancelled) return;
          const bounds = slide.getViewport({ scale: 1 });
          const width = Math.min(reader.clientWidth - 32, (reader.clientHeight - 96) * bounds.width / bounds.height, 1200);
          const scale = Math.max(width, 1) / bounds.width;
          const viewport = slide.getViewport({ scale: scale * Math.min(devicePixelRatio, 2) });
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          canvas.style.width = `${width}px`;
          rendering = slide.render({ canvasContext: canvas.getContext('2d'), viewport });
          await rendering.promise;
          page = number;
          count.textContent = `${page} / ${pdf.numPages}`;
          canvas.setAttribute('aria-label', `Slide ${page} of ${pdf.numPages}`);
          const focused = document.activeElement;
          previous.disabled = page === 1;
          next.disabled = page === pdf.numPages;
          if (focused === previous && previous.disabled) next.focus();
          if (focused === next && next.disabled) previous.focus();
          status.textContent = '';
          status.removeAttribute('data-loading');
        } catch {
          if (cancelled) return;
          status.removeAttribute('data-loading');
          status.textContent = 'The slide could not be loaded. Open the original PDF in a new tab.';
        } finally {
          busy = false;
        }
      }
      nav.append(previous, count, next);
      deck.append(canvas, nav);
      reader.append(deck);
      await showSlide(1);
    }).catch(() => {
      if (cancelled) return;
      status.removeAttribute('data-loading');
      status.textContent = 'The slides could not be loaded. Open the original PDF in a new tab.';
    });
  }

  function openViewer(event) {
    if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (dialog.open) return;
    activeRow = event.currentTarget;
    const view = activeRow.dataset.writingView;
    dialog.dataset.view = view;
    const label = document.createElement('span');
    label.textContent = activeRow.querySelector('span').textContent;
    heading.replaceChildren(label);
    date.textContent = activeRow.querySelector('time').textContent;
    source.href = activeRow.href;
    dialog.showModal();
    document.documentElement.classList.add('poster-lightbox-open');
    activeRow.setAttribute('data-view-active', '');
    status.textContent = '';
    status.removeAttribute('data-loading');
    const ready = view === 'poster' ? loadPoster(activeRow.href) : loadDocument(view, activeRow.href, label.textContent);
    if (reducedMotion.matches) return;
    dialog.setAttribute('data-transitioning', '');
    dialog.setAttribute('data-preparing', '');
    preparing = true;
    const motions = animateSheet(false);
    opening = motions;
    motions.forEach(motion => {
      motion.pause();
      motion.currentTime = 0;
    });
    ready.then(() => {
      if (opening !== motions) return;
      preparing = false;
      dialog.removeAttribute('data-preparing');
      motions.forEach(motion => {
        motion.currentTime = 0;
        motion.play();
      });
    });
    Promise.allSettled(motions.map(motion => motion.finished)).then(() => {
      if (opening !== motions) return;
      opening = [];
      motions.forEach(motion => motion.cancel());
      dialog.removeAttribute('data-transitioning');
    });
  }

  triggers.forEach(trigger => {
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.addEventListener('click', openViewer);
  });

  function finishDismiss() {
    activeRow.removeAttribute('data-view-active');
    dialog.close();
    document.documentElement.classList.remove('poster-lightbox-open');
    image?.remove();
    image = undefined;
    opening.forEach(motion => motion.cancel());
    opening = [];
    preparing = false;
    documentLoad?.();
    documentLoad = undefined;
    reader.replaceChildren();
    closing = false;
    pointers.clear();
    dialog.removeAttribute('data-gesturing');
    dialog.removeAttribute('data-closing');
    dialog.removeAttribute('data-transitioning');
    dialog.removeAttribute('data-preparing');
    zoom = 1;
    x = y = pull = 0;
    render();
    activeRow.focus({ preventScroll: true });
    activeRow = undefined;
  }
  close.addEventListener('click', dismiss);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    dismiss();
  });
  zoomIn.addEventListener('click', () => setZoom(zoom * 2));
  zoomOut.addEventListener('click', () => setZoom(zoom / 2));
  window.addEventListener('resize', () => { if (dialog.open) render(); });

  dialog.addEventListener('keydown', event => {
    if (event.key === 'Tab') {
      const buttons = [...dialog.querySelectorAll('button:not(:disabled), a[href], iframe')].filter(el => el.getClientRects().length);
      const first = buttons[0];
      const last = buttons.at(-1);
      if (!buttons.includes(document.activeElement) ||
          document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
      return;
    }
    if (closing || dialog.dataset.view !== 'poster' || event.altKey || event.ctrlKey || event.metaKey) return;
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

  dialog.addEventListener('wheel', event => {
    if (dialog.dataset.view !== 'poster') return;
    event.preventDefault();
    if (closing || opening.length) return;
    const dx = event.deltaX * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientWidth : 1);
    const dy = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1);
    if (event.ctrlKey || event.metaKey) {
      setZoom(zoom * Math.exp(-dy * .005), point(event));
    } else if (zoom > 1) {
      x -= dx;
      y -= dy;
      render();
    }
  }, { passive: false });

  stage.addEventListener('pointerdown', event => {
    if (closing || opening.length || event.button !== 0 || pointers.size >= 2) return;
    const at = point(event);
    if (!pointers.size) moved = false;
    else moved = true;
    pointers.set(event.pointerId, { at, start: at, onImage: event.target === image });
    stage.setPointerCapture(event.pointerId);
    if (pointers.size === 2) {
      pull = 0;
      dialog.setAttribute('data-gesturing', '');
      render();
    }
  });

  stage.addEventListener('pointermove', event => {
    const pointer = pointers.get(event.pointerId);
    if (closing || !pointer) return;
    const at = point(event);
    const previous = pointer.at;
    if (!moved && distance(at, pointer.start) < 6) return;
    moved = true;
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
    if (closing || !pointer) return;
    pointers.delete(event.pointerId);
    if (pointers.size) {
      const remaining = pointers.values().next().value;
      remaining.start = remaining.at;
      return;
    }
    dialog.removeAttribute('data-gesturing');
    if (event.type === 'pointerup') {
      if (Math.abs(pull) >= 110 || (!moved && !pointer.onImage && zoom === 1)) {
        dismiss();
        return;
      }
      if (!moved && pointer.onImage && distance(point(event), pointer.start) < 6) setZoom(zoom === 1 ? 2 : 1);
    }
    pull = 0;
    render();
  }

  stage.addEventListener('pointerup', endGesture);
  stage.addEventListener('pointercancel', endGesture);
  stage.addEventListener('lostpointercapture', endGesture);
})();
