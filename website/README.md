# AWS Student Builder Group at Hetauda City College: website

Static site: Vite and Three.js, no backend.

    npm install
    npm run dev       # http://localhost:4350
    npm run build     # output in dist/

| To change | Edit |
|---|---|
| Any text, link, name or session | `index.html` |
| Colours of the page, type, layout | `src/style.css` |
| The 3D scene | `src/scene.js` |
| Events, photos, videos | `public/events/<folder>/event.json`, see below |
| Block shapes | `src/forms.json`, made from the official SVG icons by `scripts/extract-forms.mjs` |

How the 3D works: every section names a `data-ground` (colour) and a `data-form` (shape) in the HTML.
The wall is one grid of tiles whose shader colours each tile by the section it lies in. The model is
42 blocks that travel from one shape to the next as the page scrolls. The empty `.stage` box in each
section sets where the model stands and how large it is, so layout stays in CSS.
Without WebGL the page is plain colour; with reduced motion the shapes change without flying.

## Add an event

    npm run add-media -- 2027-02-20-ci-cd "C:/path/photo1.jpg" "C:/path/clip.mov"

This makes the folder, shrinks the files, removes GPS data and lists them in `event.json`. Then fill in the
title, place, summary, topics and one description (`alt`) per file. Each event shows one folder with all its files. The newest event takes the top place;
older ones follow below. The order in `media` is the order on the page.

To announce an event before it happens, make its folder with only an `event.json` (title, date, place, summary,
topics, and `link` for its Meetup page). It fills the empty "Next event" folder. Once you add media, it becomes
a normal event and the empty folder returns.

There is no database, because visitors only read. When the media passes about 500 MB, move the files to
S3 with CloudFront, or long videos to YouTube, and keep the JSON as it is.

## Keep up to date

- Student rewards, checked on https://builder.aws.com/student-rewards on 28 December 2026.
- Core team names, and the planned sessions once dates are fixed.

## Publishing

GitHub Pages serves the site at https://neemlama.github.io/AWS-SBGL-at-HCC-Student-Builder-Group/. Every push to `master` that changes `website/` runs
`.github/workflows/pages.yml`, which builds the site and publishes `dist/`.
If the address changes, update `og:url` and `og:image` in `index.html`.
