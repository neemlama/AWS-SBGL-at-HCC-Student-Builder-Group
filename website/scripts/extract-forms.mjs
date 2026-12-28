// Turns the official pixel icons (SVG) into lists of [column, row] cells for the 3D scene.
// Usage: node scripts/extract-forms.mjs "<path to the Creative Assets folder>"
import fs from 'node:fs';
import path from 'node:path';
const root = process.argv[2];
const sources = {
  chip: ['Program Icon/SVG/AWS Student Builder Group_RGB_Program Icon_White.svg', 1000 / 3],
  // Many files in the kit are mislabelled: these names were checked by looking at the shapes.
  ...Object.fromEntries(Object.entries({
    bolt: 'Bolt_White', ladder: 'Ladder_White', wrench: 'Wrench_White', teams: 'Teams_White', key: 'Key_White',
    speaker: 'Speaker_White', brackets: 'Double Bracket Smile_White', clock: 'Clock_White', trophy: 'Trophy_Amber',
  }).map(([k, f]) => [k, [`Additional Icons/SVG/AWS Student Builder Group_RGB_Icons_${f}.svg`, 430]])),
};
const forms = {};
for (const [name, [file, unit]] of Object.entries(sources)) {
  const svg = fs.readFileSync(path.join(root, file), 'utf8');
  const [, w, h] = svg.match(/viewBox="0 0 (\d+) (\d+)"/).map(Number);
  const polys = [];
  let x = 0, y = 0;
  for (const [, c, a] of svg.match(/ d="([^"]+)"/)[1].matchAll(/([MHVLZ])([^MHVLZ]*)/g)) {
    const n = a.trim().split(/[ ,]+/).map(Number);
    if (c === 'M') { [x, y] = n; polys.push([]); }
    if (c === 'L') [x, y] = n;
    if (c === 'H') x = n[0];
    if (c === 'V') y = n[0];
    if (c !== 'Z') polys.at(-1).push([x, y]);
  }
  const inside = (px, py) => polys.reduce((odd, p) => {
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, yi] = p[i], [xj, yj] = p[j];
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) odd = !odd;
    }
    return odd;
  }, false);
  const cells = [];
  for (let r = 0; r < Math.round(h / unit); r++) for (let c = 0; c < Math.round(w / unit); c++)
    if (inside((c + 0.5) * unit, (r + 0.5) * unit)) cells.push([c, r]);
  forms[name] = cells;
}
fs.writeFileSync('src/forms.json', JSON.stringify(forms) + '\n');
for (const [n, c] of Object.entries(forms)) {
  console.log(n, c.length);
  for (let r = 0; r <= Math.max(...c.map((p) => p[1])); r++)
    console.log(Array.from({ length: Math.max(...c.map((p) => p[0])) + 1 }, (_, k) => (c.some((p) => p[0] === k && p[1] === r) ? '#' : '.')).join(''));
}
