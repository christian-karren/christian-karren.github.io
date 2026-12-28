const track = document.querySelector('.takeovers');
const night = track.querySelector('.night');
const dawn = track.querySelector('.dawn');
const header = document.querySelector('.site-header');
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
let frame = 0;
let height;
let inset;

function ease(value) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function paint() {
  frame = 0;
  const entry = 1 - ease((night.getBoundingClientRect().top / height - .04) / .61);
  const reveal = 1 - dawn.getBoundingClientRect().top / height;
  const crossing = ease(reveal / .88);
  const edgeGlow = Math.sin(Math.PI * crossing);
  night.style.setProperty('--edge', `${inset * (1 - entry)}px`);
  night.style.setProperty('--radius', `${16 * (1 - entry)}px`);
  night.style.setProperty('--drift', `${-height * crossing * .037}px`);
  night.style.setProperty('--zoom', 1 + crossing * .085);
  night.style.setProperty('--light', Math.sqrt(crossing) * .96);
  dawn.style.setProperty('--feather', `${edgeGlow * Math.min(105, height * .12)}px`);
  dawn.style.setProperty('--haze', edgeGlow * .64);
}

function queuePaint() {
  if (motion.matches && !frame) frame = requestAnimationFrame(paint);
}

function measure() {
  track.style.setProperty('--full-width', `${document.documentElement.clientWidth}px`);
  height = night.offsetHeight;
  inset = header.getBoundingClientRect().left;
  queuePaint();
}

function syncMotion() {
  track.classList.toggle('has-takeovers', motion.matches);
  measure();
}

addEventListener('scroll', queuePaint, { passive: true });
addEventListener('resize', measure);
new ResizeObserver(measure).observe(night);
motion.addEventListener('change', syncMotion);
syncMotion();
