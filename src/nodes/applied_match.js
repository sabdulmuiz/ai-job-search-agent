// MARK APPLIED, step 2 (3 Dec 2026 pm): plans the Pipeline cells (markAppliedPlan in _inbox.js). Written only when inbox.write is on.
//@helpers
//@inbox
const S = $('Applied Start').first().json || {};
let pipe = ibTable(null);
try { pipe = ibTable($('Applied Pipeline').first().json); } catch (e) {}
if (!pipe.rows.length) return [{ json: { ok: false, status: 502, page: JSON.stringify({ done: false, why: 'could not read the Pipeline' }), cells: [] } }];
const plan = markAppliedPlan(pipe, S.ids || [], writeDay(S.date))   // today's date, not an older pack date;
const write = !!(CFG.inbox || {}).write && CFG.write_enabled && !CFG.dry_run;
const results = [...plan.results, ...(S.bad || []).map(b => ({ id: b, result: 'not a Pipeline ID; ignored' }))];
return [{ json: { ok: true, status: 200, date: S.date, write, results, cells: write ? plan.cells : [], planned: plan.cells.length } }];
