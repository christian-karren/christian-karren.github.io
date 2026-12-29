const wordmark = document.querySelector('.spotlight-wordmark');
const spotlight = wordmark.querySelector('#wordmark-spotlight');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let x = 210;
let y = 32;
let targetX = x;
let targetY = y;
let frame = 0;
let lastFrame = 0;
let visible = false;
let releaseTimer;
const held = new Set();

new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
}, { rootMargin: '80px' }).observe(wordmark);

function moveSpotlight(now) {
  const progress = 1 - Math.exp(-(lastFrame ? now - lastFrame : 16) / 80);
  x += (targetX - x) * progress;
  y += (targetY - y) * progress;
  spotlight.setAttribute('cx', x);
  spotlight.setAttribute('cy', y);
  lastFrame = now;

  if (Math.hypot(targetX - x, targetY - y) > .2) {
    frame = requestAnimationFrame(moveSpotlight);
  } else {
    frame = lastFrame = 0;
  }
}

window.addEventListener('pointermove', event => {
  if (reducedMotion.matches || !visible || event.pointerType !== 'mouse') return;
  targetX = event.clientX / innerWidth * 420;
  targetY = event.clientY / innerHeight * 64;
  if (!frame) frame = requestAnimationFrame(moveSpotlight);
});

reducedMotion.addEventListener('change', () => {
  if (!reducedMotion.matches) return;
  cancelAnimationFrame(frame);
  frame = lastFrame = 0;
  spotlight.setAttribute('cx', x = 210);
  spotlight.setAttribute('cy', y = 32);
});

function showPress() {
  wordmark.classList.toggle('is-pressed', held.size > 0 || releaseTimer !== undefined);
}

wordmark.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  held.add(event.pointerId);
  showPress();
});
function releasePointer(event) {
  if (held.delete(event.pointerId)) showPress();
}
wordmark.addEventListener('pointerleave', releasePointer);
wordmark.addEventListener('lostpointercapture', releasePointer);
window.addEventListener('pointerup', releasePointer);
window.addEventListener('pointercancel', releasePointer);

wordmark.addEventListener('keydown', event => {
  if (event.key !== ' ' && event.key !== 'Enter') return;
  held.add(event.key);
  showPress();
});
wordmark.addEventListener('keyup', event => {
  held.delete(event.key);
  showPress();
});
wordmark.addEventListener('blur', () => {
  held.clear();
  showPress();
});
wordmark.addEventListener('click', () => {
  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => {
    releaseTimer = undefined;
    showPress();
  }, 125);
  showPress();
});
