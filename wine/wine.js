const track = document.querySelector('.scene-track');
const wheel = track.querySelector('.wheel');
const notes = [...wheel.querySelectorAll('.wheel-note')];
const steps = [...track.querySelectorAll('.tasting-step')];
const motion = window.matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 531px)');
const buyButton = document.querySelector('.buy-button');
const purchaseNote = document.querySelector('.purchase-note');

buyButton.hidden = false;
buyButton.addEventListener('click', () => {
  purchaseNote.textContent = 'This preview does not accept orders.';
});

let progress = 0;
let active = 0;
let frame = 0;
let previousTime = 0;
let previousAngle;
let scrollRange = 0;

function showProgress(value) {
  wheel.style.setProperty('--turn', `${16 * value}deg`);
  const index = Math.min(steps.length - 1, Math.floor(value * steps.length));
  if (index !== active) {
    notes[active].classList.remove('is-active');
    steps[active].classList.remove('is-active');
    notes[index].classList.add('is-active');
    steps[index].classList.add('is-active');
    active = index;
  }

  const bottle = window.__wineBottle;
  const angle = value * 360;
  if (bottle && angle !== previousAngle) {
    bottle.setAngle(angle);
    previousAngle = angle;
  }
}

function render(time) {
  frame = 0;
  const target = scrollRange > 0 ? Math.max(0, Math.min(1, window.scrollY / scrollRange)) : 0;
  const elapsed = previousTime ? Math.min(50, time - previousTime) : 16;
  progress += (target - progress) * (1 - Math.exp(-elapsed / 75));
  if (Math.abs(target - progress) < .0005) progress = target;
  showProgress(progress);
  previousTime = time;
  if (progress !== target) requestFrame();
}

function requestFrame() {
  if (!frame) frame = requestAnimationFrame(render);
}

function resizeScene() {
  if (!motion.matches) return;
  scrollRange = track.offsetHeight - track.firstElementChild.offsetHeight;
  requestFrame();
}

function syncMotion() {
  track.classList.toggle('is-scroll-driven', motion.matches);
  cancelAnimationFrame(frame);
  frame = 0;
  previousTime = 0;
  if (motion.matches) {
    resizeScene();
  } else {
    progress = 0;
    showProgress(0);
  }
}

window.addEventListener('scroll', () => {
  if (motion.matches) requestFrame();
}, { passive: true });
window.addEventListener('resize', resizeScene);
motion.addEventListener('change', syncMotion);

const canvasWrap = track.querySelector('.wine-canvas-wrap');
const bottleObserver = new MutationObserver(() => {
  if (!window.__wineBottle && !canvasWrap.classList.contains('is-unavailable')) return;
  showProgress(progress);
  bottleObserver.disconnect();
});
bottleObserver.observe(canvasWrap, { childList: true, attributes: true, attributeFilter: ['class'] });
syncMotion();
