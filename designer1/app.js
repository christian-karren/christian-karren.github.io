const writingSources = {
  article: '/article.html',
  deck: '/assets/TechHistory.pdf',
  poster: '/assets/factgrid-poster.png',
};

document.querySelectorAll('#writing [data-viewer-type]').forEach(row => {
  row.dataset.src = writingSources[row.dataset.viewerType];
});

const gallery = document.querySelector('.product-gallery');
const tabs = Array.from(gallery.querySelectorAll('[role="tab"]'));
const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));
const desktop = matchMedia('(min-width: 769px)');
let selected = 0;

function showProduct(index) {
  selected = index;
  tabs.forEach((tab, i) => {
    const current = i === selected;
    tab.setAttribute('aria-selected', current);
    tab.tabIndex = current ? 0 : -1;
    panels[i].toggleAttribute('data-current', current);
    panels[i].inert = desktop.matches && !current;
    if (desktop.matches) {
      panels[i].setAttribute('role', 'tabpanel');
      panels[i].tabIndex = 0;
    } else {
      panels[i].setAttribute('role', 'group');
      panels[i].removeAttribute('tabindex');
    }
  });
}

tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => showProduct(i));
  tab.addEventListener('keydown', event => {
    let next;
    switch (event.key) {
      case 'ArrowLeft': next = (i + tabs.length - 1) % tabs.length; break;
      case 'ArrowRight': next = (i + 1) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    showProduct(next);
    tabs[next].focus();
  });
});

desktop.addEventListener('change', () => showProduct(selected));
showProduct(selected);
gallery.setAttribute('data-enhanced', '');

const sectionLinks = Array.from(document.querySelectorAll('.section-nav a'));
const sections = sectionLinks.map(link => document.getElementById(link.hash.slice(1)));
let sectionObserver;
let writingObserver;

function observeSections() {
  sectionObserver?.disconnect();
  writingObserver?.disconnect();
  const readingLine = Math.min(120, Math.round(innerHeight * .25));
  const writing = sections.at(-1);
  function updateSection() {
    const writingInView = scrollY > 0 && writing.getBoundingClientRect().bottom <= innerHeight;
    const atReadingLine = sections.findLast(section => section.getBoundingClientRect().top <= readingLine);
    const active = writingInView ? writing : atReadingLine ?? sections[0];
    sectionLinks.forEach((link, index) => {
      if (sections[index] === active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }

  sectionObserver = new IntersectionObserver(updateSection, {
    rootMargin: `-${readingLine}px 0px -${innerHeight - readingLine - 1}px`,
  });
  sections.forEach(section => sectionObserver.observe(section));
  writingObserver = new IntersectionObserver(updateSection, { threshold: 1 });
  writingObserver.observe(writing);
  updateSection();
}

observeSections();
window.addEventListener('resize', observeSections);
