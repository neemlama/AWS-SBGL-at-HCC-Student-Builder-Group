// Vite plugin: turns public/events/<folder>/event.json into the Events section, newest first.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join('public', 'events');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const day = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function load() {
  if (!fs.existsSync(ROOT)) return [];
  return fs.readdirSync(ROOT)
    .filter((d) => fs.existsSync(path.join(ROOT, d, 'event.json')))
    .map((folder) => {
      const event = { folder, media: [], topics: [], ...JSON.parse(fs.readFileSync(path.join(ROOT, folder, 'event.json'), 'utf8')) };
      const missing = event.media.filter((m) => !m.alt).map((m) => m.file);
      if (missing.length) console.warn(`events/${folder}: no description (alt) for ${missing.join(', ')}`);
      return event;
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

const url = (e, file) => `./events/${e.folder}/${file}`;
const count = (n, word) => (n ? [`${n} ${word}${n > 1 ? 's' : ''}`] : []);

function details(e) {
  return `<div class="copy">
          <h3 class="event-title">${esc(e.title)}</h3>
          <p>${esc(e.summary)}</p>
          <dl class="facts">
            <div><dt>Date</dt><dd><time datetime="${esc(e.date)}">${day(e.date)}</time></dd></div>
            <div><dt>Place</dt><dd>${esc(e.place)}</dd></div>
            ${e.topics.length ? `<div><dt>Topics</dt><dd>${e.topics.map(esc).join(', ')}</dd></div>` : ''}
          </dl>
        </div>`;
}

function folder(e) {
  const videos = e.media.filter((m) => m.poster).length;
  const label = [...count(e.media.length - videos, 'photo'), ...count(videos, 'video')].join(', ');
  const peek = e.media.slice(0, 3).map((m) => `<img src="${url(e, m.poster ?? m.file)}" width="${m.width}" height="${m.height}" alt="" decoding="async">`).join('');
  return `<button class="folder" type="button" data-album="album-${e.folder}" aria-haspopup="dialog">
          <span class="folder-back"></span><span class="folder-peek">${peek}</span>
          <span class="folder-front"><b>Open the folder</b><span>${label}</span></span>
        </button>`;
}

function grid(e) {
  // Split into rows of about equal width, near 2.6 times their height, so photos keep their own shape.
  const total = e.media.reduce((t, m) => t + m.width / m.height, 0);
  const target = total / Math.max(1, Math.round(total / 2.6));
  const rows = [[]];
  let sum = 0;
  e.media.forEach((m, i) => {
    const r = m.width / m.height;
    if (sum && sum + r / 2 > target * rows.length) rows.push([]);
    rows.at(-1).push({ ...m, i });
    sum += r;
  });
  return rows.map((row) => {
    const total = row.reduce((t, m) => t + m.width / m.height, 0);
    return `<div class="shots"${total < 1.8 ? ` style="max-width:${Math.round((total / 2.4) * 100)}%"` : ''}>${row.map((m) => {
      const r = m.width / m.height;
      return `<button type="button" class="shot${r > 1 ? ' wide' : ''}${m.poster ? ' is-video' : ''}" style="--r:${r.toFixed(4)}" data-item="${m.i}" data-src="${url(e, m.file)}"><img src="${url(e, m.poster ?? m.file)}" width="${m.width}" height="${m.height}" alt="${esc(m.alt)}" loading="lazy" decoding="async"></button>`;
    }).join('')}</div>`;
  }).join('');
}

function album(e) {
  return `<dialog class="album" id="album-${e.folder}" data-ground="navy" aria-label="${esc(e.title)}: photos and videos">
        <div class="album-bar"><p><b>${esc(e.title)}</b> <span class="album-count" aria-live="polite"></span></p><button type="button" class="album-back">Close</button></div>
        <div class="album-grid">${grid(e)}</div>
        <div class="album-view" hidden>
          <div class="slides" tabindex="0" aria-label="Full-size photos and videos"></div>
          <button type="button" class="step prev" aria-label="Previous">&larr;</button><button type="button" class="step next" aria-label="Next">&rarr;</button>
        </div>
      </dialog>`;
}

const MEETUP = 'https://www.meetup.com/aws-sbg-at-hetauda-city-college/';

// The place for what comes next: announced events (no media yet), or an empty folder.
function slot(e) {
  const text = e
    ? `<h3>${esc(e.title)}</h3><p><time datetime="${esc(e.date)}">${day(e.date)}</time>, ${esc(e.place)}</p>`
    : '<h3>Next event</h3><p>The date and topic go up on Meetup first.</p>';
  return `<div class="slot"><div class="slot-front">${text}<a href="${esc(e?.link ?? MEETUP)}" target="_blank" rel="noopener">${e ? 'Save a seat on Meetup' : 'Follow on Meetup'}</a></div></div>`;
}

function list(events) {
  const past = events.filter((e) => e.media.length);
  const next = events.filter((e) => !e.media.length).reverse();
  const slots = `<div class="slots">${next.length ? next.map(slot).join('') : slot()}</div>`;
  if (!past.length) return `<article class="event">${slots}</article>`;
  return past.map((e, i) => `<article class="event${i ? '' : ' latest'}">
        ${details(e)}
        ${folder(e)}
        ${i ? '' : slots}
      </article>
      ${album(e)}`).join('\n      ');
}

export default function events() {
  return {
    name: 'events',
    configureServer(server) {
      server.watcher.on('all', (_, file) => file.includes(`${path.sep}events${path.sep}`) && server.ws.send({ type: 'full-reload' }));
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        return html.replace('<!-- event-list -->', () => list(load()));
      },
    },
  };
}
