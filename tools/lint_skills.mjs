// Checks every skill in .claude/skills/: SKILL.md has frontmatter with name (equal to the folder), description (no angle brackets) and
// allowed-tools; every file the skill names in backticks that looks like a repository path exists; each skill has a slash
// command in .claude/commands/; no personal tokens (an e-mail address, a phone number, a home folder path).
//   node tools/lint_skills.mjs
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SK = path.join(ROOT, '.claude/skills'), CMD = path.join(ROOT, '.claude/commands');
const bad = [];
const front = t => { const m = t.match(/^---\n([\s\S]*?)\n---\n/); if (!m) return null;
  return Object.fromEntries(m[1].split('\n').filter(l => /^[\w-]+:/.test(l)).map(l => [l.split(':')[0].trim(), l.slice(l.indexOf(':') + 1).trim().replace(/^"|"$/g, '')])); };
// paths in backticks that should exist: repository files the skill runs or reads (private/ and placeholders are the user's own)
const PATH_RE = /`((?:\.claude|src|tools|test|docs|sample-data|workflow)\/[\w./-]+\.(?:mjs|js|py|md|json|sh|xlsx|txt))`/g;
const PERSONAL = [/[\w.+-]+@(?!example\.)[\w-]+\.(?:com|org|net|io|co\.uk)\b/, /\+\d{2,3}[\s-]?\d{3}[\s-]?\d{3}[\s-]?\d{3,4}/, /\/Users\/\w+\//, /\/home\/\w+\//];
const skills = fs.readdirSync(SK, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
for (const s of skills) {
  const dir = path.join(SK, s), f = path.join(dir, 'SKILL.md');
  if (!fs.existsSync(f)) { bad.push(`${s}: no SKILL.md`); continue; }
  const t = fs.readFileSync(f, 'utf8');
  const fm = front(t);
  if (!fm) { bad.push(`${s}: no frontmatter`); continue; }
  if (fm.name !== s) bad.push(`${s}: name "${fm.name}" differs from the folder`);
  if (!fm.description || fm.description.length < 40) bad.push(`${s}: description missing or too short`);
  if (/[<>]/.test(fm.description || '')) bad.push(`${s}: the description has an angle bracket (claude.ai refuses to save such a skill)`);
  if (!fm['allowed-tools']) bad.push(`${s}: allowed-tools missing`);
  for (const file of fs.readdirSync(dir)) {
    const p = path.join(dir, file);
    if (!fs.statSync(p).isFile()) continue;
    const txt = fs.readFileSync(p, 'utf8');
    PERSONAL.forEach(re => { const m = txt.match(re); if (m) bad.push(`${s}/${file}: personal token "${m[0]}"`); });
  }
  for (const m of t.matchAll(PATH_RE)) if (!fs.existsSync(path.join(ROOT, m[1]))) bad.push(`${s}: names ${m[1]}, which does not exist`);
  for (const m of t.matchAll(/\]\((?!https?:|#)([^)\s]+)\)/g)) if (!fs.existsSync(path.join(dir, m[1]))) bad.push(`${s}: links ${m[1]}, which does not exist`);
  if (!fs.existsSync(path.join(CMD, `${s}.md`))) bad.push(`${s}: no slash command .claude/commands/${s}.md`);
}
for (const c of fs.existsSync(CMD) ? fs.readdirSync(CMD) : []) if (!skills.includes(c.replace(/\.md$/, ''))) bad.push(`command ${c}: no skill of that name`);
for (const b of bad) console.log('FAIL ' + b);
console.log(bad.length ? `SKILL LINT FAILED: ${bad.length}` : `SKILL LINT PASSED: ${skills.length} skills`);
process.exit(bad.length ? 1 : 0);
