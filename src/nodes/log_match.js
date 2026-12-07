// LOG OUTREACH, step 2 (3 Dec 2026 eve): plans the cells and the new Outreach row (logOutreachPlan in _inbox.js). Written only when
// inbox.write is on. The new row's values follow the Outreach table's own column order (read just before).
//@helpers
//@inbox
const S = $('Log Start').first().json || {};
let pipe = ibTable(null), outr = ibTable(null);
try { pipe = ibTable($('Log Pipeline').first().json); } catch (e) {}
try { outr = ibTable($('Log Outreach').first().json); } catch (e) {}
if (!pipe.rows.length || !outr.rows.length) return [{ json: { ok: false, status: 502, page: JSON.stringify({ done: false, why: 'could not read Pipeline and Outreach' }), cells: [] } }];
const plan = logOutreachPlan(pipe, outr, { ...S.q, date: writeDay(S.q.date) })   // today's date;
if (plan.error) return [{ json: { ok: false, status: 400, page: JSON.stringify({ done: false, why: plan.error }), cells: [] } }];
const write = !!(CFG.inbox || {}).write && CFG.write_enabled && !CFG.dry_run;
const needCols = plan.append ? Object.keys(plan.append).filter(k => outr.col(k) < 0 && plan.append[k] !== '') : [];
const missing = plan.followup && outr.col('Next Follow-up') < 0 ? ['Next Follow-up'] : [];
if (missing.length) return [{ json: { ok: false, status: 409, page: JSON.stringify({ done: false, why: 'the Outreach table has no Next Follow-up column yet (tools/upgrade_tracker.py adds it); nothing changed' }), cells: [] } }];
const values = plan.append ? [outr.names.map(h => plan.append[h] === undefined ? '' : plan.append[h])] : null;
return [{ json: { ok: true, status: 200, q: S.q, type: plan.type, write, results: plan.results, cells: write ? plan.cells : [], append: write ? values : null,
  planned_append: values, planned: plan.cells.length, dropped: needCols, outreach_rows: outr.rows.length } }];
