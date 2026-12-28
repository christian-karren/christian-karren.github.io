const iframe = document.querySelector('.starlee-live');
const variants = document.querySelector('#sky-variants');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const mounted = new WeakSet();

const palettes = ['#d1e5ff', '#a6cfff', '#fff2d5', '#f2f7ff'];
const showers = {
  twinkle: { periods: [3.4, 3.9, 3.5], duration: .92, length: .17, count: 1 },
  shower: { periods: [1.7, 1.9, 1.8], duration: 1.32, length: .27, count: 2 },
};
const clusters = {
  wide: [[[5, 26], [14, 20], [21, 12], [29, 15]], [[32, 8], [39, 13], [46, 10], [54, 15]]],
  tall: [[[7, 24], [15, 16], [24, 8], [40, 5]], [[48, 11], [63, 15], [77, 10], [92, 19]]],
};

function enhance() {
  const doc = iframe.contentDocument;
  const scene = doc?.querySelector('main');
  if (!scene || mounted.has(scene)) return;

  const canvas = doc.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  mounted.add(scene);

  const stylesheet = doc.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('starlee-sky.css?v=1', location.href);
  doc.head.append(stylesheet);
  const halo = doc.createElement('span');
  halo.className = 'moon-halo';
  const buttons = doc.importNode(variants.content.firstElementChild, true);
  canvas.className = 'sky-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  scene.querySelector('.moon').before(canvas, halo);
  scene.append(buttons);
  scene.classList.add('preview-stars');

  let width, height, stars, chains;
  let mode = 'twinkle';
  let visible = false;
  let frame = 0;
  let start = null;

  function refresh() {
    width = scene.clientWidth;
    height = scene.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const wide = width / height > 1.3;
    chains = wide ? clusters.wide : clusters.tall;
    let seed = 7141;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const point = (x, y, radius) => ({
      x: x * width / 100, y: y * height / 100, radius,
      color: palettes[Math.floor(random() * palettes.length)],
      pace: .65 + random() * 2.3, phase: random() * Math.PI * 2,
      strength: .38 + random() * .48,
    });

    stars = chains.flatMap(chain => chain.map(([x, y], index) => point(x, y, 1.15 + (index % 3) * .32)));
    for (let i = 0; i < (wide ? 116 : 79); i++) {
      const x = 2 + random() * (wide ? 60 : 96);
      const y = 3 + random() * (wide ? 59 : 40);
      if (wide ? (y > 70 - x * .99 || (x > 12 && x < 48 && y > 28)) : (x > 18 && x < 83 && y > 23)) continue;
      const size = random();
      stars.push(point(x, y, size > .89 ? 1.48 + random() * .44 : .46 + size * .75));
    }
    draw(0, true);
  }

  function pointOnMeteor(index, t, dramatic) {
    const reverse = index % 3 === 2;
    const fromX = reverse ? .06 + (index % 4) * .03 : .62 + (index % 4) * .075;
    const y = .026 + (index % 3) * .041;
    const reach = Math.min(width * (dramatic ? .52 : .38), height * .66);
    return [width * fromX + (reverse ? 1 : -1) * reach * t, height * y + reach * (.28 * t + (dramatic ? .16 : .045) * t * t)];
  }

  function meteor(index, progress, settings, strength) {
    if (progress < 0 || progress > 1) return;
    const dramatic = mode === 'shower';
    const [x, y] = pointOnMeteor(index, progress, dramatic);
    const [tx, ty] = pointOnMeteor(index, Math.max(-.08, progress - settings.length), dramatic);
    const alpha = Math.sin(progress * Math.PI) ** .52 * strength;
    const gradient = ctx.createLinearGradient(tx, ty, x, y);
    gradient.addColorStop(0, '#abd4ff00');
    gradient.addColorStop(.55, '#abd4ff58');
    gradient.addColorStop(1, '#f0f8ff');
    ctx.globalAlpha = alpha;
    ctx.lineWidth = dramatic ? 1.9 : 1.3;
    ctx.strokeStyle = gradient;
    ctx.shadowBlur = dramatic ? 13 : 9;
    ctx.shadowColor = '#b4dcff';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo((x + tx) / 2, (y + ty) / 2 - (dramatic ? 3 : 1), x, y);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(x, y, dramatic ? 1.9 : 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  function draw(time, still) {
    if (!stars) return;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    if (mode === 'constellation') {
      ctx.translate(Math.sin(time * .17) * 10, Math.sin(time * .12) * 5);
      ctx.globalAlpha = .23 + Math.sin(time * .9) * .1;
      ctx.strokeStyle = '#a9d3ff';
      ctx.lineWidth = 1;
      for (const chain of chains) {
        ctx.beginPath();
        chain.forEach(([x, y], i) => ctx[i === 0 ? 'moveTo' : 'lineTo'](x * width / 100, y * height / 100));
        ctx.stroke();
      }
    }
    for (const star of stars) {
      const bright = star.radius > 1.45;
      const pulse = still ? .55 : (1 + Math.sin(time * star.pace * (mode === 'shower' ? 1.65 : 1) + star.phase)) / 2;
      ctx.globalAlpha = Math.min(1, star.strength * (.42 + pulse * .83) + (mode === 'constellation' ? .2 : 0));
      ctx.fillStyle = star.color;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.radius * (.77 + pulse * .25), 0, Math.PI * 2);
      ctx.fill();
      if (bright && pulse > .57 && mode !== 'constellation') {
        const reach = 3 + pulse * 3;
        ctx.globalAlpha *= .6;
        ctx.beginPath();
        ctx.moveTo(star.x - reach, star.y);
        ctx.quadraticCurveTo(star.x, star.y - 1, star.x, star.y - reach);
        ctx.quadraticCurveTo(star.x + 1, star.y, star.x + reach, star.y);
        ctx.quadraticCurveTo(star.x, star.y + 1, star.x, star.y + reach);
        ctx.quadraticCurveTo(star.x - 1, star.y, star.x - reach, star.y);
        ctx.fill();
      }
    }
    ctx.restore();
    const settings = showers[mode];
    if (!still && settings) {
      let index = 0;
      let age = time - (mode === 'shower' ? .42 : 1.2);
      while (age > settings.periods[index % settings.periods.length]) {
        age -= settings.periods[index % settings.periods.length];
        index++;
      }
      for (let i = 0; i < settings.count; i++) {
        if (i === 0 || index % 2 === 1) meteor(index + i, (age - i * .32) / settings.duration, settings, i ? .64 : 1);
      }
      ctx.globalAlpha = 1;
    }
  }

  function render(now) {
    frame = 0;
    if (!visible || doc.hidden || reducedMotion.matches) return;
    start ??= now;
    draw((now - start) / 1000, false);
    frame = requestAnimationFrame(render);
  }

  function sync() {
    cancelAnimationFrame(frame);
    frame = 0;
    start = null;
    const animated = visible && !doc.hidden && !reducedMotion.matches;
    scene.toggleAttribute('data-sky-visible', animated);
    if (animated) frame = requestAnimationFrame(render);
    else draw(0, true);
  }

  buttons.addEventListener('click', event => {
    const selected = event.target.closest('button[data-sky]');
    if (!selected || selected.dataset.sky === mode) return;
    mode = selected.dataset.sky;
    for (const button of buttons.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button === selected));
    sync();
  });

  new ResizeObserver(refresh).observe(scene);
  new IntersectionObserver(([entry]) => {
    const next = entry.intersectionRatio >= .55;
    if (next !== visible) {
      visible = next;
      sync();
    }
  }, { threshold: .55 }).observe(iframe);
  doc.addEventListener('visibilitychange', sync);
  reducedMotion.addEventListener('change', sync);
  refresh();
}

iframe.addEventListener('load', enhance);
enhance();
