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
// every full-width diagram sits in its own <p align="center"> block with a blank line before and after, and no text in
// its 1280 viewBox is under 16 px (it would be hard to read at GitHub's normal width of about 830 px)
for (const f of ['hero', 'applications', 'route', 'run', 'pack']) {
  const m = readme.match(new RegExp(`(\\n\\n)?<p align="center">\\n\\s*<img src="assets/readme/${f}\\.svg"[^>]*>\\n</p>(\\n\\n)?`));
  ok(m && m[1] && m[2], `${f}.svg sits in a <p align="center"> block with a blank line before and after`);
  const p = path.join(dir, f + '.svg');
  if (!fs.existsSync(p)) continue;
  const t = fs.readFileSync(p, 'utf8');
  ok(/viewBox="0 0 1280 \d+"/.test(t), `${f}.svg is 1280 wide`);
  const small = [...t.matchAll(/font-size="([\d.]+)"/g)].map(x => +x[1]).filter(x => x < 16);
  ok(!small.length, `${f}.svg has no text under 16 px (found ${small.join(', ')})`);
}
// the envelope diagram: tailored applications (white), roles tracked (periwinkle), interviews (amber), in that order; no replies, no UK
{
  const t = fs.readFileSync(path.join(dir, 'applications.svg'), 'utf8');
  const figs = [...t.matchAll(/<g class="f f\d">(.*?)<\/g>/g)].map(x => [...x[1].matchAll(/fill="(#[0-9A-F]+)"[^>]*>([^<]+)</g)].map(y => [y[1], y[2]]));
  ok(figs.length === 3, 'applications.svg has three figures');
  if (figs.length === 3) {
    const [a, r, i] = figs;   // left to right: tailored applications, roles tracked, interviews
    ok(a[0][0] === '#F2F4FF' && a[1][1] === 'tailored applications', 'first figure: tailored applications, white');
    ok(i[0][0] === '#FFB454' && i[1][1] === (+i[0][1] === 1 ? 'interview' : 'interviews'), 'third figure: interview(s), amber, singular or plural by count');
    ok(r[0][0] === '#9AA6E8' && r[1][1] === 'roles tracked', 'second figure: roles tracked, periwinkle');
    const desc = (t.match(/<desc id="d">([^<]*)<\/desc>/) || [])[1] || '';
    ok(desc === `${a[0][1]} envelopes, one for each tailored application sent. ${r[0][1]} roles tracked. ${+i[0][1] === 1 ? '1 lights up in amber as an interview.' : `${i[0][1]} light up in amber as interviews.`}`, 'applications.svg description matches its figures');
    ok((t.match(/<use href="#env"/g) || []).length === +a[0][1], 'one envelope per tailored application');
    ok((t.match(/<use href="#lit"/g) || []).length === Math.min(+i[0][1], +a[0][1]), 'one amber envelope per interview');
    const word = +i[0][1] === 1 ? 'interview' : 'interviews';
    ok(readme.includes(`So far it has tracked ${r[0][1]} roles, sent ${a[0][1]} tailored applications, and landed ${i[0][1]} ${word}. The agent finds and checks the roles, and the pack is ready before I apply. Now it's yours.`), 'the README line matches the envelope diagram');
    ok(readme.includes(`alt="Tailored applications, one envelope each: ${desc}"`), 'the envelope diagram\'s alt text matches its description');
  }
  ok(/<title id="t">Tailored applications, one envelope each<\/title>/.test(t), 'applications.svg title');
  // the story's order: applications, then roles tracked, then the amber pop with the interviews figure, last
  const at = name => +((t.match(new RegExp(`@keyframes ${name}\\{0%,([\\d.]+)%`)) || [])[1]);
  ok(at('f0') < at('f1') && at('f1') < at('y0') && at('y0') <= at('f2'), `applications.svg animation order: applications ${at('f0')}%, roles tracked ${at('f1')}%, amber pop ${at('y0')}%, interviews ${at('f2')}%`);
  ok(!/\bUK\b|repl(y|ies)/i.test(t), 'applications.svg says nothing of the UK or replies');
  const block = readme.slice(readme.indexOf('<img src="assets/readme/applications.svg"'), readme.indexOf('## Quick start'));
  ok(!/\bUK\b|repl(y|ies)/i.test(block), 'the README line and alt text say nothing of the UK or replies');
}
// where interviews light up: the first at row 2 col 4 of the 11 x 3 grid (the same relative spot in
// bigger grids); the rest scattered by the golden-ratio spread: no repeats, none beside another in its row, never
// three in a line, the same on every build
{
  const py = `import sys,json;sys.path.insert(0,sys.argv[1]);import build_svgs as b
out={}
for n,k in ((33,1),(33,3),(33,5),(33,7),(80,1),(80,5),(150,1),(150,12)):
  c,r,_=b.envelope_grid(n);out['%d_%d'%(n,k)]={'cols':c,'rows':r,'cells':[[i//c+1,i%c+1] for i in b.interview_slots(n,c,r,k)]}
print(json.dumps(out))`;
  const { execFileSync } = await import('node:child_process');
  const got = JSON.parse(execFileSync('python3', ['-c', py, dir]).toString());
  const again = JSON.parse(execFileSync('python3', ['-c', py, dir]).toString());
  const s = x => JSON.stringify(x);
  ok(s(got['33_1'].cells) === s([[2, 4]]), `1 interview on 33 envelopes: row 2 col 4 (got ${s(got['33_1'].cells)})`);
  for (const [n, k] of [[80, 1], [150, 1]]) {
    const g = got[`${n}_${k}`];
    ok(s(g.cells) === s([[Math.floor((g.rows - 1) / 2) + 1, Math.round(0.3 * (g.cols - 1)) + 1]]), `1 interview on ${n} envelopes: the middle row, about 30% across (got ${s(g.cells)})`);
  }
  for (const key of ['33_3', '33_5', '33_7', '80_5', '150_12']) {
    const c = got[key].cells, k = +key.split('_')[1];
    const lit = new Set(c.map(s));
    const has = (r, q) => lit.has(s([r, q]));
    ok(c.length === k && lit.size === k, `${key.replace('_', ' envelopes, ')} interviews: all different`);
    ok(s(c[0]) === s(got[key.split('_')[0] + '_1'].cells[0]), `${key}: the first stays on its spot`);
    ok(!c.some(([r, q]) => has(r, q + 1)), `${key}: no two side by side in a row`);
    ok(!c.some(([r, q]) => [[0, 1], [1, 0], [1, 1], [1, -1]].some(([dr, dq]) => has(r + dr, q + dq) && has(r + 2 * dr, q + 2 * dq))), `${key}: never three in a line`);
    const rowsUsed = new Set(c.map(x => x[0])).size;
    ok(k < 3 || rowsUsed >= 2, `${key}: scattered over more than one row`);
    ok(s(c) === s(again[key].cells), `${key}: the same on every build`);
  }
  const t = fs.readFileSync(path.join(dir, 'applications.svg'), 'utf8');
  const env = [...t.matchAll(/<use href="#env" transform="translate\(([\d.]+) ([\d.]+)\)/g)].map(m => `${m[1]} ${m[2]}`);
  const lit = [...t.matchAll(/<use href="#lit" transform="translate\(([\d.]+) ([\d.]+)\)/g)].map(m => `${m[1]} ${m[2]}`);
  const cols = new Set(env.map(e => e.split(' ')[0])).size;
  const want = JSON.parse(execFileSync('python3', ['-c', `import sys;sys.path.insert(0,sys.argv[1]);import build_svgs as b;n=${env.length};c,r,_=b.envelope_grid(n);print(b.interview_slots(n,c,r,${lit.length}))`, dir]).toString());
  ok(cols && lit.every((p, j) => p === env[want[j]]), 'applications.svg lights the interview envelopes in the builder\'s order');
}
// envelope timing: "tailored applications" rises only once the last envelope has landed, at 33, 80 and
// 150 envelopes; route: the stops centred on their text (margins within 4) and command labels at least 12 apart
{
  const { execFileSync } = await import('node:child_process');
  const py = `import sys,re,json;sys.path.insert(0,sys.argv[1]);import build_svgs as b
out={}
for n in (33,80,150):
  t=b.applications(n,5,144)
  ends=[float(x) for x in re.findall(r'@keyframes s\\d+\\{0%,[\\d.]+%\\{[^}]*\\}([\\d.]+)%',t)]
  f=[float(x) for x in re.findall(r'@keyframes f\\d\\{0%,([\\d.]+)%',t)]
  y=[float(x) for x in re.findall(r'@keyframes y\\d+\\{0%,([\\d.]+)%',t)]
  out[n]={'drops':len(ends),'landed':max(ends),'f':f,'y':y}
r=open(sys.argv[2]).read();W=1280
els=[(float(x),int(y),c,'ui-monospace' in ff,float(fs)) for x,y,ff,fs,c in re.findall(r'<text[^>]* x="([\\d.]+)" y="(\\d+)" font-family="([^"]+)" font-size="([\\d.]+)"[^>]*>([^<]+)</text>',r) if int(y)>200]
edge=[(x-b.text_width(c,fs,m)/2,x+b.text_width(c,fs,m)/2,y,c) for x,y,c,m,fs in els]
cmds=sorted([e for e in edge if e[3].startswith('/')])
out['route']={'left':min(e[0] for e in edge),'right':W-max(e[1] for e in edge),'gaps':[[cmds[i][3],cmds[i+1][3],cmds[i+1][0]-cmds[i][1]] for i in range(len(cmds)-1)]}
print(json.dumps(out))`;
  const got = JSON.parse(execFileSync('python3', ['-c', py, dir, path.join(dir, 'route.svg')]).toString());
  for (const n of [33, 80, 150]) {
    const g = got[n];
    ok(g.drops === n, `${n} envelopes: one drop each (got ${g.drops})`);
    ok(g.f[0] >= g.landed - 0.01, `${n} envelopes: "tailored applications" starts at ${g.f[0]}%, after the last envelope lands at ${g.landed}%`);
    ok(g.f[0] < g.f[1] && g.f[1] < g.y[0] && g.y[0] <= g.f[2] && (g.f[2] - g.y[0]) * 0.11 <= 0.2, `${n} envelopes: applications, roles tracked, then the pop with the interviews figure within 0.2 s`);
    ok(g.landed * 0.11 >= 2.8 && g.landed * 0.11 <= 3.8, `${n} envelopes: the grid fills in about 3 s (${(g.landed * 0.11).toFixed(2)} s)`);
  }
  const r = got.route;
  ok(Math.abs(r.left - r.right) <= 4, `route.svg: stop block centred (left ${r.left.toFixed(1)}, right ${r.right.toFixed(1)})`);
  ok(r.gaps.length === 6 && r.gaps.every(g => g[2] >= 12), `route.svg: neighbouring command labels at least 12 apart (${r.gaps.map(g => Math.round(g[2])).join(', ')})`);
}
const gif = path.join(dir, 'scout_loop.gif');
ok(fs.existsSync(gif) && fs.statSync(gif).size < 400 * 1024, 'scout_loop.gif exists and is under 400 KB');
console.log(fail ? `README ASSETS FAILED: ${fail} of ${pass + fail}` : `README ASSETS PASSED: ${pass} checks`);
process.exit(fail ? 1 : 0);
