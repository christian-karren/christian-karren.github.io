const WRITING_ITEMS = {
  'advertising-creative': {
    type: 'article',
    kind: 'Essay',
    path: '/article.html',
  },
  'tech-history': {
    type: 'deck',
    kind: 'Slide Deck',
    path: '/assets/TechHistory.pdf',
  },
  'factgrid-poster': {
    type: 'poster',
    kind: 'Research Poster',
    path: '/assets/factgrid-poster.png',
  },
};

const PDFJS_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const mobileQuery = matchMedia('(max-width: 768px)');

/* ── Spatial Product Stage & Tactile Dock ────────────────────────────────── */

function initProductStage() {
  const shell = document.querySelector('[data-product-stage]');
  if (!shell) return;

  const slides = [...shell.querySelectorAll('.stage-slide')];
  const tabs = [...shell.querySelectorAll('.studio-dock-tab')];
  const indicator = shell.querySelector('[data-dock-indicator]');
  const prevBtn = shell.querySelector('[data-stage-prev]');
  const nextBtn = shell.querySelector('[data-stage-next]');
  const tablist = shell.querySelector('[data-dock-tablist]');

  let activeIndex = 0;

  function positionIndicator(instant = false) {
    if (!indicator || mobileQuery.matches) return;
    const tab = tabs[activeIndex];
    if (!tab) return;
    if (instant) {
      indicator.style.transition = 'none';
    }
    indicator.style.width = `${tab.offsetWidth}px`;
    indicator.style.transform = `translate3d(${tab.offsetLeft}px, 0, 0)`;
    if (instant) {
      indicator.getBoundingClientRect();
      indicator.style.removeProperty('transition');
    }
  }

  function selectProduct(nextIndex, focusTab = false) {
    const count = slides.length;
    const target = ((nextIndex % count) + count) % count;
    if (target === activeIndex) {
      if (focusTab) tabs[target]?.focus();
      return;
    }

    const direction = target > activeIndex ? 'from-right' : 'from-left';
    const currentSlide = slides[activeIndex];
    const nextSlide = slides[target];

    if (!mobileQuery.matches && !reducedMotion.matches) {
      nextSlide.style.transition = 'none';
      nextSlide.dataset.dir = direction;
      nextSlide.getBoundingClientRect();
      nextSlide.style.removeProperty('transition');
    }

    currentSlide.removeAttribute('data-active');
    nextSlide.removeAttribute('data-dir');
    nextSlide.setAttribute('data-active', '');

    tabs.forEach((tab, idx) => {
      const selected = idx === target;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });

    activeIndex = target;
    shell.dataset.activeProduct = nextSlide.dataset.productKey || 'starlee';
    positionIndicator(false);

    if (focusTab) {
      tabs[target]?.focus();
    }
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const idx = Number(tab.dataset.targetIndex);
      if (!Number.isNaN(idx)) selectProduct(idx);
    });
  });

  tablist?.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      selectProduct(activeIndex + 1, true);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      selectProduct(activeIndex - 1, true);
    } else if (event.key === 'Home') {
      event.preventDefault();
      selectProduct(0, true);
    } else if (event.key === 'End') {
      event.preventDefault();
      selectProduct(slides.length - 1, true);
    }
  });

  prevBtn?.addEventListener('click', () => selectProduct(activeIndex - 1));
  nextBtn?.addEventListener('click', () => selectProduct(activeIndex + 1));

  window.addEventListener('resize', () => positionIndicator(true));
  if (document.fonts?.ready) {
    document.fonts.ready.then(() => positionIndicator(true));
  }
  positionIndicator(true);
}

/* ── In-Page Slide-Over / Sheet Reader for Writing & Research ────────────── */

function initSheetReader() {
  const triggers = [...document.querySelectorAll('.writing-row[data-item-id]')];
  const dialog = document.querySelector('[data-studio-sheet]');
  if (!triggers.length || !dialog?.showModal) return;

  const backdrop = dialog.querySelector('[data-sheet-backdrop]');
  const kindEl = dialog.querySelector('[data-sheet-kind]');
  const titleEl = dialog.querySelector('[data-sheet-title]');
  const dateEl = dialog.querySelector('[data-sheet-date]');
  const posterStage = dialog.querySelector('[data-poster-stage]');
  const docContainer = dialog.querySelector('[data-sheet-document]');
  const statusEl = dialog.querySelector('[data-sheet-status]');
  const loaderEl = dialog.querySelector('[data-sheet-loader]');
  const zoomInBtn = dialog.querySelector('[data-zoom-in]');
  const zoomOutBtn = dialog.querySelector('[data-zoom-out]');
  const closeBtn = dialog.querySelector('[data-sheet-close]');

  let activeTrigger = null;
  let closing = false;
  let cancelCurrentLoad = null;
  let stopLoader = null;
  let activeKeyHandler = null;

  // Poster pan & zoom state
  let posterImg = null;
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let dragging = false;
  let dragStart = null;
  const maxZoom = 3.5;

  // Warm prefetch cache
  let warmArticle = null;
  let warmPoster = null;
  let warmDeck = null;

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

  function updatePosterTransform() {
    if (!posterImg || posterImg.parentNode !== posterStage) return;
    const maxX = zoom > 1 ? Math.max(0, (posterImg.offsetWidth * zoom - posterStage.clientWidth) / 2 + 24) : 0;
    const maxY = zoom > 1 ? Math.max(0, (posterImg.offsetHeight * zoom - posterStage.clientHeight) / 2 + 24) : 0;
    panX = clamp(panX, -maxX, maxX);
    panY = clamp(panY, -maxY, maxY);
    posterStage.style.setProperty('--poster-x', `${panX}px`);
    posterStage.style.setProperty('--poster-y', `${panY}px`);
    posterStage.style.setProperty('--poster-zoom', String(zoom));
    dialog.toggleAttribute('data-zoomed', zoom > 1);
    zoomInBtn.disabled = zoom >= maxZoom;
    zoomOutBtn.disabled = zoom <= 1;
  }

  function stepPosterZoom(increase) {
    if (!posterImg) return;
    const next = increase ? Math.min(maxZoom, zoom === 1 ? 2 : zoom + 0.75) : Math.max(1, zoom - 0.75);
    zoom = next;
    if (zoom === 1) {
      panX = 0;
      panY = 0;
    }
    updatePosterTransform();
  }

  async function fetchArticle(path, signal) {
    const res = await fetch(path, { signal });
    if (!res.ok) throw new Error('Article fetch failed');
    return { html: await res.text(), url: res.url };
  }

  function createPoster(path) {
    const img = new Image();
    img.src = path;
    img.draggable = false;
    return img;
  }

  function prepareDeck(path) {
    let stopped = false;
    let job = null;
    const ready = import(PDFJS_BASE + 'pdf.mjs').then(async (pdfjs) => {
      if (stopped) return null;
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_BASE + 'pdf.worker.mjs';
      job = pdfjs.getDocument({ url: path, isEvalSupported: false, disableStream: true, disableAutoFetch: true });
      const pdf = await job.promise;
      const first = await pdf.getPage(1);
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

  function warmMedia() {
    const writingSection = document.querySelector('#writing');
    if (!writingSection || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        warmArticle = fetchArticle(WRITING_ITEMS['advertising-creative'].path).catch(() => null);
        const img = createPoster(WRITING_ITEMS['factgrid-poster'].path);
        warmPoster = img;
        img.decode().catch(() => {
          if (warmPoster === img) warmPoster = null;
        });
        warmDeck = prepareDeck(WRITING_ITEMS['tech-history'].path);
      },
      { rootMargin: '500px 0px' },
    );
    observer.observe(writingSection);
  }

  if (document.readyState === 'complete') warmMedia();
  else window.addEventListener('load', warmMedia, { once: true });

  function startLoaderDelay(promise) {
    stopLoader?.();
    let timer = setTimeout(() => loaderEl.removeAttribute('hidden'), 180);
    const stop = () => {
      clearTimeout(timer);
      loaderEl.setAttribute('hidden', '');
      if (stopLoader === stop) stopLoader = null;
    };
    stopLoader = stop;
    promise.finally(stop);
  }

  function loadArticle(path) {
    const controller = new AbortController();
    cancelCurrentLoad = () => controller.abort();
    const cached = warmArticle;
    warmArticle = null;

    const job = Promise.resolve(cached)
      .then(async (result) => {
        if (controller.signal.aborted) return;
        const { html, url } = result || (await fetchArticle(path, controller.signal));
        if (controller.signal.aborted) return;
        const tpl = document.createElement('template');
        tpl.innerHTML = html;
        const shell = tpl.content.querySelector('.article-shell');
        if (!shell) throw new Error('Missing article content');

        const frame = document.createElement('iframe');
        frame.className = 'sheet-article-frame';
        frame.title = titleEl.textContent || 'Article';
        frame.setAttribute('sandbox', 'allow-same-origin');

        const base = document.createElement('base');
        base.href = url;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = new URL('/styles.css', url).href;

        frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          ${base.outerHTML}${link.outerHTML}
          <style>
            html, body.article-page {
              background: #0d0e11 !important;
              color: #e4e6eb !important;
              color-scheme: dark;
              font-family: Inter, -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
              -webkit-font-smoothing: antialiased;
            }
            .article-shell {
              min-height: 0;
              display: block;
              padding: 36px clamp(24px, 4.5vw, 56px) 64px;
              background: transparent !important;
            }
            .article-card {
              max-width: 680px;
              max-height: none;
              overflow: visible;
              padding: 0;
              background: transparent !important;
              border: 0 !important;
              box-shadow: none !important;
              color: #d6dae2 !important;
            }
            .article-header h1, .article-section h2, .article-card h3 {
              font-family: Inter, -apple-system, BlinkMacSystemFont, system-ui, sans-serif;
              letter-spacing: -0.025em;
              color: #f3f4f6 !important;
            }
            .article-card p, .article-card li {
              color: #c8cdd6 !important;
              line-height: 1.72;
            }
            .article-meta, .article-subtitle, .article-card figcaption {
              color: #8a909b !important;
            }
            .article-card a {
              color: #e8ecf4 !important;
              text-decoration-color: rgba(255, 255, 255, 0.32);
            }
            .article-card hr, .article-header {
              border-color: rgba(255, 255, 255, 0.09) !important;
            }
            .article-sources li {
              background: #121418 !important;
              border: 1px solid rgba(255, 255, 255, 0.09) !important;
              border-radius: 0 !important;
              color: #d6dae2 !important;
            }
            .article-card img {
              background: #f5f5f3;
              padding: 16px;
              border: 1px solid rgba(255, 255, 255, 0.14);
            }
            .article-card svg text, .article-card svg tspan {
              fill: #d6dae2 !important;
            }
            .article-card .timeline-year, .article-card .timeline-title {
              color: #f3f4f6 !important;
            }
            .article-card .timeline-desc, .article-card .timeline-note {
              color: #9a9fa8 !important;
            }
          </style>
        </head><body class="article-page">${shell.outerHTML}</body></html>`;

        await new Promise((resolve) => {
          frame.addEventListener('load', resolve, { once: true });
          controller.signal.addEventListener('abort', resolve, { once: true });
          docContainer.append(frame);
        });

        if (controller.signal.aborted) return;
        frame.contentDocument?.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') dismissSheet();
        });
        statusEl.textContent = '';
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        statusEl.textContent = 'The article could not be opened.';
      });

    startLoaderDelay(job);
  }

  function loadPoster(path) {
    let cancelled = false;
    cancelCurrentLoad = () => {
      cancelled = true;
    };

    const img = warmPoster || createPoster(path);
    warmPoster = null;
    img.alt = titleEl.textContent || 'Research poster';
    posterImg = img;
    zoom = 1;
    panX = 0;
    panY = 0;

    const job = img
      .decode()
      .then(() => {
        if (cancelled) return;
        posterStage.replaceChildren(img);
        statusEl.textContent = '';
        updatePosterTransform();
      })
      .catch(() => {
        if (cancelled) return;
        statusEl.textContent = 'The poster could not be opened.';
      });

    startLoaderDelay(job);
  }

  function loadDeck(path) {
    const prepared = warmDeck || prepareDeck(path);
    warmDeck = null;
    let cancelled = false;
    let renderTask = null;

    cancelCurrentLoad = () => {
      cancelled = true;
      renderTask?.cancel();
      prepared.stop();
    };

    const job = prepared.ready
      .then(async (result) => {
        if (cancelled || !result) return;
        const { pdf, first } = result;
        const deck = document.createElement('div');
        deck.className = 'sheet-deck';

        const canvas = document.createElement('canvas');
        canvas.className = 'sheet-slide-canvas';
        canvas.setAttribute('role', 'img');

        const nav = document.createElement('nav');
        nav.className = 'sheet-deck-nav';
        nav.setAttribute('aria-label', 'Slide navigation');

        const prev = document.createElement('button');
        prev.type = 'button';
        prev.textContent = 'Previous';

        const count = document.createElement('span');
        count.setAttribute('aria-live', 'polite');

        const next = document.createElement('button');
        next.type = 'button';
        next.textContent = 'Next';

        let current = 1;
        let busy = false;

        async function showSlide(num) {
          if (busy || cancelled || num < 1 || num > pdf.numPages) return;
          busy = true;
          try {
            const page = num === 1 ? first : await pdf.getPage(num);
            if (cancelled) return;
            const bounds = page.getViewport({ scale: 1 });
            const maxW = Math.min(docContainer.clientWidth - 40, 840);
            const maxH = Math.max(240, docContainer.clientHeight - 116);
            const width = Math.min(maxW, (maxH * bounds.width) / bounds.height);
            const scale = Math.max(width, 1) / bounds.width;
            const vp = page.getViewport({ scale: scale * Math.min(devicePixelRatio || 1, 2) });
            canvas.width = Math.ceil(vp.width);
            canvas.height = Math.ceil(vp.height);
            canvas.style.width = `${width}px`;
            renderTask = page.render({ canvasContext: canvas.getContext('2d'), viewport: vp });
            await renderTask.promise;
            current = num;
            count.textContent = `${current} / ${pdf.numPages}`;
            canvas.setAttribute('aria-label', `Slide ${current} of ${pdf.numPages}`);
            prev.disabled = current === 1;
            next.disabled = current === pdf.numPages;
            statusEl.textContent = '';
          } catch {
            if (!cancelled) statusEl.textContent = 'The slide could not be displayed.';
          } finally {
            busy = false;
          }
        }

        prev.addEventListener('click', () => showSlide(current - 1));
        next.addEventListener('click', () => showSlide(current + 1));

        activeKeyHandler = (event) => {
          if (event.key === 'ArrowRight') showSlide(current + 1);
          else if (event.key === 'ArrowLeft') showSlide(current - 1);
        };
        dialog.addEventListener('keydown', activeKeyHandler);

        nav.append(prev, count, next);
        deck.append(canvas, nav);
        docContainer.append(deck);
        await showSlide(1);
      })
      .catch(() => {
        if (!cancelled) statusEl.textContent = 'The slides could not be opened.';
      });

    startLoaderDelay(job);
  }

  function openSheet(trigger) {
    if (dialog.open || closing) return;
    const itemId = trigger.dataset.itemId;
    const item = WRITING_ITEMS[itemId];
    if (!item) return;

    activeTrigger = trigger;
    const rowTitle = trigger.querySelector('.writing-row-title')?.textContent?.trim() || '';
    const rowDate = trigger.querySelector('time')?.textContent?.trim() || '';

    kindEl.textContent = item.kind;
    titleEl.textContent = rowTitle;
    dateEl.textContent = rowDate;
    statusEl.textContent = '';

    const isPoster = item.type === 'poster';
    posterStage.hidden = !isPoster;
    docContainer.hidden = isPoster;
    zoomInBtn.hidden = !isPoster;
    zoomOutBtn.hidden = !isPoster;
    zoomInBtn.disabled = true;
    zoomOutBtn.disabled = true;

    posterStage.replaceChildren();
    docContainer.replaceChildren();

    dialog.showModal();
    document.documentElement.classList.add('sheet-open');
    requestAnimationFrame(() => {
      dialog.dataset.state = 'open';
    });

    closeBtn.focus({ preventScroll: true });

    if (item.type === 'article') loadArticle(item.path);
    else if (item.type === 'deck') loadDeck(item.path);
    else if (item.type === 'poster') loadPoster(item.path);
  }

  function finishClose() {
    cancelCurrentLoad?.();
    cancelCurrentLoad = null;
    stopLoader?.();
    if (activeKeyHandler) {
      dialog.removeEventListener('keydown', activeKeyHandler);
      activeKeyHandler = null;
    }
    posterStage.replaceChildren();
    docContainer.replaceChildren();
    posterImg = null;
    zoom = 1;
    panX = 0;
    panY = 0;
    dialog.removeAttribute('data-state');
    dialog.removeAttribute('data-zoomed');
    dialog.removeAttribute('data-gesturing');
    dialog.close();
    document.documentElement.classList.remove('sheet-open');
    closing = false;
    activeTrigger?.focus({ preventScroll: true });
    activeTrigger = null;
  }

  function dismissSheet() {
    if (!dialog.open || closing) return;
    closing = true;
    if (reducedMotion.matches) {
      finishClose();
      return;
    }
    dialog.dataset.state = 'closing';
    setTimeout(finishClose, 195);
  }

  // Poster pointer pan + double-click zoom
  posterStage.addEventListener('dblclick', () => {
    if (!posterImg) return;
    if (zoom > 1) {
      zoom = 1;
      panX = 0;
      panY = 0;
    } else {
      zoom = 2.2;
    }
    updatePosterTransform();
  });

  posterStage.addEventListener('pointerdown', (e) => {
    if (!posterImg || zoom <= 1) return;
    dragging = true;
    dragStart = { x: e.clientX - panX, y: e.clientY - panY };
    dialog.setAttribute('data-gesturing', '');
    posterStage.setPointerCapture(e.pointerId);
  });

  posterStage.addEventListener('pointermove', (e) => {
    if (!dragging || !dragStart) return;
    panX = e.clientX - dragStart.x;
    panY = e.clientY - dragStart.y;
    updatePosterTransform();
  });

  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    dragStart = null;
    dialog.removeAttribute('data-gesturing');
  };

  posterStage.addEventListener('pointerup', endDrag);
  posterStage.addEventListener('pointercancel', endDrag);

  // Poster keyboard pan & zoom when zoomed in
  dialog.addEventListener('keydown', (e) => {
    if (!dialog.open || !posterImg || posterStage.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      stepPosterZoom(true);
      return;
    }
    if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      stepPosterZoom(false);
      return;
    }
    if (zoom <= 1) return;
    const step = e.shiftKey ? 120 : 48;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      panX += step;
      updatePosterTransform();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      panX -= step;
      updatePosterTransform();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      panY += step;
      updatePosterTransform();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      panY -= step;
      updatePosterTransform();
    } else if (e.key === '0' || e.key === 'Home') {
      e.preventDefault();
      zoom = 1;
      panX = 0;
      panY = 0;
      updatePosterTransform();
    }
  });

  triggers.forEach((btn) => {
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.addEventListener('click', () => openSheet(btn));
  });

  zoomInBtn.addEventListener('click', () => stepPosterZoom(true));
  zoomOutBtn.addEventListener('click', () => stepPosterZoom(false));
  closeBtn.addEventListener('click', dismissSheet);
  backdrop.addEventListener('click', dismissSheet);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    dismissSheet();
  });
  window.addEventListener('resize', () => {
    if (dialog.open && posterImg) updatePosterTransform();
  });
}

initProductStage();
initSheetReader();
