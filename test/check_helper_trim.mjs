// each Code node carries only the shared declarations it uses. Checks, on the built workflow: the file is
// under 5 MB; in every Code node, every name a shared library declares that the node mentions is declared in the node; and
// helper_trim keeps dependencies, order and leading comments on a made-up library.
// Usage: node test/check_helper_trim.mjs (after node src/build.mjs)
import fs from 'node:fs';
import { splitLib, trimLib } from '../src/helper_trim.mjs';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const rd = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const lib = '// header\nconst a = 1;\nconst b = x => a + x;\nfunction c() { return b(2); }\nconst d = 4, e = 5;\nconst { f, g: h } = { f: 1, g: 2 };\n';
const ch = splitLib(lib);
const t1 = trimLib(ch, 'return c();');
ok(/const a = 1/.test(t1) && /const b =/.test(t1) && /function c/.test(t1) && !/const d/.test(t1) && /^\/\/ header/.test(t1) && t1.indexOf('const a') < t1.indexOf('function c'),
  'trimLib: a node using c() keeps c, b and a in order, with the leading comment, and drops d');
ok(/const d = 4, e = 5/.test(trimLib(ch, 'return e;')) && /const \{ f, g: h \}/.test(trimLib(ch, 'return h;')), 'trimLib: a second declarator and a destructured name are found');
const path = new URL('../workflow/job_search_agent.json', import.meta.url);
ok(fs.statSync(path).size < 5 * 1024 * 1024, `workflow file under 5 MB (${(fs.statSync(path).size / 1048576).toFixed(1)} MB)`);
const wf = JSON.parse(fs.readFileSync(path, 'utf8'));
// item 24b: the local links live in their own workflow; the main one has none of their webhooks
const lw = JSON.parse(rd('../workflow/job_search_agent_links.json'));
const LINKS = ['refresh-notes-data', 'mark-sent-data', 'mark-applied-data', 'followups-due-data', 'log-outreach-data', 'set-status-data', 'as-of-data'];
const hooks = w => w.nodes.filter(n => n.type === 'n8n-nodes-base.webhook').map(n => n.parameters.path);
ok(LINKS.every(p => hooks(lw).includes(p)) && !hooks(wf).some(p => LINKS.includes(p)) && hooks(wf).includes('job-agent-run') && lw.name === 'Job Search Agent: local links',
  'local links: all seven link webhooks in "Job Search Agent: local links", none in the main workflow (which keeps the Run link)');
wf.nodes.push(...lw.nodes);
const names = new Set(['_helpers.js', '_careers.js', '_sources.js', '_inbox.js'].flatMap(f => splitLib(rd('../src/nodes/' + f)).flatMap(c => c.names)));
// names declared with a non-function value (CFG, tables, lists) count on any mention; a function counts when it is called, so a
// parameter that shares a helper's name (({ sender }) => ...) is not taken for the helper
const CONSTS = new Set(['_helpers.js', '_careers.js', '_sources.js', '_inbox.js'].flatMap(f => splitLib(rd('../src/nodes/' + f)).filter(c => !/^(?:\/\/[^\n]*\n)*\s*(?:async\s+)?function|=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/.test(c.text)).flatMap(c => c.names)));
const missing = [];
for (const n of wf.nodes.filter(n => n.type === 'n8n-nodes-base.code')) {
  const src = n.parameters.jsCode, declared = new Set(splitLib(src).flatMap(c => c.names));
  // the code without comments, strings and property names (obj.name, { name: ... }), so a mention in a note is not counted
  const bare = src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1 ').replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, "''")
    .replace(/\.\s*[A-Za-z_$][\w$]*/g, '.x').replace(/[A-Za-z_$][\w$]*\s*:(?!:)/g, 'k:');
  for (const id of new Set(bare.match(/[A-Za-z_$][\w$]*/g) || [])) if (names.has(id) && !declared.has(id) && (CONSTS.has(id) || new RegExp(`(^|[^.\\w$])${id.replace(/\$/g, '\\$')}\\s*\\(`).test(bare)) && !new RegExp(`(const|let|var|function)\\s+${id.replace(/\$/g, '\\$')}\\b`).test(src)) missing.push(`${n.name}: ${id}`);
}
ok(!missing.length, 'every shared name a Code node mentions is declared in it' + (missing.length ? ` (${missing.slice(0, 8).join('; ')})` : ''));
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
