// no application pack is ever built, and no apply mark given, for a UK role whose posting text
// is still pending ("UK job code: not checked yet (posting text pending)"), or a UK role the job code check has not passed (UK Skill
// Level other than Likely RQF 6 or Shortage list lane; a Borderline row only with the planner's "uk_planner_pass", 14 Dec). The 11:15 pack task runs this before each pack; private/apply_review.mjs
// uses packGate before it marks a final ID. Other markets always pass.
//   node tools/pack_gate.mjs <YYYY-MM-DD> [id ...] [--json]
// With no ids it checks the planner's final list (private/Applications/<date>/planner_review.json). Row data comes from that day's
// candidates.json and pipeline.json (private/Applications/<date>/), the text from candidates.json's jd or pick_texts.json.
// Prints one line per id: "BUILD <id> ..." or "SKIP <id> ...: <why>"; exits 0 (a SKIP is an answer, not an error).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const UK_PENDING_RE = /not checked yet \(posting text pending\)/i;
const UK_OK = /^(Likely RQF 6|Shortage list lane)$/i;
const isUK = m => /^(uk|united kingdom|england|scotland|wales|northern ireland)$/i.test(String(m || '').trim());
const val = (r, ...keys) => { for (const k of keys) if (r && r[k] != null && String(r[k]).trim() !== '') return String(r[k]).trim(); return ''; };

// row: candidates.json pick or pipeline.json row (or Pipeline cells by header name); text: the posting text when known (undefined = not checked)
// plannerPass: the "uk_planner_pass" reason on the row's item in that day's planner_review.json (14 Dec 2026, A1.7): a Borderline row
// passes only with it; never for any other level
export function packGate(row, { text, plannerPass = '' } = {}) {
  if (!isUK(val(row, 'market', 'Market'))) return { ok: true };
  const check = val(row, 'uk_code_check', 'UK Code Check'), notes = val(row, 'notes', 'Notes'), level = val(row, 'uk_skill_level', 'UK Skill Level');
  if (UK_PENDING_RE.test(check) || (!level && UK_PENDING_RE.test(notes))) return { ok: false, why: 'UK posting text pending: no pack until its text is read and the job code checked' };
  if (text !== undefined && String(text || '').trim().length < 300) return { ok: false, why: 'UK role with no posting text: pending, no pack until its text is read' };
  if (/^Borderline$/i.test(level) && String(plannerPass || '').trim()) return { ok: true, why: `Borderline passed by the planner: ${String(plannerPass).trim()}` };
  if (!UK_OK.test(level)) return { ok: false, why: `UK Skill Level "${level || 'none'}": no pack (only Likely RQF 6 or Shortage list lane, or Borderline with the planner's uk_planner_pass)` };
  return { ok: true };
}
// the uk_planner_pass reasons of a day's planner_review.json, by id
export function plannerPasses(review) {
  const R = review || {}, list = [R.items, R.entries, R.candidates, R.reviews].find(Array.isArray) || [];
  return new Map(list.filter(e => e && String(e.uk_planner_pass || '').trim()).map(e => [String(e.id), String(e.uk_planner_pass).trim()]));
}

const readJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
if (import.meta.url === `file://${process.argv[1]}`) {
  const a = process.argv.slice(2), date = a.find(x => /^\d{4}-\d{2}-\d{2}$/.test(x)), json = a.includes('--json');
  if (!date) { console.error('usage: node tools/pack_gate.mjs <YYYY-MM-DD> [id ...] [--json]'); process.exit(2); }
  const day = path.join(ROOT, 'private/Applications', date);
  let ids = a.filter(x => x !== date && !x.startsWith('--'));
  if (!ids.length) ids = ((readJ(path.join(day, 'planner_review.json'), {}) || {}).final || []).map(String);
  const cands = new Map(((readJ(path.join(day, 'candidates.json'), {}) || {}).picks || []).map(p => [String(p.id), p]));
  const pipe = new Map(((readJ(path.join(day, 'pipeline.json'), {}) || {}).rows || []).map(r => [String(r.id), r]));
  let dir = '';
  try { const wf = readJ(path.join(ROOT, 'private/job_search_agent_configured.json'), null); const code = ((wf.nodes.find(n => n.name === 'Config') || {}).parameters || {}).jsCode || ''; dir = (code.match(/files_dir:\s*'([^']+)'/) || [])[1] || ''; } catch { dir = ''; }
  const store = dir ? readJ(path.join(dir, 'pick_texts.json'), {}) : {};
  const passes = plannerPasses(readJ(path.join(day, 'planner_review.json'), {}));
  const out = ids.map(id => {
    const row = { ...(pipe.get(id) || {}), ...(cands.get(id) || {}) };
    if (!Object.keys(row).length) return { id, ok: false, why: 'not in candidates.json or pipeline.json: check it by hand' };
    const text = String((cands.get(id) || {}).jd || '').length >= 300 ? cands.get(id).jd : (store['id:' + id] || {}).jd || '';
    return { id, company: row.company || '', role: row.role || '', market: row.market || '', ...packGate(row, { text, plannerPass: passes.get(id) }) };
  });
  if (json) console.log(JSON.stringify(out, null, 1));
  else for (const o of out) console.log(`${o.ok ? 'BUILD' : 'SKIP '} ${o.id} ${o.company} - ${o.role} (${o.market || '?'})${o.ok ? '' : ': ' + o.why}`);
}
