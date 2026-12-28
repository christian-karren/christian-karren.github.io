const stages = [...document.querySelectorAll('.stage')];
const leadScreen = stages[0].querySelector('.sticky-screen');
const sheet = document.querySelector('.sheet');
const night = document.querySelector('.night');
const dawn = document.querySelector('.dawn');
const motion = matchMedia('(min-width: 1000px) and (prefers-reduced-motion: no-preference)');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
const frames = new Map();
let pendingFrame = 0;
let wheelTarget = null;
let wheelTime = 0;
let lastScroll = scrollY;
let viewportHeight = 1;
let maxScroll = 0;

const clamp = (value, max = 1) => Math.max(0, Math.min(value, max));

function queuePaint() {
  if (motion.matches && !pendingFrame) pendingFrame = requestAnimationFrame(paint);
}

function paint(now) {
  pendingFrame = 0;
  if (!motion.matches) return;

  if (wheelTarget !== null) {
    const current = scrollY;
    const distance = wheelTarget - current;
    const elapsed = wheelTime ? now - wheelTime : 1000 / 60;
    wheelTime = now;
    if (Math.abs(distance) < 5) {
      window.scrollTo(0, wheelTarget);
      wheelTarget = null;
    } else {
      window.scrollTo(0, current + distance * (1 - .9 ** (elapsed * .06)));
      queuePaint();
    }
    lastScroll = scrollY;
  }

  const progress = stages.map((stage, index) => {
    const next = stages[index + 1] || sheet;
    return clamp(1 - next.getBoundingClientRect().top / viewportHeight);
  });

  stages.forEach((stage, index) => {
    const value = progress[index];
    stage.style.setProperty('--progress', value);
    const copy = frames.get(stage);
    if (copy) copy.style.scale = 1 - .2 * value;
  });

  const crossing = progress[1];
  dawn.style.setProperty('--art-scale', .9 + .1 * clamp(crossing / .85));
  dawn.style.setProperty('--glow', Math.sin(Math.PI * crossing) ** 1.4 * .75);
}

function onScroll() {
  if (wheelTarget !== null && scrollY !== lastScroll) wheelTarget = null;
  queuePaint();
}

function onWheel(event) {
  if (!motion.matches || !finePointer.matches || !event.cancelable || event.defaultPrevented ||
      event.ctrlKey || event.shiftKey || event.altKey || event.metaKey ||
      Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;

  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewportHeight : 1;
  const target = clamp((wheelTarget ?? scrollY) + event.deltaY * unit, maxScroll);
  if (target === scrollY && wheelTarget === null) return;

  event.preventDefault();
  if (wheelTarget === null) wheelTime = 0;
  wheelTarget = target;
  queuePaint();
}

function measure() {
  viewportHeight = night.querySelector('.sticky-screen').offsetHeight || 1;
  leadScreen.style.setProperty('--lead-height', `${leadScreen.offsetHeight}px`);
  maxScroll = document.documentElement.scrollHeight - document.documentElement.clientHeight;
  if (wheelTarget !== null) wheelTarget = clamp(wheelTarget, maxScroll);
  queuePaint();
}

function bindFrame(iframe, stage, copySelector) {
  function bind() {
    const doc = iframe.contentDocument;
    if (!doc) return;
    doc.addEventListener('wheel', onWheel, { passive: false });
    if (stage) {
      const copy = doc.querySelector(copySelector);
      if (copy) frames.set(stage, copy);
    }
    queuePaint();
  }
  iframe.addEventListener('load', bind);
  bind();
}

function syncMotion() {
  document.documentElement.classList.toggle('has-takeovers', motion.matches);
  if (!motion.matches) {
    wheelTarget = null;
    for (const copy of frames.values()) copy.style.removeProperty('scale');
  }
  measure();
}

bindFrame(night.querySelector('iframe'), night, '.intro');
bindFrame(dawn.querySelector('iframe'), dawn, '.copy');
bindFrame(document.querySelector('.event iframe'));
window.addEventListener('wheel', onWheel, { passive: false });
window.addEventListener('scroll', onScroll, { passive: true });
window.addEventListener('resize', measure);
motion.addEventListener('change', syncMotion);
const resize = new ResizeObserver(measure);
resize.observe(document.body);
resize.observe(leadScreen);

const entrance = new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) return;
  sheet.classList.add('is-entering');
  entrance.disconnect();
}, { threshold: .35 });
entrance.observe(sheet);
syncMotion();
