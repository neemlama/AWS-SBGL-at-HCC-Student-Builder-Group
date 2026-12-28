// Prepares photos and videos for an event page: smaller files, no GPS or other hidden data.
// Usage: npm run add-media -- 2026-10-08-intro-to-cloud "C:/path/photo.jpg" "C:/path/clip.mov"
// Needs ffmpeg. Afterwards, write a description ("alt") for each new entry in event.json.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const [event, ...files] = process.argv.slice(2);
if (!event || !files.length || !/^[\w-]+$/.test(event)) {
  console.error('Usage: npm run add-media -- <event-folder> <file> [more files]');
  process.exit(1);
}
const dir = path.join('public', 'events', event);
const jsonPath = path.join(dir, 'event.json');
fs.mkdirSync(dir, { recursive: true });
const data = fs.existsSync(jsonPath)
  ? JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
  : { title: '', date: event.slice(0, 10), place: '', summary: '', topics: [], media: [] };

data.media ??= [];

const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' });
const size = (file) => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file])
  .toString().trim().split(',').map(Number);
const clean = ['-map_metadata', '-1', '-map_chapters', '-1'];
const fit = (max) => `scale='if(gte(iw,ih),min(${max},iw),-2)':'if(gte(iw,ih),-2,min(${max},ih))'`;

for (const file of files) {
  const name = path.parse(file).name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const video = /\.(mov|mp4|m4v|webm)$/i.test(file);
  const entry = { file: `${name}.${video ? 'mp4' : 'webp'}`, alt: '' };
  const out = path.join(dir, entry.file);
  if (video) {
    entry.poster = `${name}-poster.webp`;
    ffmpeg('-i', file, '-map', '0:v:0', '-map', '0:a:0?', '-vf', `${fit(1280)},format=yuv420p`, '-c:v', 'libx264', '-crf', '25', '-preset', 'slow', '-c:a', 'aac', '-b:a', '96k', ...clean, '-movflags', '+faststart', out);
    ffmpeg('-sseof', '-0.4', '-i', out, '-frames:v', '1', '-quality', '80', path.join(dir, entry.poster));
  } else {
    ffmpeg('-i', file, '-vf', fit(1600), '-frames:v', '1', '-quality', '82', ...clean, out);
  }
  [entry.width, entry.height] = size(out);
  const old = data.media.findIndex((m) => m.file === entry.file);
  if (old >= 0) data.media[old] = { ...entry, alt: data.media[old].alt }; else data.media.push(entry);
  console.log(out, `${entry.width}x${entry.height}`, `${Math.round(fs.statSync(out).size / 1024)} KB`);
}
fs.writeFileSync(jsonPath, `${JSON.stringify(data, null, 2)}\n`);
