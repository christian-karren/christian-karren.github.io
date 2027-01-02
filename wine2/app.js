const motion = matchMedia('(prefers-reduced-motion: reduce)');
const showcase = document.querySelector('.showcase');
const scene = showcase.querySelector('.scene');
const canvasWrap = scene.querySelector('.wine-canvas-wrap');
const loader = scene.querySelector('.wine-loader');
const notes = Array.from(scene.querySelectorAll('.tasting-notes li'));
const links = Array.from(document.querySelectorAll('.section-nav a'));
const sections = links.map(link => document.getElementById(link.hash.slice(1)));

const clamp = n => Math.min(1, Math.max(0, n));
const ease = n => n * n * (3 - 2 * n);
let frame;
let lastTime;
let yaw = 0;
let pitch = -6;
let activeSection = 0;
let activeNote = 0;
let bottle;
let inspection = 0;
let initialized = false;

function draw(now) {
  frame = undefined;
  const readingLine = Math.min(120, window.innerHeight * .25);
  const atEnd = window.scrollY > 0 &&
    window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  const nextSection = atEnd ? sections.length - 1 : Math.max(0,
    sections.findLastIndex(section => section.getBoundingClientRect().top <= readingLine));
  if (nextSection !== activeSection) {
    links[activeSection].removeAttribute('aria-current');
    links[nextSection].setAttribute('aria-current', 'location');
    activeSection = nextSection;
  }

  const fromTop = parseFloat(getComputedStyle(scene).top) || 0;
  const bounds = showcase.getBoundingClientRect();
  const travel = Math.max(1, bounds.height - scene.offsetHeight);
  const progress = motion.matches ? 0 : clamp((fromTop - bounds.top) / travel);
  let nextYaw;
  let nextPitch = -6;
  if (progress < .43) {
    nextYaw = 240 * progress / .43;
  } else if (progress < .57) {
    const approach = ease((progress - .43) / .14);
    nextYaw = 240 + 26 * approach;
    nextPitch -= 70 * approach;
  } else if (progress < .81) {
    nextYaw = 266 + 29 * ease((progress - .57) / .24);
    nextPitch = -76;
  } else {
    const upright = ease((progress - .81) / .19);
    nextYaw = 295 + 65 * upright;
    nextPitch = -76 + 70 * upright;
  }

  const nextNote = Math.min(2, Math.floor(3 * progress / .43));
  if (activeNote !== nextNote) {
    notes[activeNote].classList.remove('is-current');
    notes[nextNote].classList.add('is-current');
    activeNote = nextNote;
  }

  if (!bottle) return;
  const moving = Math.abs(nextYaw - yaw) > .1 || Math.abs(nextPitch - pitch) > .1;
  if (initialized && yaw === nextYaw && pitch === nextPitch) return;
  const blend = motion.matches || !moving ? 1 : 1 - Math.exp(-Math.min(now - (lastTime ?? now - 16), 100) / 72);
  yaw = blend === 1 ? nextYaw : yaw + (nextYaw - yaw) * blend;
  pitch = blend === 1 ? nextPitch : pitch + (nextPitch - pitch) * blend;
  const nextInspection = ease(clamp((-pitch - 28) / 48));
  if (inspection !== nextInspection) {
    canvasWrap.style.setProperty('--inspection', nextInspection);
    inspection = nextInspection;
  }
  bottle.setAngle(yaw, true, pitch);
  initialized = true;
  lastTime = moving ? now : undefined;
  if (moving && !motion.matches) schedule();
}

function schedule() {
  frame ??= requestAnimationFrame(draw);
}

window.addEventListener('scroll', schedule, { passive: true });
window.addEventListener('resize', schedule);
window.addEventListener('pageshow', schedule);
motion.addEventListener('change', schedule);
schedule();

const stageObserver = new MutationObserver(() => {
  bottle = window.__wineBottle;
  if (bottle || canvasWrap.classList.contains('is-unavailable')) {
    stageObserver.disconnect();
    schedule();
  }
});
stageObserver.observe(canvasWrap, { childList: true, attributes: true, attributeFilter: ['class'] });
loader.hidden = false;

import('../future-scroll/wine-bottle.js?v=14').catch(() => {
  stageObserver.disconnect();
  loader.className = 'wine-error';
  loader.textContent = 'Unable to load the 3D bottle preview right now.';
});
