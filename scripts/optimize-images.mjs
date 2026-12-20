// Shared WebP generation for public/images and configured Memories photographs.
//   public/images/opt/<name>-<width>.webp   (400, 800, 1600 px wide, never upscaled)
// and writes src/data/image-manifest.json so <ImageSlot> can serve the right size.
// Runs automatically before `npm run dev` and `npm run build`; unchanged images are skipped.
// Images without an entry in the manifest still work: ImageSlot then uses the original file.
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { memoriesMedia } from '../src/data/memories/media.js';
import interviews from '../src/data/memories/picInterviews.js';

const SRC = 'public/images', OUT = 'public/images/opt', MANIFEST = 'src/data/image-manifest.json';
const WIDTHS = [400, 800, 1600];

fs.mkdirSync(OUT, { recursive: true });
const manifest = {}, keep = new Set();
let made = 0;

async function variants(src, base, targets, quality) {
  const meta = await sharp(src).metadata();
  const rotated = (meta.orientation || 1) >= 5;
  const width = rotated ? meta.height : meta.width, height = rotated ? meta.width : meta.height;
  const widths = [...new Set(targets.map(w => Math.min(w, width)))];
  fs.mkdirSync(path.dirname(base), { recursive: true });
  for (const w of widths) {
    const out = `${base}-${w}.webp`;
    if (fs.existsSync(out) && fs.statSync(out).mtimeMs >= fs.statSync(src).mtimeMs) continue;
    await sharp(src).rotate().resize({ width: w }).webp({ quality, alphaQuality: 90, effort: 5 }).toFile(out);
    made++;
  }
  return { width, height, widths };
}

function writeManifest(file, entries) {
  const json = JSON.stringify(entries, null, 2) + '\n';
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n') !== json) {
    fs.writeFileSync(file, json);
  }
}

for (const file of fs.readdirSync(SRC).sort()) {
  const src = path.join(SRC, file);
  if (!/\.(jpe?g|png|webp)$/i.test(file) || !fs.statSync(src).isFile()) continue;
  const base = path.parse(file).name;
  manifest[file] = await variants(src, path.join(OUT, base), WIDTHS, 78);
  for (const w of manifest[file].widths) keep.add(`${base}-${w}.webp`);
}

for (const f of fs.readdirSync(OUT)) if (!keep.has(f)) fs.unlinkSync(path.join(OUT, f)); // removed images
writeManifest(MANIFEST, manifest);
console.log(`images: ${Object.keys(manifest).length} files, ${made} new/updated webp copies`);

// Follow the editorial data through nested folders. Posters, textures and output
// files are never inputs. Missing originals retain the existing placeholder path.
const memories = {};
const sharedCount = made;
async function addPhoto(url, widths, quality) {
  if (!url?.startsWith('/memories/') || !fs.existsSync('public' + url)) return;
  const base = url.replace('/memories/', '/memories/opt/').replace(/\.[^.]+$/, '');
  memories[url] = { base, ...await variants('public' + url, 'public' + base, widths, quality) };
}

for (const [section, { items, mediaLayout }] of Object.entries(memoriesMedia)) {
  for (const { type, src } of items) {
    if (type === 'video') continue;
    if (section === 'hero') await addPhoto(src, [800, 1200, Infinity], 91);
    else if (src?.startsWith('/memories/winners/')) await addPhoto(src, [400, 800], 87);
    else if (mediaLayout === 'collage') await addPhoto(src, [400, 800, 1200], 84);
    else await addPhoto(src, [400, 800, 1200, 1600], 85);
  }
}
for (const { portrait } of interviews) await addPhoto(portrait, [320, 640, 960], 87);
writeManifest('src/data/memories/image-manifest.json', memories);
console.log(`memories: ${Object.keys(memories).length} photographs, ${made - sharedCount} new/updated WebPs`);
