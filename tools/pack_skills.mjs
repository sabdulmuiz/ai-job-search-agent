// Zips each skill folder as dist/skills/<name>.skill, for upload to claude.ai (Settings > Capabilities > Skills).
// The archive holds the folder itself (<name>/SKILL.md and its reference files). Attach them to a GitHub Release.
//   node tools/pack_skills.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SK = path.join(ROOT, '.claude/skills'), OUT = path.join(ROOT, 'dist/skills');
fs.mkdirSync(OUT, { recursive: true });
const made = [];
for (const s of fs.readdirSync(SK, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort()) {
  const out = path.join(OUT, `${s}.skill`);
  fs.rmSync(out, { force: true });
  execFileSync('zip', ['-qr', '-X', out, s, '-x', '*/__pycache__/*', '*.pyc', '*/.DS_Store'], { cwd: SK });
  made.push(`${s}.skill (${Math.round(fs.statSync(out).size / 1024)} KB)`);
}
console.log(`dist/skills: ${made.join(', ')}`);
