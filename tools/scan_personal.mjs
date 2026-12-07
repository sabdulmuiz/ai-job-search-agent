// Personal-data scan for a public copy of this project.
//   node tools/scan_personal.mjs [folder]                      e-mail addresses, phone numbers and UK postcodes
//   node tools/scan_personal.mjs [folder] --tokens <file.json> the same plus your own words (a JSON array of strings, kept
//                                                              outside the repository: your name, employers, contacts, companies)
// Checks every text file git would track (or every file when the folder is not a git checkout). Tokens match
// case-insensitively as whole words. Prints file:line for each hit and exits 1 on any.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', 'out', '__pycache__']);
const TEXT_EXT = /\.(m?js|cjs|json|md|py|sh|txt|csv|yml|yaml|svg|html|tex|xml|toml|gitignore)$|^(LICENSE|AGENTS|CLAUDE|SECURITY|CONTRIBUTING|CHANGELOG|README)/i;
// generated from src/ (scanned there), large, and full of escaped text
const SKIP_FILES = /^workflow\/.*\.json$|^package-lock\.json$/;

const EMAIL = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g;
// placeholder and service addresses that are fine in a public repo
const EMAIL_OK = /@(?:[\w-]+\.)*(?:example|test|invalid|localhost)(?:\.[a-z]+)?$|^(?:no-?reply|noreply|jobs-noreply|jobalerts-noreply|messaging-digest-noreply|invitations|notify|alerts?|jobs|hit-reply|updates-noreply|messages-noreply|notifications?|donotreply|do-not-reply|support|team|hello|info|careers|recruiting|talent|candidates?|privacy|security|press)@|@users\.noreply\.github\.com$|@anthropic\.com$|^git@github\.com$|@(?:[\w-]+\.)*(?:linkedin\.com|ashbyhq\.com|greenhouse\.io|lever\.co|myworkday\.com|workable\.com|smartrecruiters\.com|bayt\.com|gulftalent\.com|naukrigulf\.com|indeed\.com|[\w-]+-mail\.com)$/i;
const PHONE = /(?:\+\d{1,3}[\s-]?)\(?\d{2,4}\)?[\s-]\d{3,4}[\s-]\d{3,4}\b/g;
const POSTCODE = /\b(?:[A-Z]{1,2}\d[A-Z\d]?|GIR) ?\d[A-Z]{2}\b/g;
const PHONE_OK = /555[\s-]?0\d{3}|4400[\s-]?1234|0{4}|1234[\s-]?5678/;   // made-up numbers in the fixtures
const POSTCODE_OK = /^(?:SW1A 1AA|EC1A 1BB|W1A 0AX|M1 1AE|B33 8TH|CR2 6XH|DN55 1PT)$/;   // the Royal Mail's documented examples

export const norm = s => String(s).replace(/\\[ntr]/g, ' ').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9@.+]+/g, ' ').trim();

export function listFiles(root) {
  let files;
  try {
    files = execFileSync('git', ['-C', root, 'ls-files', '--cached', '--others', '--exclude-standard'], { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString().split('\n').filter(Boolean);
  } catch {
    files = [];
    const walk = d => { for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
      const rel = d ? `${d}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(rel); } else files.push(rel);
    } };
    walk('');
  }
  return files.filter(f => TEXT_EXT.test(path.basename(f)) && !SKIP_FILES.test(f) && fs.existsSync(path.join(root, f)));
}

// allow: [{ file, line? }]: lines where a token is expected (the licence holder's name in LICENSE, one "Built by" line)
export function scan(root, { tokens = null, allow = [] } = {}) {
  const hits = [];
  const plain = (tokens || []).map(t => norm(t)).filter(t => t.length >= 3);
  for (const f of listFiles(root)) {
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      const at = `${f}:${i + 1}`;
      for (const m of line.matchAll(EMAIL)) if (!EMAIL_OK.test(m[0]) && !/\.(png|svg|js|mjs|json|md|py)$/i.test(m[0])) hits.push(`${at}: e-mail address ${m[0]}`);
      for (const m of line.matchAll(PHONE)) if (m[0].replace(/\D/g, '').length >= 10 && !PHONE_OK.test(m[0])) hits.push(`${at}: phone number ${m[0]}`);
      for (const m of line.matchAll(POSTCODE)) if (!POSTCODE_OK.test(m[0]) && /\d[A-Z]{2}$/.test(m[0]) && /^[A-Z]{1,2}\d/.test(m[0]) && / /.test(m[0])) hits.push(`${at}: UK postcode ${m[0]}`);
      if (!plain.length || allow.some(a => a.file === f && (!a.line || a.line.test(line)))) return;
      const n = ' ' + norm(line) + ' ';
      for (const t of plain) if (n.includes(' ' + t + ' ')) hits.push(`${at}: personal token "${t}"`);
    });
  }
  return [...new Set(hits)];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const ti = args.indexOf('--tokens');
  const root = path.resolve(args.find((a, i) => !a.startsWith('--') && i !== ti + 1) || '.');
  const tokens = ti >= 0 ? JSON.parse(fs.readFileSync(args[ti + 1], 'utf8')) : null;
  const hits = scan(root, { tokens, allow: [{ file: 'LICENSE' }, { file: 'README.md', line: /^Built by\b/ }] });
  for (const h of hits) console.log('HIT ' + h);
  console.log(hits.length ? `SCAN FAILED: ${hits.length} hit(s)` : `SCAN PASSED (${listFiles(root).length} files${tokens ? `, ${tokens.length} tokens` : ''})`);
  process.exit(hits.length ? 1 : 0);
}
