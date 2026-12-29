(() => {
  const triggers = document.querySelectorAll('[data-viewer-type][data-src]');
  const dialog = document.querySelector('.poster-lightbox');
  if (!triggers.length || !dialog?.showModal) return;

  const stage = dialog.querySelector('.poster-lightbox-stage');
  const surface = dialog.querySelector('.writing-view-surface');
  const heading = dialog.querySelector('.writing-view-title');
  const rowHeading = dialog.querySelector('.writing-view-row-title');
  const date = dialog.querySelector('.writing-view-date');
  const content = dialog.querySelector('.writing-view-content');
  const reader = dialog.querySelector('.writing-view-document');
  const status = dialog.querySelector('.poster-lightbox-status');
  const loader = dialog.querySelector('.writing-view-loader');
  const zoomIn = dialog.querySelector('[data-zoom-in]');
  const zoomOut = dialog.querySelector('[data-zoom-out]');
  const close = dialog.querySelector('[data-poster-close]');
  const maxZoom = 4;
  const panGutter = 32;
  const pdfBase = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const sheetDuration = 280;
  const pointers = new Map();
  let image, zoom = 1, x = 0, y = 0, pull = 0, moved = false;
  let widthFitted = false;
  let activeRow, opening, closing = false;
  let documentLoad;
  let stopLoader;
  let warmPoster, warmDeck, warmArticle;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const point = event => ({ x: event.clientX, y: event.clientY });

  const topOffset = scale => (image.offsetHeight * scale - stage.clientHeight) / 2 + panGutter;

  function render() {
    const ready = image?.parentNode === stage;
    const limit = (imageSize, stageSize) => zoom > 1 ? Math.max(0, (imageSize * zoom - stageSize) / 2) : 0;
    const maxX = limit(image?.offsetWidth || 0, stage.clientWidth);
    const maxY = !ready ? 0 : widthFitted ? topOffset(zoom) : zoom > 1 ? Math.max(0, topOffset(zoom)) : 0;
    x = clamp(x, -maxX, maxX);
    y = clamp(y, Math.min(-maxY, maxY), maxY);
    stage.style.setProperty('--poster-x', `${x}px`);
    stage.style.setProperty('--poster-y', `${y + pull}px`);
    stage.style.setProperty('--poster-zoom', zoom);
    stage.style.setProperty('--poster-scrim', 1 - Math.min(Math.abs(pull) / 180, 1) * .6);
    dialog.toggleAttribute('data-zoomed', widthFitted || zoom > 1);
    dialog.toggleAttribute('data-width-fitted', widthFitted);
    dialog.toggleAttribute('data-pulling', pull !== 0);
    const active = document.activeElement;
    zoomIn.disabled = !ready || widthFitted || zoom >= maxZoom;
    zoomOut.disabled = !ready || (!widthFitted && zoom <= 1);
    if (active === zoomIn && zoomIn.disabled) (zoomOut.disabled ? close : zoomOut).focus();
    if (active === zoomOut && zoomOut.disabled) (zoomIn.disabled ? close : zoomIn).focus();
  }

  function setZoom(value, from, to = from) {
    if (closing || opening || image?.parentNode !== stage) return;
    widthFitted = false;
    const next = clamp(value, 1, maxZoom);
    if (!from && zoom === 1 && next > 1) {
      x = 0;
      y = Math.max(0, topOffset(next));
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

  function stepZoom(increase) {
    if (closing || opening || image?.parentNode !== stage) return;
    if (increase && (widthFitted || zoom >= maxZoom)) return;
    if (!widthFitted && (increase ? zoom < 2 : zoom <= 2)) {
      setZoom(increase ? 2 : 1);
      return;
    }
    const gutter = parseFloat(getComputedStyle(dialog).getPropertyValue('--poster-gutter'));
    const fitWidthScale = (stage.clientWidth - 2 * gutter) / parseFloat(getComputedStyle(image).width);
    const next = increase ? Math.min(maxZoom, fitWidthScale > zoom ? fitWidthScale : zoom * 1.5) : 2;
    const readingOffset = Math.max(0, topOffset(zoom) - y);
    widthFitted = increase;
    y = topOffset(next) - (readingOffset <= panGutter ? 0 : readingOffset * next / zoom);
    x = increase ? 0 : x;
    zoom = next;
    pull = 0;
    render();
  }

  function animateSheet(reverse) {
    const viewport = dialog.getBoundingClientRect();
    const row = activeRow.parentElement.getBoundingClientRect();
    const title = activeRow.querySelector('span').getBoundingClientRect();
    heading.style.left = `${title.left - viewport.left}px`;
    const destination = heading.firstElementChild.getBoundingClientRect();
    const rowDate = activeRow.querySelector('time').getBoundingClientRect();
    date.style.left = `${rowDate.left - viewport.left}px`;
    date.style.top = `${rowDate.top - viewport.top}px`;
    const top = row.top - viewport.top;
    const left = row.left - viewport.left;
    const scaleX = row.width / viewport.width;
    const scaleY = row.height / viewport.height;
    const dy = destination.top - title.top;
    rowHeading.style.left = `${title.left - viewport.left}px`;
    rowHeading.style.top = `${title.top - viewport.top}px`;
    rowHeading.style.width = `${title.width}px`;
    surface.style.transformOrigin = '0 0';
    heading.style.transition = 'none';
    const zoomed = widthFitted || zoom > 1;
    function draw(p) {
      const remaining = 1 - p;
      surface.style.transform = `translate(${left * remaining}px, ${top * remaining}px) scale(${scaleX * remaining + p}, ${scaleY * remaining + p})`;
      heading.style.transform = `translateY(${-dy * remaining}px)`;
      rowHeading.style.transform = `translateY(${dy * p}px)`;
      heading.style.opacity = zoomed ? 0 : p;
      rowHeading.style.opacity = remaining;
      date.style.opacity = Math.max(0, 1 - p / .3);
    }
    draw(reverse ? 1 : 0);
    const start = performance.now();
    return new Promise(resolve => {
      function tick(now) {
        const t = clamp((now - start) / sheetDuration, 0, 1);
        const eased = t * t * (3 - 2 * t);
        if (reverse && t > 0) dialog.removeAttribute('data-screen-white');
        draw(reverse ? 1 - eased : eased);
        if (t < 1) requestAnimationFrame(tick);
        else {
          if (!reverse) dialog.setAttribute('data-screen-white', '');
          resolve();
        }
      }
      requestAnimationFrame(tick);
    });
  }

  function clearSheetMotion() {
    for (const element of [surface, heading, rowHeading, date]) {
      element.style.removeProperty('transform');
      element.style.removeProperty('opacity');
    }
    heading.style.removeProperty('transition');
  }

  async function dismiss() {
    if (closing || !dialog.open) return;
    closing = true;
    stopLoader?.();
    if (reducedMotion.matches && !opening) {
      finishDismiss();
      return;
    }

    dialog.setAttribute('data-closing', '');
    if (opening) await opening;
    dialog.setAttribute('data-transitioning', '');
    const fade = content.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(8px)' }],
      { duration: 160, easing: 'ease-in', fill: 'both' });
    await fade.finished;
    await animateSheet(true);
    finishDismiss();
    fade.cancel();
  }

  function loadViewerMedia(view, src, filled = Promise.resolve()) {
    const loading = view === 'poster' ? loadPoster(src, filled) : loadDocument(view, src);
    let timer;
    const stop = () => {
      if (stopLoader !== stop) return;
      clearTimeout(timer);
      loader.setAttribute('hidden', '');
      stopLoader = undefined;
    };
    stopLoader = stop;
    filled.then(() => {
      if (stopLoader !== stop) return;
      timer = setTimeout(() => loader.removeAttribute('hidden'), 150);
    });
    loading.then(stop, stop);
  }

  function loadPoster(url, filled) {
    const poster = warmPoster || createPoster(url);
    warmPoster = undefined;
    image = poster;
    poster.alt = heading.textContent;
    poster.draggable = false;
    const isCurrent = () => dialog.open && !closing && image === poster;
    return filled.then(async () => {
      if (!isCurrent()) return;
      await poster.decode();
      if (!isCurrent()) return;
      stage.append(poster);
      status.textContent = '';
      status.removeAttribute('data-loading');
      render();
    }).catch(() => {
      if (!isCurrent()) return;
      status.removeAttribute('data-loading');
      status.textContent = 'The poster could not be loaded.';
    });
  }

  function createPoster(url) {
    const poster = new Image(1739, 2610);
    poster.src = url;
    return poster;
  }

  function prepareDeck(url) {
    let stopped = false, job;
    const ready = import(pdfBase + 'pdf.mjs').then(async pdfjs => {
      if (stopped) return;
      pdfjs.GlobalWorkerOptions.workerSrc = pdfBase + 'pdf.worker.mjs';
      job = pdfjs.getDocument({ url, isEvalSupported: false, disableStream: true, disableAutoFetch: true });
      const pdf = await job.promise;
      const first = await pdf.getPage(1);
      await first.getOperatorList();
      return { pdf, first };
    });
    return {
      ready,
      stop() {
        stopped = true;
        job?.destroy().catch(() => {});
      },
    };
  }

  async function fetchArticle(url, signal) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('Could not load the article');
    return { html: await response.text(), url: response.url };
  }

  function warmWritingMedia() {
    const writing = document.querySelector('#writing');
    if (!writing || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      if (dialog.open) return;
      warmArticle = fetchArticle(writing.querySelector('[data-viewer-type="article"]').dataset.src)
        .catch(() => undefined);
      const poster = warmPoster = createPoster(writing.querySelector('[data-viewer-type="poster"]').dataset.src);
      poster.decode().catch(() => {
        if (warmPoster === poster) warmPoster = undefined;
      });
      const deck = warmDeck = prepareDeck(writing.querySelector('[data-viewer-type="deck"]').dataset.src);
      const discard = () => {
        if (warmDeck !== deck) return;
        warmDeck = undefined;
        deck.stop();
      };
      const timeout = setTimeout(discard, 15000);
      deck.ready.then(() => clearTimeout(timeout), () => {
        clearTimeout(timeout);
        discard();
      });
    }, { rootMargin: '600px 0px' });
    observer.observe(writing);
  }
  if (document.readyState === 'complete') warmWritingMedia();
  else window.addEventListener('load', warmWritingMedia, { once: true });

  function loadDocument(view, url) {
    documentLoad?.();
    documentLoad = undefined;
    if (view === 'article') {
      const controller = new AbortController();
      documentLoad = () => controller.abort();
      const prepared = warmArticle;
      warmArticle = undefined;
      return Promise.resolve(prepared).then(async article => {
        if (controller.signal.aborted) return;
        const { html, url: articleUrl } = article || await fetchArticle(url, controller.signal);
        if (controller.signal.aborted) return;
        const page = document.createElement('template');
        page.innerHTML = html;
        const main = page.content.querySelector('.article-shell');
        if (!main?.querySelector('article.article-card')?.textContent.trim()) throw new Error('Article not found');
        const frame = document.createElement('iframe');
        frame.title = heading.textContent;
        frame.setAttribute('sandbox', 'allow-same-origin');
        const base = document.createElement('base');
        base.href = articleUrl;
        const stylesheet = document.createElement('link');
        stylesheet.rel = 'stylesheet';
        stylesheet.href = new URL('/styles.css', articleUrl).href;
        frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          ${base.outerHTML}${stylesheet.outerHTML}
          <style>
            html, body.article-page { background: #ffffff; }
            @media (max-width: 640px) {
              .article-shell { display: block; min-height: 0; padding: 16px 20px 24px; }
              .article-card { max-height: none; overflow: visible; padding: 0; }
            }
          </style>
          </head><body class="article-page">${main.outerHTML}</body></html>`;
        await new Promise(resolve => {
          frame.addEventListener('load', resolve, { once: true });
          controller.signal.addEventListener('abort', resolve, { once: true });
          reader.append(frame);
        });
        if (controller.signal.aborted) return;
        frame.contentDocument.addEventListener('keydown', event => {
          if (event.key === 'Escape') dismiss();
        });
        await frame.contentDocument.fonts.ready;
        if (controller.signal.aborted) return;
        status.textContent = '';
      }).catch(() => {
        if (controller.signal.aborted) return;
        status.textContent = 'The article could not be loaded.';
      });
    }

    const prepared = warmDeck || prepareDeck(url);
    warmDeck = undefined;
    let cancelled = false, rendering;
    const stopLoading = () => {
      cancelled = true;
      clearTimeout(timeout);
      rendering?.cancel();
      prepared.stop();
    };
    const timeout = setTimeout(() => {
      stopLoading();
      reader.replaceChildren();
      status.removeAttribute('data-loading');
      status.textContent = 'The slides took too long to load. Close and reopen to try again.';
    }, 15000);
    documentLoad = stopLoading;
    return prepared.ready.then(async ({ pdf, first }) => {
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
          const slide = number === 1 ? first : await pdf.getPage(number);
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
          status.textContent = 'The slide could not be loaded.';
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
      status.textContent = 'The slides could not be loaded.';
    }).finally(() => clearTimeout(timeout));
  }

  function openViewer(event) {
    if (event.defaultPrevented || dialog.open) return;
    activeRow = event.currentTarget;
    const { viewerType: view, src } = activeRow.dataset;
    dialog.dataset.view = view;
    const label = document.createElement('span');
    label.textContent = activeRow.querySelector('span').textContent;
    heading.replaceChildren(label);
    rowHeading.textContent = label.textContent;
    date.textContent = activeRow.querySelector('time').textContent;
    dialog.showModal();
    document.documentElement.classList.add('poster-lightbox-open');
    activeRow.setAttribute('data-view-active', '');
    status.textContent = '';
    status.removeAttribute('data-loading');
    if (reducedMotion.matches) {
      heading.style.left = `${activeRow.querySelector('span').getBoundingClientRect().left - dialog.getBoundingClientRect().left}px`;
      dialog.setAttribute('data-screen-white', '');
      loadViewerMedia(view, src);
      return;
    }
    dialog.setAttribute('data-transitioning', '');
    content.style.opacity = 0;
    const filled = animateSheet(false);
    opening = filled.then(async () => {
      const reveal = content.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
        { duration: 220, easing: 'cubic-bezier(.4, 0, .6, 1)', fill: 'both' });
      await reveal.finished;
      content.style.removeProperty('opacity');
      reveal.cancel();
      clearSheetMotion();
      dialog.removeAttribute('data-transitioning');
      opening = undefined;
    });
    loadViewerMedia(view, src, filled);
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
    clearSheetMotion();
    documentLoad?.();
    documentLoad = undefined;
    reader.replaceChildren();
    closing = false;
    pointers.clear();
    dialog.removeAttribute('data-gesturing');
    dialog.removeAttribute('data-closing');
    dialog.removeAttribute('data-transitioning');
    dialog.removeAttribute('data-screen-white');
    zoom = 1;
    widthFitted = false;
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
  zoomIn.addEventListener('click', () => stepZoom(true));
  zoomOut.addEventListener('click', () => stepZoom(false));
  window.addEventListener('resize', () => { if (dialog.open) render(); });

  dialog.addEventListener('keydown', event => {
    if (event.key === 'Tab') {
      const buttons = [...dialog.querySelectorAll('button:not(:disabled), iframe')].filter(el => el.getClientRects().length);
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
      case '+': case '=': stepZoom(true); break;
      case '-': stepZoom(false); break;
      case '0': setZoom(1); break;
      case 'ArrowLeft': if (!widthFitted && zoom === 1) return; x += 50; render(); break;
      case 'ArrowRight': if (!widthFitted && zoom === 1) return; x -= 50; render(); break;
      case 'ArrowUp': if (!widthFitted && zoom === 1) return; y += 50; render(); break;
      case 'ArrowDown': if (!widthFitted && zoom === 1) return; y -= 50; render(); break;
      default: return;
    }
    event.preventDefault();
  });

  dialog.addEventListener('wheel', event => {
    if (dialog.dataset.view !== 'poster') return;
    event.preventDefault();
    if (closing || opening) return;
    const dx = event.deltaX * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientWidth : 1);
    const dy = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1);
    if (event.ctrlKey || event.metaKey) {
      setZoom(zoom * Math.exp(-dy * .005), point(event));
    } else if (widthFitted || zoom > 1) {
      x -= dx;
      y -= dy;
      render();
    }
  }, { passive: false });

  stage.addEventListener('pointerdown', event => {
    if (closing || opening || event.button !== 0 || pointers.size >= 2) return;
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
    } else if (widthFitted || zoom > 1) {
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
      if (Math.abs(pull) >= 110 || (!moved && !pointer.onImage && !widthFitted && zoom === 1)) {
        dismiss();
        return;
      }
      if (!moved && pointer.onImage && distance(point(event), pointer.start) < 6) setZoom(!widthFitted && zoom === 1 ? 2 : 1);
    }
    pull = 0;
    render();
  }

  stage.addEventListener('pointerup', endGesture);
  stage.addEventListener('pointercancel', endGesture);
  stage.addEventListener('lostpointercapture', endGesture);
})();
