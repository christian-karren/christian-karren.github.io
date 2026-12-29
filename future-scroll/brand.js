const signature = document.querySelector('.brand-signature');
const signatureMotion = matchMedia('(prefers-reduced-motion: reduce)');
const strokes = [...signature.querySelectorAll('path')].map(path => ({ path, length: path.getTotalLength() }));
const length = strokes.reduce((sum, stroke) => sum + stroke.length, 0);
let drawing = [];

function writeSignature() {
  drawing.forEach(animation => animation.cancel());
  drawing = [];
  if (signatureMotion.matches) return;

  let delay = 0;
  drawing = strokes.map(({ path, length: strokeLength }) => {
    const duration = 1950 * strokeLength / length;
    path.style.strokeDasharray = `${strokeLength} ${strokeLength + 4}`;
    const animation = path.animate(
      [{ strokeDashoffset: strokeLength + 2 }, { strokeDashoffset: 0 }],
      { duration, delay, fill: 'both', easing: 'cubic-bezier(.35, 0, .65, 1)' },
    );
    delay += duration;
    return animation;
  });
}

signature.addEventListener('click', writeSignature);
signature.addEventListener('pointerenter', event => {
  if (event.pointerType === 'mouse' && !drawing.some(animation => animation.playState === 'running')) {
    writeSignature();
  }
});
signatureMotion.addEventListener('change', writeSignature);
writeSignature();
