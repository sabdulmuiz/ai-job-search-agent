// One dry run on the demo rows, with no API keys and no accounts: the test's mock server answers every outside call
// (job boards, search, the models, LinkedIn pages) and the Excel nodes read the demo rows from sample-data/.
//   npm run demo          (needs Node.js 24+ and n8n installed: npm install -g n8n, or N8N_BIN=<path to n8n/bin/n8n>)
// Prints what the run would have written to the tracker. Nothing is written anywhere outside test/build/.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const run = (cmd, args, opt = {}) => execFileSync(cmd, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...opt }).toString();
let bin = process.env.N8N_BIN;
if (!bin) { try { bin = fs.realpathSync(run('sh', ['-c', 'command -v n8n']).trim()); } catch { /* below */ } }
if (!bin || !fs.existsSync(bin)) { console.error('n8n not found: install it with "npm install -g n8n", or set N8N_BIN to its bin/n8n'); process.exit(1); }

const mock = spawn('node', ['test/mock_server.mjs'], { cwd: ROOT, stdio: 'ignore' });
const env = { ...process.env, N8N_USER_FOLDER: path.join(ROOT, 'test/build/n8nhome'), N8N_DIAGNOSTICS_ENABLED: 'false', N8N_RUNNERS_BROKER_PORT: process.env.N8N_RUNNERS_BROKER_PORT || '5689' };
let raw;
try {
  await new Promise(r => setTimeout(r, 1500));
  console.log('building the workflow and the demo copy ...');
  run('node', ['src/build.mjs']);
  run('node', ['test/make_test_workflow.mjs', 'dry']);
  run('node', [bin, 'import:workflow', '--input=test/build/test_dry.json'], { env });
  console.log('running it in n8n against the mock server (a minute or two) ...');
  raw = run('node', [bin, 'execute', '--id=jsatestdry', '--rawOutput'], { env });
} finally { mock.kill(); }

const exec = JSON.parse(raw.slice(raw.indexOf('{')));
const rd = (exec.data || exec).resultData;
const out = n => (rd.runData[n] ? rd.runData[n].at(-1).data.main[0].map(i => i.json) : []);
if (rd.error) { console.error('the run stopped: ' + rd.error.message); process.exit(1); }
const runRow = out('Add to Runs')[0] || {};
const pipe = out('Add to Pipeline'), outreach = out('Add to Outreach'), holds = out('Add to Holds');
console.log(`\nDemo run ${runRow.run_id || ''}: ${pipe.length} roles shortlisted, ${outreach.length} outreach drafts, ${holds.length} holds.\n`);
console.log('Shortlisted (Pipeline):');
for (const p of pipe) console.log(`  ${String(p.Tier || '').padEnd(2)}${String(p['Fit Score'] || '').padStart(3)}  ${p.Company} - ${p.Role} (${p.Market})`);
const reasons = {};
for (const h of holds) { const k = String(h.Stage || h.stage || 'other'); reasons[k] = (reasons[k] || 0) + 1; }
console.log('\nHeld back, by stage: ' + Object.entries(reasons).map(([k, v]) => `${k} ${v}`).join(', '));
if (outreach[0]) console.log(`\nOne drafted note (${outreach[0].Name || ''}, ${outreach[0].Company || ''}):\n  ${String(outreach[0]['Message Draft'] || outreach[0]['Note Draft'] || Object.values(outreach[0]).find(v => /^Hi /.test(String(v))) || '').replace(/\n/g, '\n  ')}`);
console.log('\nEverything is made up: the companies, the people and the postings come from test/mock_server.mjs.');
