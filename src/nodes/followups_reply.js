// FOLLOW-UPS DUE, step 2 (3 Dec 2026 eve): A) Outreach follow-ups due by the date, B) applied roles with no outreach yet
// (followupsPlan in _inbox.js). Read only: nothing is written. The LinkedIn Queue's follow-up rows are formulas over Outreach,
// so section A covers them.
//@helpers
//@inbox
const S = $('Followups Start').first().json || {};
let pipe = ibTable(null), outr = ibTable(null);
try { pipe = ibTable($('Followups Pipeline').first().json); } catch (e) {}
try { outr = ibTable($('Followups Outreach').first().json); } catch (e) {}
if (!pipe.rows.length || !outr.rows.length) return [{ json: { status: 502, page: JSON.stringify({ done: false, why: 'could not read Pipeline and Outreach' }) } }];
// company_li.json (Followups Company LI, read just before) gives company LinkedIn slugs and job locations
let li = {};
try { const b = ($input.first() || {}).binary; if (b && b.data) li = JSON.parse((await this.helpers.getBinaryDataBuffer(0, 'data')).toString('utf8')) || {}; } catch (e) { li = {}; }
const plan = followupsPlan(pipe, outr, S.date, li);
return [{ json: { status: 200, page: JSON.stringify({ done: true, date: S.date, due: plan.due, none: plan.none, pending: plan.pending }) } }];
