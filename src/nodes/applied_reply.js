// MARK APPLIED, step 3 (3 Dec 2026 pm): reads back every written cell from a fresh Pipeline read (Applied Read Back) and answers
// tools/refresh_notes_server.mjs (JSON): a result per Pipeline ID; an ID whose cells did not read back says so.
//@helpers
//@inbox
const M = $('Applied Match').first().json || {};
if (!M.ok) return [{ json: { status: M.status || 500, page: M.page || JSON.stringify({ done: false, why: 'mark applied failed' }) } }];
const cells = M.cells || [];
let back = ibTable(null);
if (cells.length) { try { back = ibTable($('Applied Read Back').first().json); } catch (e) {} }
const wrong = [];
for (const c of cells) {
  const m = String(c.address).match(/^([A-Z]+)(\d+)$/); const r = m && back.rows.find(x => x.n === Number(m[2]));
  if (!r) { wrong.push(c); continue; }
  const name = (back.names || []).find(h => back.cell(r, h) === c.address);
  const got = name ? r.get(name) : undefined;
  if (String(got ?? '') !== String(c.values[0][0])) wrong.push(c);
}
const bad = new Set(wrong.map(c => c.id));
const results = (M.results || []).map(r => bad.has(String(r.id)) ? { ...r, result: r.result + ' (read-back failed: check the tracker)' } : r);
return [{ json: { status: 200, page: JSON.stringify({ done: true, date: M.date, write: M.write, results, write_errors: wrong.map(c => c.address), cells: cells.length }) } }];
