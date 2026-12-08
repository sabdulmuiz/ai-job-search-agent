// The README's pictures: every image the README uses exists; each SVG is under 80 KB, has a title, a description,
// role="img" and a reduced-motion block, and holds no script, outside link or embedded image; the GIF is under 400 KB;
// every image in the README has alt text; sample-data/README.md shows the tracker picture (under 400 KB, with alt text).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const imgs = [...readme.matchAll(/<img\b[^>]*>/g)].map(m => m[0]);
const mdImgs = [...readme.matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)];
ok(imgs.length + mdImgs.length > 0, 'the README has images');
for (const tag of imgs) {
  const src = (tag.match(/\bsrc="([^"]+)"/) || [])[1];
  ok(/\balt="[^"]{8,}"/.test(tag), `alt text on ${src}`);
  if (!src || /^https?:/.test(src)) continue;
  ok(fs.existsSync(path.join(ROOT, src)), `${src} exists`);
}
for (const m of mdImgs) { ok(m[1].length >= 2, `alt text on ${m[2]}`); if (!/^https?:/.test(m[2])) ok(fs.existsSync(path.join(ROOT, m[2])), `${m[2]} exists`); }
// sample-data/README.md shows the tracker picture (moved there from the README)
const sd = path.join(ROOT, 'sample-data/README.md');
ok(fs.existsSync(sd), 'sample-data/README.md exists');
if (fs.existsSync(sd)) {
  const sdImgs = [...fs.readFileSync(sd, 'utf8').matchAll(/<img\b[^>]*>/g)].map(m => m[0]);
  ok(sdImgs.some(t => /tracker_pipeline\.png/.test(t)), 'sample-data/README.md shows the tracker picture');
  for (const tag of sdImgs) {
    const src = (tag.match(/\bsrc="([^"]+)"/) || [])[1];
    ok(/\balt="[^"]{8,}"/.test(tag), `alt text on ${src} in sample-data/README.md`);
    if (!src || /^https?:/.test(src)) continue;
    const p = path.join(ROOT, 'sample-data', src);
    ok(fs.existsSync(p), `${src} exists (from sample-data/README.md)`);
    if (/\.png$/.test(src) && fs.existsSync(p)) ok(fs.statSync(p).size < 400 * 1024, `${src} is under 400 KB`);
  }
}
const dir = path.join(ROOT, 'assets/readme');
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.svg'))) {
  const p = path.join(dir, f), t = fs.readFileSync(p, 'utf8');
  ok(fs.statSync(p).size < 80 * 1024, `${f} under 80 KB`);
  ok(/<title\b[^>]*>[^<]{3,}<\/title>/.test(t), `${f} has a title`);
  ok(/<desc\b[^>]*>[^<]{10,}<\/desc>/.test(t), `${f} has a description`);
  ok(/role="img"/.test(t), `${f} has role="img"`);
  ok(/prefers-reduced-motion/.test(t), `${f} has a reduced-motion block`);
  ok(!/<script/i.test(t), `${f} has no script`);
  ok(!/href="http/i.test(t), `${f} has no outside link`);
  ok(!/<image\b/i.test(t), `${f} has no embedded image`);
  ok(!/@import|url\(http/i.test(t), `${f} loads no outside font or file`);
}
const gif = path.join(dir, 'scout_loop.gif');
ok(fs.existsSync(gif) && fs.statSync(gif).size < 400 * 1024, 'scout_loop.gif exists and is under 400 KB');
console.log(fail ? `README ASSETS FAILED: ${fail} of ${pass + fail}` : `README ASSETS PASSED: ${pass} checks`);
process.exit(fail ? 1 : 0);
