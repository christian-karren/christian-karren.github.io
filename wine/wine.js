const wines = [
  {
    name: 'Terra de Promissio',
    tribute: [
      'Land of Promise is a story of an immigrant family pursuing the American dream with hard work and sacrifices made along the way. Our ultimate goal is to create a wine, which expresses the unique terroir of our vineyard, Terra de Promissio, the commitment and passion of three generations who farm it, and the promise of this land.',
    ],
    description: 'This wine is a blend of our signature clones 115 and 777, which have rich history of producing award-winning wines. Handpicked in the middle of harvesting season, grapes were de-stemmed and cold soaked at low temperatures for 4 days to delay the fermentation and to extract color and flavor from grape skins. After the primary fermentation, the wine was inoculated with French yeast and went though the malolactic fermentation in the barrel, aging for 18 months. A dark ruby colored wine with flavors of tart cherry, blackberry, and subtle hint of Earl Grey tea; it is a highly appealing Pinot Noir.',
    clones: '115 and 777',
    alcohol: '14.2%',
  },
  {
    name: 'Deo Favente',
    tribute: [
      'Translated from Latin, Deo Favente means “With God’s Favor” and was originally proposed by the Founding Fathers of our great country for the Seal of the United States of America.',
      'This wine from our vineyard, Terra de Promissio, is our tribute to the Almighty God, His guidance and providence, which our family witnessed on our journey to the Land of Promise.',
    ],
    description: 'There was a minimal involvement in the winemaking process of this blend. Hand-picked in the beginning of harvesting season, the de-stemmed fruit fermented on its natural yeast, present in our vineyard. Aged for 11 months in French barrels, the wine was bottled unfiltered to preserve flavors of wild strawberry, blood orange and rhubarb. Light and similar to high-end Burgundy in style, this blend is complex and spiritual.',
    clones: '777',
    alcohol: '13.2%',
  },
  {
    name: 'E Pluribus Unum',
    tribute: [
      'A tribute to all American immigrants, past and present, this wine captures the distinct expression of each Pinot Noir clone, grown at our vineyard, Terra de Promissio, and its unique contribution to the complexity and diversity of the final blend.',
      'When we reach deep into our national heritage, When we remember sacrifices and wisdom of past generations, When we believe in America - united, strong, compassionate, The whole becomes bigger than the sum of its parts:',
      'OUT OF MANY, ONE',
    ],
    description: 'This wine contains all clones grown at Terra de Promissio vineyard, handpicked in the beginning of harvesting season. It was created to celebrate and compliment flavors of any ethnic food it is served with, from Indian and Thai to Mexican and Italian. This blend has beautiful aromas of cassis and lavender, building slowly on the palate in delicate layers of complexity. The lengthy finish is defined in black cherry and Middle Eastern pomegranate, with hint of white pepper and black tea.',
    clones: '777, 115, 943, 90 and Calera',
    alcohol: '13.6%',
  },
  {
    name: 'Patriae Fidelitas',
    tribute: [
      'Translated from Latin, Patriae Fidelitas means “Loyalty to Country”. This bold, intense wine from Terra de Promissio vineyard is a tribute to the many sacrifices and achievements of the brave men and women, who have defended and preserved peace and freedom of our great Nation.',
      'With a spirit of pride and gratitude, we honor and salute the United States Armed Forces for their loyal and valiant service. May God bless you!',
    ],
    description: 'Handpicked at the end of harvesting season, de-stemmed grapes fermented in the barrels to achieve a rounder mouth feel to the final wine. This richly textured Pinot Noir is fruit-forward, intense and complex. On the palate, it is fulsome and velvety, coating the mid-palate with flavors of ripe strawberry, clove, and a touch of tobacco on the lengthy finish. This is a big, yet balanced, Pinot Noir of supreme expressiveness and wholesomeness.',
    clones: '97 and 943',
    alcohol: '14.8%',
  },
  {
    name: 'Lux Libertas',
    tribute: [
      'Translated as Light of Liberty, Lux Libertas is a tribute to the Great State of Texas. Our ancestors came to Texas as part of Stephen F. Austins original colony. For the next 8 generations, we welcomed immigrants from all over the world into our family and we are proud to call Texas our home.',
      'With this wine, we celebrate the Light of Liberty that Texas is to our country and to the world.',
    ],
    description: 'This Texas Hill Country white blend—67% Roussanne, 21% Muscat Canelli, and 10% Orange Muscat—offers a beautifully layered tasting experience that’s both aromatic and texturally rich. On the nose, it bursts with notes of white peach, honeysuckle, orange blossom, and a touch of jasmine, while hints of chamomile and beeswax from the Roussanne add depth. The palate opens with a slightly off-dry entry, featuring flavors of candied orange peel, ripe apricot, and tangerine, followed by a creamy mid-palate of pear, melon, and subtle almond. Roussanne contributes a rounded, waxy mouthfeel and a hint of spice, balanced by the bright citrus acidity and floral lift from the Muscats. The finish is medium-long, lingering with nectarine, honey, and a whisper of herbal minerality—a reflection of its Hill Country roots.',
    blend: '67% Roussanne, 21% Muscat Canelli, and 10% Orange Muscat',
    alcohol: '13.8%',
  },
];

const track = document.querySelector('.scene-track');
const scene = track.querySelector('.scene');
const intro = scene.querySelector('.wine-intro');
const backdrops = [...scene.querySelectorAll('.backdrop')];
const cue = scene.querySelector('.scene-cue');
const details = scene.querySelector('.wine-details');
const detailsTrigger = details.querySelector('.notes-button');
const name = details.querySelector('.wine-name');
const purchaseNote = details.querySelector('.purchase-note');
const index = scene.querySelector('.wine-index');
const indexButtons = [...index.querySelectorAll('button')];
const motion = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 620px)');
const drawer = document.querySelector('.notes-drawer');
const drawerNote = drawer.querySelector('.purchase-note');
let activeStage = -1;
let frame = 0;

function showStage(stage) {
  if (stage === activeStage) return;
  activeStage = stage;
  const wine = wines[stage - 1];
  intro.classList.toggle('is-inactive', Boolean(wine));
  intro.inert = Boolean(wine);
  cue.hidden = Boolean(wine);
  details.hidden = !wine;
  name.textContent = wine?.name ?? '';
  purchaseNote.textContent = '';
  backdrops.forEach((backdrop, i) => backdrop.classList.toggle('is-active', i === stage));
  indexButtons.forEach((button, i) => {
    if (i + 1 === stage) button.setAttribute('aria-current', 'true');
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
  showStage(Math.min(wines.length, Math.floor(progress * backdrops.length)));
}

function requestStageSync() {
  if (!frame && motion.matches) frame = requestAnimationFrame(syncStage);
}

function goToStage(stage) {
  if (motion.matches) {
    const trackTop = window.scrollY + track.getBoundingClientRect().top;
    const segment = stage ? (stage + .5) / backdrops.length : 0;
    window.scrollTo(0, trackTop + scrollRange() * segment);
  }
  showStage(stage);
}

function syncMotion() {
  track.classList.toggle('is-scroll-driven', motion.matches);
  if (motion.matches) requestStageSync();
}

scene.querySelector('.masthead a').addEventListener('click', (event) => {
  event.preventDefault();
  goToStage(0);
});
indexButtons.forEach((button, i) => button.addEventListener('click', (event) => {
  goToStage(i + 1);
  if (event.detail === 0) detailsTrigger.focus({ preventScroll: true });
}));
window.addEventListener('scroll', requestStageSync, { passive: true });
window.addEventListener('resize', requestStageSync);
motion.addEventListener('change', syncMotion);

detailsTrigger.addEventListener('click', () => {
  const wine = wines[activeStage - 1];
  if (!wine) return;
  drawer.querySelector('#notes-title').textContent = wine.name;
  drawer.querySelector('.tribute-copy').replaceChildren(...wine.tribute.map((text) => {
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    return paragraph;
  }));
  drawer.querySelector('.description-copy').textContent = wine.description;
  drawer.querySelector('.composition-label').textContent = wine.clones ? 'Clones' : 'Composition';
  drawer.querySelector('.composition-value').textContent = wine.clones ?? wine.blend;
  drawer.querySelector('.alcohol-value').textContent = wine.alcohol;
  drawerNote.textContent = '';
  drawer.showModal();
  drawer.scrollTop = 0;
});
drawer.addEventListener('click', (event) => {
  if (event.target === drawer) drawer.close();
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
index.hidden = false;
syncMotion();
