const wines = [
  {
    name: 'Terra de Promissio',
    tribute: [
      'Land of Promise is a story of an immigrant family pursuing the American dream with hard work and sacrifices made along the way. Our ultimate goal is to create a wine, which expresses the unique terroir of our vineyard, Terra de Promissio, the commitment and passion of three generations who farm it, and the promise of this land.',
    ],
    description: 'This wine is a blend of our signature clones 115 and 777, which have rich history of producing award-winning wines. Handpicked in the middle of harvesting season, grapes were de-stemmed and cold soaked at low temperatures for 4 days to delay the fermentation and to extract color and flavor from grape skins. After the primary fermentation, the wine was inoculated with French yeast and went though the malolactic fermentation in the barrel, aging for 18 months. A dark ruby colored wine with flavors of tart cherry, blackberry, and subtle hint of Earl Grey tea; it is a highly appealing Pinot Noir.',
  },
  {
    name: 'Deo Favente',
    tribute: [
      'Translated from Latin, Deo Favente means “With God’s Favor” and was originally proposed by the Founding Fathers of our great country for the Seal of the United States of America.',
      'This wine from our vineyard, Terra de Promissio, is our tribute to the Almighty God, His guidance and providence, which our family witnessed on our journey to the Land of Promise.',
    ],
    description: 'There was a minimal involvement in the winemaking process of this blend. Hand-picked in the beginning of harvesting season, the de-stemmed fruit fermented on its natural yeast, present in our vineyard. Aged for 11 months in French barrels, the wine was bottled unfiltered to preserve flavors of wild strawberry, blood orange and rhubarb. Light and similar to high-end Burgundy in style, this blend is complex and spiritual.',
  },
  {
    name: 'E Pluribus Unum',
    tribute: [
      'A tribute to all American immigrants, past and present, this wine captures the distinct expression of each Pinot Noir clone, grown at our vineyard, Terra de Promissio, and its unique contribution to the complexity and diversity of the final blend.',
      'When we reach deep into our national heritage, When we remember sacrifices and wisdom of past generations, When we believe in America - united, strong, compassionate, The whole becomes bigger than the sum of its parts:',
      'OUT OF MANY, ONE',
    ],
    description: 'This wine contains all clones grown at Terra de Promissio vineyard, handpicked in the beginning of harvesting season. It was created to celebrate and compliment flavors of any ethnic food it is served with, from Indian and Thai to Mexican and Italian. This blend has beautiful aromas of cassis and lavender, building slowly on the palate in delicate layers of complexity. The lengthy finish is defined in black cherry and Middle Eastern pomegranate, with hint of white pepper and black tea.',
  },
  {
    name: 'Patriae Fidelitas',
    tribute: [
      'Translated from Latin, Patriae Fidelitas means “Loyalty to Country”. This bold, intense wine from Terra de Promissio vineyard is a tribute to the many sacrifices and achievements of the brave men and women, who have defended and preserved peace and freedom of our great Nation.',
      'With a spirit of pride and gratitude, we honor and salute the United States Armed Forces for their loyal and valiant service. May God bless you!',
    ],
    description: 'Handpicked at the end of harvesting season, de-stemmed grapes fermented in the barrels to achieve a rounder mouth feel to the final wine. This richly textured Pinot Noir is fruit-forward, intense and complex. On the palate, it is fulsome and velvety, coating the mid-palate with flavors of ripe strawberry, clove, and a touch of tobacco on the lengthy finish. This is a big, yet balanced, Pinot Noir of supreme expressiveness and wholesomeness.',
  },
  {
    name: 'Lux Libertas',
    tribute: [
      'Translated as Light of Liberty, Lux Libertas is a tribute to the Great State of Texas. Our ancestors came to Texas as part of Stephen F. Austins original colony. For the next 8 generations, we welcomed immigrants from all over the world into our family and we are proud to call Texas our home.',
      'With this wine, we celebrate the Light of Liberty that Texas is to our country and to the world.',
    ],
    description: 'This Texas Hill Country white blend—67% Roussanne, 21% Muscat Canelli, and 10% Orange Muscat—offers a beautifully layered tasting experience that’s both aromatic and texturally rich. On the nose, it bursts with notes of white peach, honeysuckle, orange blossom, and a touch of jasmine, while hints of chamomile and beeswax from the Roussanne add depth. The palate opens with a slightly off-dry entry, featuring flavors of candied orange peel, ripe apricot, and tangerine, followed by a creamy mid-palate of pear, melon, and subtle almond. Roussanne contributes a rounded, waxy mouthfeel and a hint of spice, balanced by the bright citrus acidity and floral lift from the Muscats. The finish is medium-long, lingering with nectarine, honey, and a whisper of herbal minerality—a reflection of its Hill Country roots.',
  },
];

const track = document.querySelector('.scene-track');
const scene = track.querySelector('.scene');
const backdrops = [...scene.querySelectorAll('.backdrop')];
const details = scene.querySelector('.wine-details');
const detailsTrigger = details.querySelector('.notes-button');
const name = details.querySelector('.wine-name');
const purchaseNote = details.querySelector('.purchase-note');
const index = scene.querySelector('.wine-index');
const indexButtons = [...index.querySelectorAll('button')];
const motion = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 620px)');
const drawer = document.querySelector('#wine-notes');
const drawerNote = drawer.querySelector('.purchase-note');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let activeStage = -1;
let frame = 0;

function showStage(stage) {
  if (stage === activeStage) return;
  activeStage = stage;
  name.textContent = wines[stage].name;
  purchaseNote.textContent = '';
  backdrops.forEach((backdrop, i) => backdrop.classList.toggle('is-active', i === stage));
  indexButtons.forEach((button, i) => {
    if (i === stage) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
}

function scrollRange() {
  return track.offsetHeight - scene.offsetHeight;
}

function syncStage() {
  frame = 0;
  if (!motion.matches) return;
  const range = scrollRange();
  const offset = -track.getBoundingClientRect().top;
  const progress = range > 0 ? Math.max(0, offset / range) : 0;
  showStage(Math.min(wines.length - 1, Math.floor(progress * wines.length)));
}

function requestStageSync() {
  if (!frame && motion.matches) frame = requestAnimationFrame(syncStage);
}

function goToStage(stage) {
  if (motion.matches) {
    const trackTop = window.scrollY + track.getBoundingClientRect().top;
    const segment = (stage + .5) / wines.length;
    window.scrollTo(0, trackTop + scrollRange() * segment);
  }
  showStage(stage);
}

function syncMotion() {
  track.classList.toggle('is-scroll-driven', motion.matches);
  if (motion.matches) requestStageSync();
}

indexButtons.forEach((button, i) => button.addEventListener('click', (event) => {
  goToStage(i);
  if (event.detail === 0) detailsTrigger.focus({ preventScroll: true });
}));
window.addEventListener('scroll', requestStageSync, { passive: true });
window.addEventListener('resize', requestStageSync);
motion.addEventListener('change', syncMotion);

detailsTrigger.addEventListener('click', () => {
  const wine = wines[activeStage];
  if (!wine) return;
  drawer.querySelector('#notes-title').textContent = wine.name;
  drawer.querySelector('.tribute-copy').replaceChildren(...wine.tribute.map((text) => {
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    return paragraph;
  }));
  drawer.querySelector('.description-copy').textContent = wine.description;
  drawerNote.textContent = '';
  drawer.showModal();
  drawer.scrollTop = 0;
});

function showBuyMessage(note) {
  note.textContent = 'Online ordering coming soon.';
}

details.querySelector('.buy-button').addEventListener('click', () => showBuyMessage(purchaseNote));
drawer.querySelector('.buy-button').addEventListener('click', () => showBuyMessage(drawerNote));

const reserve = document.querySelector('.reserve-button');
reserve.addEventListener('click', () => {
  document.querySelector('.reserve-note').textContent =
    'Private reservations opening soon — call (830) 800-4888 or email hello@landofpromisewine.com.';
});
reserve.hidden = false;

const mailingForm = document.querySelector('.mailing-form');
mailingForm.addEventListener('submit', (event) => {
  event.preventDefault();
  document.querySelector('.mailing-note').textContent = 'Mailing list signup coming soon.';
});
mailingForm.hidden = false;

showStage(0);
details.querySelector('.wine-actions').hidden = false;
index.hidden = false;
syncMotion();

const storyLink = document.querySelector('.story-link');
const storyDrawer = document.querySelector('#story-notes');
storyLink.setAttribute('aria-haspopup', 'dialog');
storyLink.addEventListener('click', (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  storyDrawer.showModal();
  storyDrawer.scrollTop = 0;
});
[storyDrawer, drawer].forEach((panel) => panel.addEventListener('click', (event) => {
  if (event.target === panel) panel.close();
}));

document.querySelector('.explore-link').addEventListener('click', (event) => {
  if (reducedMotion.matches || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (location.hash !== '#wines') history.pushState(null, '', '#wines');
  track.focus({ preventScroll: true });
  track.scrollIntoView({ behavior: 'smooth' });
});

function initPostcards() {
  const gallery = document.querySelector('.postcards');
  const cards = [...gallery.querySelectorAll('.postcard')];
  const controls = gallery.querySelector('.postcard-controls');
  const count = gallery.querySelector('.postcard-count');
  const play = gallery.querySelector('.postcard-play');
  const announcement = gallery.querySelector('.postcard-announcement');
  const format = (number) => String(number).padStart(2, '0');
  let current = 0;
  let paused = false;
  let hovered = false;
  let focused = false;
  let ready = false;
  let timer;

  function advance(step, announce = false) {
    cards[current].classList.remove('is-active');
    cards[current].setAttribute('aria-hidden', 'true');
    current = (current + step + cards.length) % cards.length;
    cards[current].classList.add('is-active');
    cards[current].removeAttribute('aria-hidden');
    count.textContent = `${format(current + 1)} / ${format(cards.length)}`;
    if (announce) announcement.textContent = `Photograph ${current + 1} of ${cards.length}: ${cards[current].querySelector('img').alt}`;
  }

  function schedule() {
    clearTimeout(timer);
    if (!ready || paused || reducedMotion.matches || hovered || focused) return;
    timer = setTimeout(() => {
      advance(1);
      schedule();
    }, 5000);
  }

  function syncPlayback() {
    play.hidden = reducedMotion.matches;
    play.textContent = paused ? 'Play' : 'Pause';
    schedule();
  }

  gallery.querySelector('.postcard-prev').addEventListener('click', () => advance(-1, true));
  gallery.querySelector('.postcard-next').addEventListener('click', () => advance(1, true));
  play.addEventListener('click', () => {
    paused = !paused;
    if (!paused) {
      hovered = false;
      focused = false;
    }
    syncPlayback();
  });
  gallery.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'mouse') return;
    hovered = true;
    schedule();
  });
  gallery.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'mouse') return;
    hovered = false;
    schedule();
  });
  gallery.addEventListener('focusin', () => {
    focused = true;
    schedule();
  });
  gallery.addEventListener('focusout', (event) => {
    if (gallery.contains(event.relatedTarget)) return;
    focused = false;
    schedule();
  });
  reducedMotion.addEventListener('change', syncPlayback);
  controls.hidden = false;
  syncPlayback();

  const curtain = document.querySelector('.curtain');
  Promise.allSettled(curtain.getAnimations().map((animation) => animation.finished)).then(() => {
    ready = true;
    schedule();
  });
}

initPostcards();
