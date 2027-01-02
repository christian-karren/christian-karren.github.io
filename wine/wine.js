const track = document.querySelector('.scene-track');
const scene = track.querySelector('.scene');
const notes = [...track.querySelectorAll('.tasting-notes li')];
const stage = track.querySelector('.wine-stage');
const canvasWrap = stage.querySelector('.wine-canvas-wrap');
const motion = window.matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 620px)');
const buyButton = document.querySelector('.buy-button');
const purchaseNote = document.querySelector('.purchase-note');

buyButton.hidden = false;
buyButton.addEventListener('click', () => {
  purchaseNote.textContent = 'Online ordering coming soon.';
});

const tastingStart = .22;
const bottomStart = .66;
const bottomHold = .84;
const bottomYaw = 300;
const bottomPitch = -76;

let activeNote = 0;
let phase = 'hero';
let progress = 0;
let frame = 0;
let previousTime = 0;
let previousYaw = Infinity;
let previousPitch = Infinity;
let scrollRange = 0;

const clamp = (value) => Math.max(0, Math.min(1, value));
const ease = (value) => value * value * (3 - 2 * value);

function showProgress(value) {
  const nextPhase = value < tastingStart ? 'hero' : value < bottomStart ? 'tasting' : 'bottom';
  if (nextPhase !== phase) {
    phase = nextPhase;
    track.dataset.phase = phase;
  }

  const spin = clamp((value - tastingStart) / (bottomStart - tastingStart));
  const index = Math.min(notes.length - 1, Math.floor(spin * notes.length));
  if (index !== activeNote) {
    notes[activeNote].classList.remove('is-active');
    notes[index].classList.add('is-active');
    activeNote = index;
  }

  const tilt = ease(clamp((value - bottomStart) / (bottomHold - bottomStart)));
  const yaw = 360 * ease(spin) + (bottomYaw - 360) * tilt;
  const pitch = -6 + (bottomPitch + 6) * tilt;
  const bottle = window.__wineBottle;
  if (bottle?.isLoaded() &&
      (Math.abs(yaw - previousYaw) > .05 || Math.abs(pitch - previousPitch) > .05)) {
    bottle.setAngle(yaw, true, pitch);
    if (pitch !== previousPitch) stage.style.setProperty('--inspection', tilt);
    previousYaw = yaw;
    previousPitch = pitch;
  }
}

function render(time) {
  frame = 0;
  const target = scrollRange > 0 ? clamp(window.scrollY / scrollRange) : 0;
  const elapsed = previousTime ? Math.min(120, time - previousTime) : 16;
  progress += (target - progress) * (1 - Math.exp(-elapsed / 75));
  if (Math.abs(target - progress) < .0005) progress = target;
  showProgress(progress);
  if (progress !== target) {
    previousTime = time;
    requestFrame();
  } else {
    previousTime = 0;
  }
}

function requestFrame() {
  if (!frame) frame = requestAnimationFrame(render);
}

function resizeScene() {
  if (!motion.matches || canvasWrap.classList.contains('is-unavailable')) return;
  scrollRange = track.offsetHeight - scene.offsetHeight;
  requestFrame();
}

function syncMotion() {
  const enabled = motion.matches && !canvasWrap.classList.contains('is-unavailable');
  track.classList.toggle('is-scroll-driven', enabled);
  cancelAnimationFrame(frame);
  frame = 0;
  previousTime = 0;
  if (enabled) {
    resizeScene();
  } else {
    progress = 0;
    showProgress(0);
  }
}

window.addEventListener('scroll', () => {
  if (track.classList.contains('is-scroll-driven')) requestFrame();
}, { passive: true });
window.addEventListener('resize', resizeScene);
motion.addEventListener('change', syncMotion);

const bottleObserver = new MutationObserver(() => {
  if (window.__wineBottle?.isLoaded()) {
    showProgress(progress);
  } else if (canvasWrap.classList.contains('is-unavailable')) {
    syncMotion();
  } else {
    return;
  }
  bottleObserver.disconnect();
});
bottleObserver.observe(canvasWrap, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class'] });
track.dataset.phase = phase;
syncMotion();
