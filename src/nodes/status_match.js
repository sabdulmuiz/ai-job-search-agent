// SET STATUS, step 2 (6 Dec 2026, item 23): plans the Pipeline, Outreach and Target Companies cells (setStatusPlan in _inbox.js).
// Written only when inbox.write is on.
//@helpers
//@inbox
const S = $('Status Start').first().json || {};
let pipe = ibTable(null), outr = ibTable(null), targ = ibTable(null);
try { pipe = ibTable($('Status Pipeline').first().json); } catch (e) {}
try { outr = ibTable($('Status Outreach').first().json); } catch (e) {}
try { targ = ibTable($('Status Targets').first().json); } catch (e) {}
if (!pipe.rows.length) return [{ json: { ok: false, status: 502, page: JSON.stringify({ done: false, why: 'could not read the Pipeline' }), cells: [] } }];
const plan = setStatusPlan(pipe, outr, targ, S.ids || [], S.status, { date: writeDay(S.date), by: S.by, note: S.note, park: S.park, force: S.force,
  allowed: (CFG.set_status || {}).statuses || [] });
if (plan.error) return [{ json: { ok: false, status: 400, page: JSON.stringify({ done: false, why: plan.error }), cells: [] } }];
const write = !!(CFG.inbox || {}).write && CFG.write_enabled && !CFG.dry_run;
const results = [...plan.results, ...(S.bad || []).map(b => ({ id: b, result: 'not a Pipeline ID; ignored' }))];
return [{ json: { ok: true, status: 200, date: writeDay(S.date), set: plan.status, line: plan.line, write, results, cells: write ? plan.cells : [], planned: plan.cells.length,
  sheets: { pipeline: pipe.sheet, outreach: outr.sheet, targets: targ.sheet } } }];
