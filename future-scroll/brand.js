const signature = document.querySelector('.brand-signature');
const signatureMotion = matchMedia('(prefers-reduced-motion: reduce)');
const strokes = [...signature.querySelectorAll('path')].map(path => ({ path, length: path.getTotalLength() }));
const length = strokes.reduce((sum, stroke) => sum + stroke.length, 0);
const strokeBeat = 45;
const minimumStrokeDuration = 65;
const proportionalDuration = 2100 - strokeBeat * (strokes.length - 1) - minimumStrokeDuration * strokes.length;
let drawing = [];

function writeSignature() {
  drawing.forEach(animation => animation.cancel());
  drawing = [];
  if (signatureMotion.matches) return;

  let delay = 0;
  drawing = strokes.map(({ path, length: strokeLength }) => {
    const duration = minimumStrokeDuration + proportionalDuration * strokeLength / length;
    path.style.strokeDasharray = `${strokeLength} ${strokeLength + 4}`;
    const animation = path.animate(
      [{ strokeDashoffset: strokeLength + 2 }, { strokeDashoffset: 0 }],
      { duration, delay, fill: 'both', easing: 'cubic-bezier(.35, 0, .65, 1)' },
    );
    delay += duration + strokeBeat;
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
