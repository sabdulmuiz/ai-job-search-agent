// UK job code check: measured accuracy (12 Dec 2026, request v3 section 5). Reported, never a pass or fail.
//   node tools/uk_job_code_eval.mjs [--labels <file>] [--md]
// With a labelled file (default private/agent_inbox/uk_soc/labels_to_review.json) whose rows have a planner_label, it compares the
// agent's label (the two model checks' result written by the run or the re-check) with the planner's, per label, and prints the one
// number that must be zero: roles the planner labelled RQF 3-5 that the agent passed on both checks (14 Dec: one-check passes
// are reported on their own line). Until the planner's labels exist,
// it runs layer 1 (the title classes, in code) over the title list from the request. --md prints a Markdown table for reports.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const R = f => fs.readFileSync(path.join(root, 'src/nodes', f), 'utf8');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const md = process.argv.includes('--md');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const today = new Date().toLocaleDateString('en-CA');
const $now = { toFormat: () => today, toMillis: () => Date.now(), toISO: () => new Date().toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', R('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
const uksoc = R('_uksoc.js').split('\n').filter(l => l.startsWith('const UKSOC')).join('\n');
const H = new Function('CFG', uksoc + '\n' + R('_helpers.js').split('\n').filter(l => !/^\/\/@/.test(l) && !/^const CFG\b/.test(l)).join('\n') + '\nreturn { ukTitleClass };')(C);

const TITLES = { core: ['GTM Engineer', 'AI Automation Engineer', 'Forward Deployed Engineer', 'Solutions Engineer'],
  hard_hold: ['Account Executive', 'Business Development Executive', 'Business Development Representative', 'SDR', 'BDR', 'Sales Executive', 'Graduate Sales Consultant', 'Customer Success Manager', 'Business Systems Analyst'],
  tsl: ['Data Analyst', 'Junior Data Analyst'],
  mixed: ['Revenue Operations Associate', 'Sales Operations Analyst', 'Business Operations Analyst', 'Product Operations Analyst', 'Monetization Strategy & Operations Associate', 'An unknown title', 'Marketing Automation Specialist', 'Market Intelligence Analyst'],
  rqf6: ['Business Analyst (m/f/d)', 'Technical Business Analyst', 'Commercial Analyst', 'Pricing Analyst', 'Marketing Analyst', 'Strategy Consultant (m/f/d)', 'Associate Consultant', 'Associate Product Manager', 'Key Account Manager', 'Business Development Manager', 'Account Manager', 'Credit Risk Analyst'] };

const table = (head, rows) => md
  ? [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map(r => `| ${r.join(' | ')} |`)].join('\n')
  : [head.join('\t'), ...rows.map(r => r.join('\t'))].join('\n');

const file = arg('--labels', path.join(root, 'private/agent_inbox/uk_soc/labels_to_review.json'));
let labelled = [];
try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); labelled = (j.rows || j).filter(r => String(r.planner_label || '').trim()); } catch { /* no file yet */ }

const norm = s => { const t = String(s || '').toLowerCase(); return /rqf ?3|medium|3-5/.test(t) ? 'Likely RQF 3-5' : /shortage|tsl/.test(t) ? 'Shortage list lane' : /border/.test(t) ? 'Borderline' : /rqf ?6|degree/.test(t) ? 'Likely RQF 6' : String(s || '').trim(); };
if (labelled.length) {
  const by = {};
  let bad = 0, badOne = 0;   // must-be-zero counts passes on both checks; one-check passes are their own line
  for (const r of labelled) {
    const p = norm(r.planner_label), a = norm(r.label);
    const b = by[p] || (by[p] = { n: 0, right: 0 });
    b.n++; if (p === a) b.right++;
    const one = r.one_check === true || /passes on one check/i.test(String(r.code_check || ''));
    if (p === 'Likely RQF 3-5' && (a === 'Likely RQF 6' || a === 'Shortage list lane')) { if (one) badOne++; else bad++; }
  }
  console.log(`UK job code eval ${today}: ${labelled.length} roles the planner labelled (${path.relative(root, file)})`);
  console.log(table(['Planner label', 'Roles', 'Agent agrees', 'Share'], Object.entries(by).map(([k, v]) => [k, v.n, v.right, Math.round(100 * v.right / v.n) + '%'])));
  console.log(`Must be zero: roles the planner labelled RQF 3-5 that the agent passed on both checks: ${bad}`);
  console.log(`Reported apart: roles the planner labelled RQF 3-5 that the agent passed on one check: ${badOne}`);
} else {
  const rows = [];
  let right = 0, n = 0;
  for (const [want, ts] of Object.entries(TITLES)) {
    const got = ts.map(t => H.ukTitleClass(t).cls);
    const ok = got.filter(g => g === want).length;
    right += ok; n += ts.length;
    rows.push([want, ts.length, ok, ts.filter((t, i) => got[i] !== want).map((t, i) => `${t} (${got[i]})`).join(', ') || '-']);
  }
  console.log(`UK job code eval ${today}: no planner labels yet, so layer 1 (title classes) over the request's title list`);
  console.log(table(['Title class', 'Titles', 'As expected', 'Different'], rows));
  console.log(`Layer 1: ${right} of ${n} as expected. Must be zero (needs the planner's labels): roles labelled RQF 3-5 by the planner that the agent labelled Likely RQF 6: not measured yet`);
}
