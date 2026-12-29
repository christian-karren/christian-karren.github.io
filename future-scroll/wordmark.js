const glyphs = {
  c: [17, '0,16 5,11 17,11 17,17 7,17 6,18 6,32 7,33 17,33 17,39 5,39 0,34'],
  h: [18, '0,4 6,4 6,13 9,11 14,11 18,15 18,39 12,39 12,19 10,17 6,19 6,39 0,39'],
  r: [13, '0,11 6,11 6,14 9,11 13,11 13,17 10,17 6,21 6,39 0,39'],
  i: [6, '0,4 6,4 6,9 0,9', '0,12 6,12 6,39 0,39'],
  s: [17, '0,15 4,11 17,11 17,17 7,17 6,18 6,21 7,22 13,22 17,26 17,35 13,39 0,39 0,33 10,33 11,32 11,29 10,28 4,28 0,24'],
  t: [13, '2,5 8,5 8,11 13,11 13,17 8,17 8,31 10,33 13,33 13,39 7,39 2,34 2,17 0,17 0,11 2,11'],
  a: [18, '1,11 13,11 18,16 18,39 4,39 0,35 0,26 4,22 12,22 12,19 10,17 1,17', '7,28 6,29 6,32 7,33 12,33 12,28'],
  n: [18, '0,11 6,11 6,13 9,11 14,11 18,15 18,39 12,39 12,19 10,17 6,19 6,39 0,39'],
  k: [19, '0,4 6,4 6,22 12,11 19,11 11,24 19,39 12,39 6,27 6,39 0,39'],
  e: [18, '0,16 5,11 13,11 18,16 18,28 6,28 6,31 8,33 17,33 17,39 5,39 0,34', '8,17 6,19 6,22 12,22 12,19 10,17'],
  '.': [6, '0,33 6,33 6,39 0,39'],
  o: [18, '0,16 5,11 13,11 18,16 18,34 13,39 5,39 0,34', '8,17 6,19 6,31 8,33 10,33 12,31 12,19 10,17'],
  m: [26, '0,11 6,11 6,13 9,11 13,11 16,14 20,11 22,11 26,15 26,39 20,39 20,19 18,17 16,19 16,39 10,39 10,19 8,17 6,19 6,39 0,39'],
};

const wordmark = document.querySelector('.spotlight-wordmark');
const svg = wordmark.querySelector('svg');
const face = svg.querySelector('.wordmark-face');
const underside = svg.querySelector('.wordmark-wall-under');
const side = svg.querySelector('.wordmark-wall-side');
const wallEdge = svg.querySelector('.wordmark-wall-edge');
const lights = svg.querySelectorAll('radialGradient');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const hover = matchMedia('(hover: hover)');
const { width, height } = svg.viewBox.baseVal;
const extrusion = [2, 7];
const pressDepth = .5;
const outline = [];
const edges = [];
let left = 4;

for (const letter of 'christiankarren.com') {
  const [advance, ...contours] = glyphs[letter];
  for (const contour of contours) {
    const points = contour.split(' ').map(pair => {
      const [x, y] = pair.split(',').map(Number);
      return [x + left, y];
    });
    outline.push(`M${points.join('L')}Z`);
    const visible = points.map(([x, y], index) => {
      const [nextX, nextY] = points[(index + 1) % points.length];
      return (nextX - x) * extrusion[1] - (nextY - y) * extrusion[0] < 0;
    });
    points.forEach((a, index) => {
      if (!visible[index]) return;
      const next = (index + 1) % points.length;
      const b = points[next];
      const previous = (index + points.length - 1) % points.length;
      edges.push({
        a,
        b,
        groundA: [a[0] + extrusion[0], a[1] + extrusion[1]],
        groundB: [b[0] + extrusion[0], b[1] + extrusion[1]],
        isSide: Math.abs(a[1] - b[1]) > Math.abs(a[0] - b[0]),
        startsWall: !visible[previous],
        endsWall: !visible[next],
      });
    });
  }
  left += advance + 3;
}

face.setAttribute('d', outline.join(''));

function renderDepth(depth) {
  const dx = (extrusion[0] * depth).toFixed(3);
  const dy = (extrusion[1] * depth).toFixed(3);
  const underFaces = [];
  const sideFaces = [];
  const wallLines = [];
  for (const { a, b, groundA, groundB, isSide, startsWall, endsWall } of edges) {
    const topA = [a[0] + Number(dx), a[1] + Number(dy)];
    const topB = [b[0] + Number(dx), b[1] + Number(dy)];
    (isSide ? sideFaces : underFaces).push(`M${topA}L${topB}L${groundB}L${groundA}Z`);
    wallLines.push(`M${startsWall ? `${topA}L` : ''}${groundA}L${groundB}${endsWall ? `L${topB}` : ''}`);
  }
  underside.setAttribute('d', underFaces.join(''));
  side.setAttribute('d', sideFaces.join(''));
  wallEdge.setAttribute('d', wallLines.join(''));
  face.setAttribute('transform', `translate(${dx} ${dy})`);
}

const depth = { value: 0, target: 0, velocity: 0 };
const x = { value: width / 2, target: width / 2, velocity: 0 };
const y = { value: height / 2, target: height / 2, velocity: 0 };
let frame = 0;
let lastFrame = 0;
let visible = false;

function stepSpring(spring, seconds, mass, damping, stiffness) {
  const steps = Math.ceil(seconds * 600);
  const dt = seconds / steps;
  for (let i = 0; i < steps; i++) {
    spring.velocity += (stiffness * (spring.target - spring.value) - damping * spring.velocity) / mass * dt;
    spring.value += spring.velocity * dt;
  }
  if (Math.abs(spring.target - spring.value) > .001 || Math.abs(spring.velocity) > .01) return true;
  spring.value = spring.target;
  spring.velocity = 0;
  return false;
}

function renderLight() {
  for (const light of lights) {
    light.setAttribute('cx', x.value);
    light.setAttribute('cy', y.value);
  }
}

function animate(now) {
  const seconds = lastFrame ? Math.min((now - lastFrame) / 1000, .064) : 1 / 60;
  lastFrame = now;
  const previousDepth = depth.value;
  const previousX = x.value;
  const previousY = y.value;
  const movingDepth = stepSpring(depth, seconds, .5, 18, 200);
  const movingX = stepSpring(x, seconds, .1, 30, 300);
  const movingY = stepSpring(y, seconds, .1, 30, 300);
  if (previousDepth !== depth.value) renderDepth(depth.value);
  if (previousX !== x.value || previousY !== y.value) renderLight();
  if (movingDepth || movingX || movingY) frame = requestAnimationFrame(animate);
  else frame = lastFrame = 0;
}

function queueAnimation() {
  if (!frame) frame = requestAnimationFrame(animate);
}

renderDepth(0);
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
}, { rootMargin: '80px' }).observe(wordmark);

window.addEventListener('pointermove', event => {
  if (reducedMotion.matches || !visible || !hover.matches || event.pointerType !== 'mouse') return;
  x.target = event.clientX / innerWidth * width;
  y.target = event.clientY / innerHeight * height;
  queueAnimation();
});

reducedMotion.addEventListener('change', () => {
  if (!reducedMotion.matches) return;
  cancelAnimationFrame(frame);
  frame = lastFrame = 0;
  x.value = x.target = width / 2;
  y.value = y.target = height / 2;
  depth.value = depth.target;
  x.velocity = y.velocity = depth.velocity = 0;
  renderLight();
  renderDepth(depth.value);
});

const held = new Set();
let releaseTimer;

function showPress() {
  depth.target = held.size > 0 || releaseTimer !== undefined ? pressDepth : 0;
  if (reducedMotion.matches) {
    depth.value = depth.target;
    renderDepth(depth.value);
  } else {
    queueAnimation();
  }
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
  if (held.delete(event.key)) showPress();
});
wordmark.addEventListener('blur', () => {
  held.delete(' ');
  held.delete('Enter');
  showPress();
});
window.addEventListener('blur', () => {
  held.clear();
  showPress();
});
wordmark.addEventListener('click', () => {
  clearTimeout(releaseTimer);
  releaseTimer = setTimeout(() => {
    releaseTimer = undefined;
    showPress();
  }, 150);
  showPress();
});
