/*!
 * Adapted from https://chanhdai.com/components/apple-carousel
 *
 * MIT License
 * Copyright (c) 2026 Chánh Đại
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

const CLONE_COUNT = 4;
const SETTLE_DELAY = 150;
const DURATION = 3600;
const SCROLL_BASE_DURATION = .5;
const SCROLL_EXTRA_CARD_DURATION = .1;
const SCROLL_MAX_DURATION = .9;
const ICON_DURATION = .3;

const PAUSE_ICON = [
  'M5.5 5.5L8.5 5.5L8.5 18.5L5.5 18.5Z',
  'M15.5 5.5L18.5 5.5L18.5 18.5L15.5 18.5Z',
];
const PLAY_ICON = [
  'M7.5 5.87L13 9.08L13 14.92L7.5 18.13Z',
  'M13 9.08L18.01 12L18.01 12L13 14.92Z',
];
const PATH_NUMBER = /[\d.]+/g;

function springFrequency(duration) {
  return 2 * Math.PI / (1.2 * duration);
}

function cloneSlide(slide, suffix) {
  const clone = slide.cloneNode(true);
  clone.removeAttribute('id');
  clone.dataset.clone = '';
  clone.inert = true;
  clone.setAttribute('aria-hidden', 'true');
  for (const child of clone.querySelectorAll('[id]')) child.id += suffix;
  for (const attribute of ['aria-labelledby', 'aria-describedby']) {
    for (const child of clone.querySelectorAll(`[${attribute}]`)) {
      child.setAttribute(attribute, child.getAttribute(attribute).split(/\s+/).map(id => id + suffix).join(' '));
    }
  }
  return clone;
}

function mountCarousel(root) {
  const viewport = root.querySelector('.apple-carousel-content');
  const list = root.querySelector('.apple-carousel-list');
  const slides = [...list.children];
  const tabs = [...root.querySelectorAll('.apple-carousel-tab')];
  const playButton = root.querySelector('.apple-carousel-play-button');
  const paths = [...playButton.querySelectorAll('path')];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  if (slides.length < 2 || slides.length !== tabs.length) return;

  slides.forEach((slide, i) => { slide.dataset.index = i; });
  const cloneCount = Math.min(CLONE_COUNT, slides.length);
  list.prepend(...slides.slice(-cloneCount).map(slide => cloneSlide(slide, '-leading')));
  list.append(...slides.slice(0, cloneCount).map(slide => cloneSlide(slide, '-trailing')));
  const allSlides = [...list.children];
  slides.forEach((slide, i) => {
    slide.setAttribute('role', 'tabpanel');
    slide.setAttribute('aria-labelledby', tabs[i].id);
  });

  let index = -1;
  let playback = 'auto';
  let isPlaying = false;
  let inView = false;
  let progress;
  let iconFrame = 0;
  let scrollAnimation;
  let scrollFrame = 0;
  let settleTimer;
  let writtenScrollLeft = NaN;

  function getSnapLeft(slide) {
    const start = getComputedStyle(slide).scrollSnapAlign === 'start';
    const inset = start ? parseFloat(getComputedStyle(viewport).scrollPaddingInlineStart) || 0
      : (viewport.clientWidth - slide.offsetWidth) / 2;
    return Math.min(viewport.scrollWidth - viewport.clientWidth, Math.max(0, slide.offsetLeft - inset));
  }

  function nearestSlide() {
    let nearest;
    let minDistance = Infinity;
    for (const slide of allSlides) {
      const distance = Math.abs(getSnapLeft(slide) - viewport.scrollLeft);
      const tie = Math.abs(distance - minDistance) < 1;
      if (tie ? Number(slide.dataset.index) === index : distance < minDistance) {
        nearest = slide;
        minDistance = distance;
      }
    }
    return nearest;
  }

  function morphIcon(instant = reducedMotion.matches) {
    cancelAnimationFrame(iconFrame);
    const target = isPlaying ? PAUSE_ICON : PLAY_ICON;
    const from = paths.map(path => path.getAttribute('d').match(PATH_NUMBER).map(Number));
    const to = target.map(path => path.match(PATH_NUMBER).map(Number));
    const start = performance.now();
    const frequency = springFrequency(ICON_DURATION);
    function tick(now) {
      const t = (now - start) / 1000;
      const decay = Math.exp(-frequency * t);
      const remaining = (1 + frequency * t) * decay;
      if (instant || (remaining < .005 && frequency ** 2 * t * decay < .02)) {
        paths.forEach((path, i) => path.setAttribute('d', target[i]));
        return;
      }
      paths.forEach((path, i) => {
        let n = 0;
        path.setAttribute('d', target[i].replace(PATH_NUMBER, () => {
          const value = to[i][n] + (from[i][n] - to[i][n]) * remaining;
          n++;
          return value.toFixed(3);
        }));
      });
      iconFrame = requestAnimationFrame(tick);
    }
    if (instant) tick(start);
    else iconFrame = requestAnimationFrame(tick);
  }

  function syncPlayback() {
    const playing = inView && (playback === 'playing' || (playback === 'auto' && !reducedMotion.matches));
    if (playing !== isPlaying) {
      isPlaying = playing;
      root.toggleAttribute('data-playing', playing);
      playButton.setAttribute('aria-label', playing ? 'Pause gallery' : 'Play gallery');
      morphIcon();
    }
    if (playing) progress.play();
    else progress.pause();
  }

  function selectSlide(next) {
    if (index === next) return;
    index = next;
    allSlides.forEach(slide => {
      const current = Number(slide.dataset.index) === next;
      const accessible = current && !slide.hasAttribute('data-clone');
      slide.inert = !accessible;
      slide.tabIndex = accessible ? 0 : -1;
      slide.toggleAttribute('data-current', current);
    });
    tabs.forEach((tab, i) => {
      tab.toggleAttribute('data-current', i === next);
      tab.setAttribute('aria-selected', String(i === next));
      tab.tabIndex = i === next ? 0 : -1;
    });

    progress?.cancel();
    progress = new Animation(new KeyframeEffect(
      tabs[next].querySelector('[data-slot="apple-carousel-tab-progress"]'),
      [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }],
      { duration: DURATION, fill: 'forwards' }
    ), document.timeline);
    progress.onfinish = () => {
      if (isPlaying) scrollToSlide(nearestSlide().nextElementSibling ?? slides[0]);
    };
    syncPlayback();
  }

  function writeScrollLeft(left) {
    viewport.scrollLeft = left;
    writtenScrollLeft = viewport.scrollLeft;
  }

  function isOwnScroll() {
    return scrollAnimation || Math.abs(viewport.scrollLeft - writtenScrollLeft) <= 1;
  }

  function stopScrollAnimation() {
    if (scrollAnimation) cancelAnimationFrame(scrollAnimation.frame);
    scrollAnimation = undefined;
    viewport.removeAttribute('data-animating');
  }

  function wrapFromClone(slide) {
    if (slide.hasAttribute('data-clone')) writeScrollLeft(getSnapLeft(slides[Number(slide.dataset.index)]));
  }

  function scrollToSlide(slide) {
    const velocity = scrollAnimation?.velocity ?? 0;
    if (scrollAnimation) cancelAnimationFrame(scrollAnimation.frame);
    const to = getSnapLeft(slide);
    const offset = viewport.scrollLeft - to;
    selectSlide(Number(slide.dataset.index));

    if (reducedMotion.matches || Math.abs(offset) < 1) {
      stopScrollAnimation();
      writeScrollLeft(to);
      wrapFromClone(slide);
      return;
    }

    const cards = Math.max(Math.abs(offset) / slide.offsetWidth, 1);
    const duration = Math.min(SCROLL_BASE_DURATION + (cards - 1) * SCROLL_EXTRA_CARD_DURATION, SCROLL_MAX_DURATION);
    const frequency = springFrequency(duration);
    const slope = velocity + frequency * offset;
    const start = performance.now();
    scrollAnimation = { velocity, frame: 0 };
    viewport.setAttribute('data-animating', '');

    function tick(now) {
      const t = (now - start) / 1000;
      const decay = Math.exp(-frequency * t);
      const remaining = (offset + slope * t) * decay;
      scrollAnimation.velocity = (slope - frequency * (offset + slope * t)) * decay;
      if (Math.abs(remaining) <= .5 && Math.abs(scrollAnimation.velocity) <= 2) {
        writeScrollLeft(to);
        wrapFromClone(slide);
        stopScrollAnimation();
      } else {
        writeScrollLeft(to + remaining);
        scrollAnimation.frame = requestAnimationFrame(tick);
      }
    }
    scrollAnimation.frame = requestAnimationFrame(tick);
  }

  function pause() {
    playback = 'paused';
    syncPlayback();
  }

  function onInput() {
    stopScrollAnimation();
    writtenScrollLeft = NaN;
    pause();
  }

  function settle() {
    if (isOwnScroll()) return;
    const slide = nearestSlide();
    selectSlide(Number(slide.dataset.index));
    wrapFromClone(slide);
  }

  viewport.addEventListener('scroll', () => {
    if (!scrollFrame) {
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0;
        if (isOwnScroll()) return;
        pause();
        selectSlide(Number(nearestSlide().dataset.index));
      });
    }
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, SETTLE_DELAY);
  }, { passive: true });
  viewport.addEventListener('scrollend', settle);
  viewport.addEventListener('pointerdown', onInput);
  viewport.addEventListener('wheel', event => {
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) onInput();
  }, { passive: true });

  for (const slide of slides) {
    const iframe = slide.querySelector('.starlee-scene');
    if (!iframe) continue;
    function bindPointer(frame) {
      function bind() {
        const doc = frame.contentDocument;
        if (!doc) return;
        doc.addEventListener('pointerdown', onInput);
        for (const child of doc.querySelectorAll('iframe')) bindPointer(child);
      }
      frame.addEventListener('load', bind);
      bind();
    }
    bindPointer(iframe);
  }

  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => scrollToSlide(slides[i]));
    tab.addEventListener('focus', () => {
      if (tab.matches(':focus-visible')) pause();
    });
    tab.addEventListener('keydown', event => {
      let next;
      switch (event.key) {
        case 'ArrowLeft': next = (i - 1 + tabs.length) % tabs.length; break;
        case 'ArrowRight': next = (i + 1) % tabs.length; break;
        case 'Home': next = 0; break;
        case 'End': next = tabs.length - 1; break;
        default: return;
      }
      event.preventDefault();
      scrollToSlide(slides[next]);
      tabs[next].focus();
    });
  });

  playButton.addEventListener('click', () => {
    if (isPlaying) pause();
    else {
      playback = 'playing';
      syncPlayback();
    }
  });

  selectSlide(0);
  writeScrollLeft(getSnapLeft(slides[0]));
  root.querySelector('.apple-carousel-controls').hidden = false;
  new IntersectionObserver(([entry]) => {
    inView = entry.intersectionRatio >= .25;
    syncPlayback();
  }, { threshold: .25 }).observe(viewport);
  let width = viewport.clientWidth;
  new ResizeObserver(() => {
    if (width === viewport.clientWidth) return;
    width = viewport.clientWidth;
    stopScrollAnimation();
    writeScrollLeft(getSnapLeft(slides[index]));
  }).observe(viewport);
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) {
      if (scrollAnimation) scrollToSlide(slides[index]);
      morphIcon(true);
    }
    syncPlayback();
  });
}

document.querySelectorAll('.apple-carousel').forEach(mountCarousel);
