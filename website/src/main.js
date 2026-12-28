import './style.css';

let scene;

// Core team and sessions: picking an entry rebuilds the 3D model beside it.
for (const picker of document.querySelectorAll('[data-picker]')) {
  const show = (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn.getAttribute('aria-pressed') === 'true') return;
    for (const b of picker.children) b.setAttribute('aria-pressed', String(b === btn));
    scene?.show(picker.closest('section'), btn.dataset.show, btn.dataset.tint);
  };
  picker.addEventListener('click', show);
  if (picker.dataset.picker === 'hover') picker.addEventListener('pointerover', (e) => e.pointerType === 'mouse' && show(e));
}

// Event folders. The browser history holds what is open, so Back on a phone goes one step back:
// null = page, { album } = grid, { album, item } = one photo or video at full size.
history.replaceState(null, '');
let openAlbum = null;

const itemsOf = (album) => [...album.querySelectorAll('[data-item]')];
const slidesOf = (album) => album.querySelector('.slides');
const currentSlide = (album) => Math.round(slidesOf(album).scrollLeft / slidesOf(album).clientWidth);

function updateCount(album) {
  const n = itemsOf(album).length, viewing = !album.querySelector('.album-view').hidden;
  const at = viewing ? currentSlide(album) : 0;
  album.querySelector('.album-count').textContent = viewing ? `${at + 1} of ${n}` : `${n} items`;
  album.querySelector('.prev').disabled = at === 0;
  album.querySelector('.next').disabled = at === n - 1;
  [...slidesOf(album).children].forEach((s, i) => { if (i !== at) s.querySelector('video')?.pause(); });
}

function render(state) {
  const album = state?.album ? document.getElementById(state.album) : null;
  if (openAlbum && openAlbum !== album) {
    const closing = openAlbum;
    openAlbum = null;
    closing.querySelectorAll('video').forEach((v) => v.pause());
    closing.close();
  }
  if (!album) return;
  if (!album.open) album.showModal();
  openAlbum = album;
  const viewing = state.item !== undefined, was = currentSlide(album);
  const slides = slidesOf(album);
  if (viewing && !slides.children.length) {
    for (const item of itemsOf(album)) {
      const slide = Object.assign(document.createElement('div'), { className: 'slide' });
      const thumb = item.querySelector('img');
      const media = item.classList.contains('is-video')
        ? Object.assign(document.createElement('video'), { controls: true, playsInline: true, preload: 'none', poster: thumb.src, src: item.dataset.src })
        : Object.assign(new Image(), { loading: 'lazy', src: item.dataset.src, alt: thumb.alt });
      if (media.tagName === 'VIDEO') media.setAttribute('aria-label', thumb.alt);
      slide.append(media);
      slides.append(slide);
    }
    slides.addEventListener('scroll', () => updateCount(album), { passive: true });
  }
  album.querySelector('.album-grid').hidden = viewing;
  album.querySelector('.album-view').hidden = !viewing;
  album.querySelector('.album-back').textContent = viewing ? 'Back to folder' : 'Close';
  if (viewing) {
    slides.scrollTo({ left: state.item * slides.clientWidth, behavior: 'instant' });
    slides.focus({ preventScroll: true });
    slides.children[state.item].querySelector('video')?.play().catch(() => {});
  } else {
    slides.querySelectorAll('video').forEach((v) => v.pause());
    if (slides.children.length) itemsOf(album)[was]?.focus();
  }
  updateCount(album);
}

const go = (state) => { history.pushState(state, ''); render(state); };
const step = (album, by) => slidesOf(album).scrollBy({ left: by * slidesOf(album).clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
addEventListener('popstate', () => render(history.state));
addEventListener('resize', () => openAlbum && updateCount(openAlbum));

for (const folder of document.querySelectorAll('.folder')) folder.addEventListener('click', () => go({ album: folder.dataset.album }));
for (const album of document.querySelectorAll('.album')) {
  album.addEventListener('click', (e) => {
    const item = e.target.closest('[data-item]');
    if (item) go({ album: album.id, item: Number(item.dataset.item) });
    else if (e.target.closest('.album-back')) history.back();
    else if (e.target.closest('.prev')) step(album, -1);
    else if (e.target.closest('.next')) step(album, 1);
  });
  album.addEventListener('keydown', (e) => {
    if (album.querySelector('.album-view').hidden || e.target.tagName === 'VIDEO') return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); step(album, e.key === 'ArrowLeft' ? -1 : 1); }
  });
  album.addEventListener('cancel', (e) => { e.preventDefault(); history.back(); });
  // Some browsers close the dialog on a second Escape regardless; bring the history in line.
  album.addEventListener('close', () => { if (openAlbum === album) { openAlbum = null; history.go(history.state?.item === undefined ? -1 : -2); } });
}

// The page works without the 3D scene, so it loads separately and may fail quietly.
import('./scene.js')
  .then(({ createScene }) => { scene = createScene(document.getElementById('scene')); })
  .catch((err) => { document.documentElement.classList.remove('gl'); console.warn('3D scene is off:', err.message); });
