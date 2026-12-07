// Makes your own, filled-in copies of the two workflows from the built ones (workflow/*.json), without changing a tracked file.
//
//   node src/build.mjs && node tools/configure.mjs
//
// Reads (all in private/, which git ignores; /setup writes them):
//   private/profile_config.txt  Config blocks with your own text: profile, sender_first_name, fallback_proof, outreach_templates,
//                               ab_test, and optionally alumni, currency_figures, proof_by_need, profile_names. Each block is
//                               written exactly as in src/nodes/config.js and replaces that block.
//   private/settings.json       { "workbook_id", "test_workbook_id", "workflow_id", "links_workflow_id", "dream_targets": [],
//                                 "home_country", "time_zone", "languages_spoken": [], "home_words": [],
//                                 "sponsor_confirmed": {}, "nl_sponsor_confirmed": {}, "alerts_folder_id", "summary_email": { "to", "enabled" },
//                                 "credentials": { "microsoft": { "id", "name" }, "outlook", "groq", "gemini", "serper", "hunter",
//                                 "apify", "jsearch", "n8n_api", "companies_house" } }   (credential ids and names only, never keys)
// Writes private/job_search_agent_configured.json and private/job_search_agent_links_configured.json, ready for tools/publish.sh.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const P = f => path.join(ROOT, 'private', f);
const need = f => { if (!fs.existsSync(P(f))) { console.error(`missing private/${f}: run /setup first`); process.exit(1); } return fs.readFileSync(P(f), 'utf8'); };
const wf = JSON.parse(fs.readFileSync(path.join(ROOT, 'workflow/job_search_agent.json'), 'utf8'));
const lw = JSON.parse(fs.readFileSync(path.join(ROOT, 'workflow/job_search_agent_links.json'), 'utf8'));
const prof = need('profile_config.txt');
const set = JSON.parse(need('settings.json'));
const q = v => "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const block = (src, start, end) => {
  const i = src.indexOf(start); if (i < 0) return null;
  const j = src.indexOf(end, i); if (j < 0) throw new Error('no end for ' + start.trim());
  return [i, j + end.length];
};
const BLOCKS = [['  profile: [', "].join('\\n'),"], ['  sender_first_name:', ','], ['  fallback_proof: {', '\n  },'], ['  outreach_templates: {', '\n  },'],
  ['  ab_test: {', '\n  },'], ['  alumni: {', '\n  },'], ['  currency_figures: {', '\n  },'], ['  proof_by_need: {', '\n  },'], ['  profile_names: [', '],']];
const SRC = wf.nodes.find(n => n.name === 'Config').parameters.jsCode;
let s = SRC;
const used = [];
for (const [start, end] of BLOCKS) {
  const pb = block(prof, start, end); if (!pb) continue;
  const cb = block(s, start, end); if (!cb) throw new Error(`Config has no ${start.trim()} block`);
  s = s.slice(0, cb[0]) + prof.slice(pb[0], pb[1]) + s.slice(cb[1]);
  used.push(start.trim().replace(/[:\s[{]+$/, ''));
}
const swap = (from, to, what) => { if (!s.includes(from)) throw new Error(`Config: ${what} not found`); s = s.replace(from, to); };
swap("excel_workbook_id: ''", `excel_workbook_id: ${q(set.workbook_id || '')}`, 'excel_workbook_id');
swap("test_workbook_id: ''", `test_workbook_id: ${q(set.test_workbook_id || '')}`, 'test_workbook_id');
const tokenFile = path.join(os.homedir(), '.job-search-agent/token');
if (fs.existsSync(tokenFile)) swap("run_link: { token_sha256: '' }", `run_link: { token_sha256: '${crypto.createHash('sha256').update(fs.readFileSync(tokenFile, 'utf8').trim()).digest('hex')}' }`, 'run_link');
if ((set.dream_targets || []).length) swap('dream_targets: [],', `dream_targets: [${set.dream_targets.map(q).join(', ')}],`, 'dream_targets');
// where you live and what you speak (/setup asks): the repository's defaults are an empty home country, Europe/London and English
if (set.home_country) swap("home_country: '',", `home_country: ${q(set.home_country)},`, 'home_country');
else console.log('note: "home_country" is not set in private/settings.json (run /setup --section markets): remote roles limited to a place are all marked Other until it is');
if (set.time_zone) swap("time_zone: 'Europe/London'", `time_zone: ${q(set.time_zone)}`, 'time_zone');
if ((set.languages_spoken || []).length) swap("languages_spoken: ['English'],", `languages_spoken: [${set.languages_spoken.map(q).join(', ')}],`, 'languages_spoken');
if ((set.home_words || []).length) swap('drafts_home_words: [],', `drafts_home_words: [${set.home_words.map(w => q(String(w).toLowerCase())).join(', ')}],`, 'drafts_home_words');
const filesDir = path.join(os.homedir(), '.n8n-files/job-agent');
fs.mkdirSync(filesDir, { recursive: true });
swap("files_dir: '',", `files_dir: ${q(filesDir)},`, 'files_dir');
const names = o => Object.entries(o || {}).map(([b, l]) => `${q(b)}: ${q(l && typeof l === 'object' ? l.name || '' : l)}`).join(', ');
swap('confirmed: {},', `confirmed: {${names(set.sponsor_confirmed)}},`, 'sponsor_check.confirmed');
s = s.replace(/confirmed: \{\}(\s+\/\/ brand -> register name[^\n]*nl_sponsor_confirmed\.json)/, (m, c) => `confirmed: {${names(set.nl_sponsor_confirmed)}}${c}`);
if (set.alerts_folder_id) swap("folder_id: '',", `folder_id: ${q(set.alerts_folder_id)},`, 'sources.alerts.folder_id');
const se = set.summary_email || {};
if (se.to) s = s.replace(/(\n {4}to: )''(,\s+\/\/ your own address)/, `$1${q(se.to)}$2`);
if (se.to && se.enabled === true) s = s.replace(/(\n {4}enabled: )false(,\s+\/\/ on once Mail\.Send)/, '$1true$2');
const creds = set.credentials || {};
if (creds.companies_house) s = s.replace('companies_house: { enabled: false,', 'companies_house: { enabled: true,');
new Function('$input', '$now', '$execution', s);   // syntax check

// every node built from config.js gets the filled copy; then credentials by node
const all = [...wf.nodes, ...lw.nodes];
for (const n of all) if (n.type === 'n8n-nodes-base.code' && n.parameters.jsCode === SRC) n.parameters.jsCode = s;
const linked = {};
for (const n of all) {
  const p = n.parameters || {};
  let key = null;
  if (n.type === 'n8n-nodes-base.microsoftExcel' || p.nodeCredentialType === 'microsoftExcelOAuth2Api') key = 'microsoft';
  else if (p.genericAuthType === 'httpHeaderAuth') key = ['Groq', 'Gemini', 'Serper', 'Hunter', 'n8n API', 'Apify', 'JSearch'].find(k => n.name.includes(k));
  else if (p.genericAuthType === 'oAuth2Api') key = 'outlook';
  else if (p.genericAuthType === 'httpBasicAuth' && /^CH /.test(n.name)) key = 'companies_house';
  if (key) key = key.toLowerCase().replace(' ', '_');
  const c = key && creds[key];
  if (!c) continue;
  const type = key === 'microsoft' ? 'microsoftExcelOAuth2Api' : key === 'companies_house' ? 'httpBasicAuth' : key === 'outlook' ? 'oAuth2Api' : 'httpHeaderAuth';
  n.credentials = { ...(n.credentials || {}), [type]: { id: c.id, name: c.name } };
  linked[key] = (linked[key] || 0) + 1;
}
const id = () => Array.from(crypto.randomBytes(16)).map(b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[b % 62]).join('');
if (!set.workflow_id || !set.links_workflow_id) {
  set.workflow_id ||= id(); set.links_workflow_id ||= id();
  fs.writeFileSync(P('settings.json'), JSON.stringify(set, null, 2) + '\n');
}
const tz = set.time_zone ? { timezone: set.time_zone } : {};
Object.assign(wf, { id: set.workflow_id, active: false, settings: { ...(wf.settings || {}), ...tz, errorWorkflow: set.workflow_id } });
Object.assign(lw, { id: set.links_workflow_id, active: false, settings: { ...(lw.settings || {}), ...tz, errorWorkflow: set.workflow_id } });
fs.writeFileSync(P('job_search_agent_configured.json'), JSON.stringify(wf, null, 2));
fs.writeFileSync(P('job_search_agent_links_configured.json'), JSON.stringify(lw, null, 2));
console.log(`profile blocks: ${used.join(', ') || 'none (the demo profile stays)'}`);
console.log(`run link: ${fs.existsSync(tokenFile) ? 'token hash set' : 'no token yet (bash tools/catchup/install_catchup.sh)'}; files: ${filesDir}`);
console.log(`credentials: ${Object.entries(linked).map(([k, v]) => `${k} ${v} nodes`).join(', ') || 'none linked yet'}`);
console.log('wrote private/job_search_agent_configured.json and private/job_search_agent_links_configured.json');
