import '../future-scroll/carousel.js?v=4';

const carousel = document.querySelector('#product-carousel');
const desktop = matchMedia('(width > 768px)');

carousel.addEventListener('keydown', event => {
  if (!desktop.matches || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const direction = event.key === 'ArrowLeft' ? 'prev' : event.key === 'ArrowRight' ? 'next' : null;
  if (!direction) return;
  event.preventDefault();
  carousel.querySelector(`[data-slot="apple-carousel-${direction}"]`).click();
});
