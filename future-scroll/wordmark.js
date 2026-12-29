const glyphs = {
  c: [19, '0,15 4,11 19,11 19,15.5 6,15.5 4.5,17 4.5,32 6,33.5 19,33.5 19,38 4,38 0,34'],
  h: [19, '0,4 4.5,4 4.5,13 7.5,11 15,11 19,15 19,38 14.5,38 14.5,17.5 12.5,15.5 7.5,15.5 4.5,17.5 4.5,38 0,38'],
  r: [14, '0,11 4.5,11 4.5,14 8.5,11 14,11 14,15.5 10,15.5 4.5,20 4.5,38 0,38'],
  i: [6, '0,4 4.5,4 4.5,8 0,8', '0,14 4.5,14 4.5,38 0,38'],
  s: [18, '0,15 4,11 18,11 18,15.5 6,15.5 4.5,17 4.5,20 6,21.5 14,21.5 18,25.5 18,34 14,38 0,38 0,33.5 12,33.5 13.5,32 13.5,27.5 12,26 4,26 0,22'],
  t: [15, '2.5,5 7,5 7,11 15,11 15,15.5 7,15.5 7,31.5 9,33.5 15,33.5 15,38 7,38 2.5,33.5 2.5,15.5 0,15.5 0,11 2.5,11'],
  a: [20, '1,11 16,11 20,15 20,38 4,38 0,34 0,25 4,21 15.5,21 15.5,17 14,15.5 1,15.5', '6,25.5 4.5,27 4.5,32 6,33.5 15.5,33.5 15.5,25.5'],
  n: [19, '0,11 4.5,11 4.5,13 7.5,11 15,11 19,15 19,38 14.5,38 14.5,17.5 12.5,15.5 7.5,15.5 4.5,17.5 4.5,38 0,38'],
  k: [20, '0,4 4.5,4 4.5,22 14,11 20,11 9,23.5 20,38 14.5,38 6,27 4.5,29 4.5,38 0,38'],
  e: [20, '0,14 4,10 16,10 20,14 20,27 4.5,27 4.5,32 6,33.5 19,33.5 19,38 4,38 0,34', '6,14.5 4.5,16 4.5,22.5 15.5,22.5 15.5,16 14,14.5'],
  '.': [5, '0,33 5,33 5,38 0,38'],
  o: [20, '0,15 4,11 16,11 20,15 20,34 16,38 4,38 0,34', '6,15.5 4.5,17 4.5,32 6,33.5 14,33.5 15.5,32 15.5,17 14,15.5'],
  m: [29, '0,11 4.5,11 4.5,13 7.5,11 12,11 14.5,13.5 18,11 25,11 29,15 29,38 24.5,38 24.5,17 23,15.5 19,15.5 16.5,17.5 16.5,38 12,38 12,17 10.5,15.5 7.5,15.5 4.5,17.5 4.5,38 0,38'],
};

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const hover = matchMedia('(hover: hover)');
const hostname = 'christiankarren.com';
const extrusion = [1.6, 4.8];
const pressDepth = .5;
const subtract = ([ax, ay], [bx, by]) => [ax - bx, ay - by];
const cross = ([ax, ay], [bx, by]) => ax * by - ay * bx;
const ringEdges = ring => ring.map((a, i) => [a, ring[(i + 1) % ring.length]]);
const format = point => point.map(value => Math.round(value * 1000) / 1000).join(',');
const closedPath = ring => `M${ring.map(format).join('L')}Z`;
let left = 4;

function shift([x, y], depth) {
  return [x + extrusion[0] * depth, y + extrusion[1] * depth];
}

const letters = Array.from(hostname, letter => {
  const [advance, ...paths] = glyphs[letter];
  const contours = paths.map(path => path.split(' ').map(pair => {
    const [x, y] = pair.split(',').map(Number);
    return [x + left, y];
  }));
  left += advance + 6;
  const wallEdges = [];
  for (const contour of contours) {
    const edges = ringEdges(contour);
    const exposed = edges.map(([a, b]) => cross(subtract(b, a), extrusion) < 0);
    edges.forEach(([a, b], i) => {
      if (!exposed[i]) return;
      wallEdges.push({
        a, b,
        groundA: shift(a, 1),
        groundB: shift(b, 1),
        start: !exposed[(i + edges.length - 1) % edges.length],
        end: !exposed[(i + 1) % edges.length],
      });
    });
  }
  return { contours, wallEdges };
});

function contains(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[j];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

// Intersections split a projected edge wherever it can pass behind another face.
function silhouette(segments, top, sides) {
  const boundary = [...top, ...sides].flatMap(ringEdges);
  const covered = (x, y) => top.reduce((inside, ring) => inside !== contains(ring, x, y), false) ||
    sides.some(ring => contains(ring, x, y));
  let path = '';
  for (const [a, b] of segments) {
    const ray = subtract(b, a);
    const [dx, dy] = ray;
    const length = Math.hypot(dx, dy);
    const cuts = [0, 1];
    for (const [c, d] of boundary) {
      const edge = subtract(d, c);
      const offset = subtract(c, a);
      const denominator = cross(ray, edge);
      if (Math.abs(denominator) < 1e-8) {
        if (Math.abs(cross(ray, offset)) < 1e-8) {
          for (const point of [c, d]) {
            const [px, py] = subtract(point, a);
            const t = (dx * px + dy * py) / (length * length);
            if (t > 0 && t < 1) cuts.push(t);
          }
        }
      } else {
        const t = cross(offset, edge) / denominator;
        const u = cross(offset, ray) / denominator;
        if (t > 0 && t < 1 && u >= 0 && u <= 1) cuts.push(t);
      }
    }
    cuts.sort((m, n) => m - n);
    const at = t => [a[0] + dx * t, a[1] + dy * t];
    const ox = -dy / length * .001;
    const oy = dx / length * .001;
    let start = null;
    for (let i = 1; i < cuts.length; i++) {
      const from = cuts[i - 1];
      const to = cuts[i];
      if (to - from < 1e-8) continue;
      const [x, y] = at((from + to) / 2);
      if (covered(x + ox, y + oy) !== covered(x - ox, y - oy)) {
        start ??= from;
      } else if (start !== null) {
        path += `M${format(at(start))}L${format(at(from))}`;
        start = null;
      }
    }
    if (start !== null) path += `M${format(at(start))}L${format(b)}`;
  }
  return path;
}

function renderPrisms(depth, face, walls, wallEdge) {
  const tops = [];
  const wallsByLetter = [];
  const outlines = [];
  for (const { contours, wallEdges } of letters) {
    const top = contours.map(ring => ring.map(point => shift(point, depth)));
    const sides = [];
    const segments = [];
    for (const { a, b, groundA, groundB, start, end } of wallEdges) {
      const topA = shift(a, depth);
      const topB = shift(b, depth);
      sides.push([topA, topB, groundB, groundA]);
      segments.push([groundA, groundB]);
      if (start) segments.push([topA, groundA]);
      if (end) segments.push([topB, groundB]);
    }
    tops.push(top.map(closedPath).join(''));
    wallsByLetter.push(sides.map(closedPath).join(''));
    outlines.push(silhouette(segments, top, sides));
  }
  face.setAttribute('d', tops.join(''));
  walls.setAttribute('d', wallsByLetter.join(''));
  wallEdge.setAttribute('d', outlines.join(''));
}

function svgElement(tag, attributes) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

function createPrismRenderer(svg, id, hatched) {
  if (hatched) {
    const hatch = document.querySelector('#wordmark-hatch-template').content.querySelector('pattern').cloneNode(true);
    hatch.id = `${id}-hatch`;
    svg.querySelector('defs').append(hatch);
  }
  const walls = svgElement('path', { class: 'wordmark-walls', fill: '#fff' });
  const wallEdge = svgElement('path', { class: 'wordmark-wall-edge wordmark-edge' });
  const face = svgElement('path', {
    class: 'wordmark-face wordmark-edge', fill: hatched ? `url(#${id}-hatch)` : '#111', 'fill-rule': 'evenodd',
  });
  svg.append(walls, wallEdge, face);
  return depth => renderPrisms(depth, face, walls, wallEdge);
}

function createTypeRenderer(svg, id) {
  const { width, height } = svg.viewBox.baseVal;
  const defs = svg.querySelector('defs');
  const shape = svgElement('g', { id: `${id}-type` });
  const text = svgElement('text', {});
  text.textContent = hostname;
  shape.append(text);

  const volume = svgElement('g', { id: `${id}-volume` });
  // Fill the projected volume continuously; only its outer silhouette gets an outline.
  const slices = Array.from({ length: 17 }, () => svgElement('use', { href: `#${shape.id}` }));
  volume.append(...slices);
  const mask = svgElement('mask', {
    id: `${id}-outline`, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width, height,
  });
  mask.append(svgElement('use', {
    href: `#${volume.id}`, fill: '#fff', stroke: '#fff', 'stroke-width': 1.9, 'stroke-linejoin': 'round',
  }));
  defs.append(volume, mask);
  const edge = svgElement('rect', {
    class: 'wordmark-wall-edge wordmark-type-edge', width, height, mask: `url(#${mask.id})`,
  });
  const walls = svgElement('use', { class: 'wordmark-walls', href: `#${volume.id}`, fill: '#fff' });
  const face = svgElement('g', { class: 'wordmark-face', fill: '#111' });
  face.append(shape);
  svg.append(edge, walls, face);

  function fitText() {
    shape.removeAttribute('transform');
    const { x, y, width: textWidth, height: textHeight } = text.getBBox();
    if (!textWidth || !textHeight) return;
    const scale = Math.min((width - 10) / textWidth, (height - 14) / textHeight);
    shape.setAttribute('transform', `translate(${4 - x * scale} ${(height - extrusion[1] - textHeight * scale) / 2 - y * scale}) scale(${scale})`);
  }
  requestAnimationFrame(() => {
    fitText();
    const { fontWeight, fontSize, fontFamily } = getComputedStyle(text);
    document.fonts.load(`${fontWeight} ${fontSize} ${fontFamily}`, hostname).then(fitText, fitText);
  });

  return depth => {
    const translate = position => `translate(${format(shift([0, 0], position))})`;
    face.setAttribute('transform', translate(depth));
    slices.forEach((slice, index) => slice.setAttribute('transform', translate(depth + (1 - depth) * index / (slices.length - 1))));
  };
}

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

function bindWordmark(wordmark, svg, light, renderDepth) {
  const { width, height } = svg.viewBox.baseVal;
  const depth = { value: 0, target: 0, velocity: 0 };
  const x = { value: width / 2, target: width / 2, velocity: 0 };
  const y = { value: height / 2, target: height / 2, velocity: 0 };
  let frame = 0;
  let lastFrame = 0;
  let visible = false;
  let pointer = null;
  let pulseStart;

  function renderLight() {
    light.setAttribute('cx', x.value.toFixed(2));
    light.setAttribute('cy', y.value.toFixed(2));
  }

  function setPulse(now) {
    pulseStart ??= now;
    const cycle = (now - pulseStart) / 3100;
    const sweep = 1 - Math.abs(cycle % 2 - 1);
    const intensity = ((1 - Math.cos(cycle * 2 * Math.PI)) / 2) ** .65;
    const neutral = Math.round(202 - 178 * intensity);
    light.style.setProperty('--wordmark-spot', `rgb(${neutral} ${neutral} ${neutral + 4})`);
    x.target = pointer?.x ?? width * (.16 + .68 * sweep);
    y.target = pointer?.y ?? height / 2;
  }

  function animate(now) {
    const seconds = lastFrame ? Math.min((now - lastFrame) / 1000, .064) : 1 / 60;
    lastFrame = now;
    const previousDepth = depth.value;
    const movingDepth = stepSpring(depth, seconds, .5, 18, 200);
    if (previousDepth.toFixed(3) !== depth.value.toFixed(3)) renderDepth(Math.round(depth.value * 1000) / 1000);
    if (visible && !reducedMotion.matches) {
      setPulse(now);
      stepSpring(x, seconds, .1, 30, 300);
      stepSpring(y, seconds, .1, 30, 300);
      renderLight();
    }
    if (movingDepth || (visible && !reducedMotion.matches)) frame = requestAnimationFrame(animate);
    else frame = lastFrame = 0;
  }

  function queueAnimation() {
    if (!frame) frame = requestAnimationFrame(animate);
  }

  renderDepth(0);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !reducedMotion.matches) queueAnimation();
  }, { rootMargin: '80px' }).observe(wordmark);

  wordmark.addEventListener('pointermove', event => {
    if (reducedMotion.matches || !hover.matches || event.pointerType !== 'mouse') return;
    const bounds = svg.getBoundingClientRect();
    pointer = {
      x: Math.max(0, Math.min(width, (event.clientX - bounds.left) / bounds.width * width)),
      y: Math.max(0, Math.min(height, (event.clientY - bounds.top) / bounds.height * height)),
    };
  });
  wordmark.addEventListener('pointerleave', () => { pointer = null; });

  reducedMotion.addEventListener('change', () => {
    if (!reducedMotion.matches) {
      pulseStart = undefined;
      if (visible) queueAnimation();
      return;
    }
    cancelAnimationFrame(frame);
    frame = lastFrame = 0;
    pointer = null;
    light.style.removeProperty('--wordmark-spot');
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
}

const template = document.querySelector('#wordmark-template');
document.querySelectorAll('.spotlight-wordmark').forEach((wordmark, index) => {
  const svg = template.content.querySelector('svg').cloneNode(true);
  const id = `wordmark-${index}`;
  const light = svg.querySelector('radialGradient');
  light.id = `${id}-light`;
  svg.style.setProperty('--wordmark-light', `url(#${light.id})`);
  wordmark.append(svg);
  const renderDepth = wordmark.dataset.font
    ? createTypeRenderer(svg, id)
    : createPrismRenderer(svg, id, wordmark.dataset.variant === 'hatched');
  bindWordmark(wordmark, svg, light, renderDepth);
});
