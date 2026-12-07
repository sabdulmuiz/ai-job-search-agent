// SET STATUS, step 3 (6 Dec 2026, item 23): reads back every written cell from fresh reads of the three tables and answers
// tools/refresh_notes_server.mjs (JSON): a result per Pipeline ID; an ID whose cells did not read back says so.
//@helpers
//@inbox
const M = $('Status Match').first().json || {};
if (!M.ok) return [{ json: { status: M.status || 500, page: M.page || JSON.stringify({ done: false, why: 'set status failed' }) } }];
const cells = M.cells || [];
const tables = {};
if (cells.length) for (const [k, n] of [['pipeline', 'Status Read Pipeline'], ['outreach', 'Status Read Outreach'], ['targets', 'Status Read Targets']]) {
  try { tables[(M.sheets || {})[k]] = ibTable($(n).first().json); } catch (e) {}
}
const wrong = [];
for (const c of cells) {
  const back = tables[c.sheet], m = String(c.address).match(/^([A-Z]+)(\d+)$/);
  const r = back && m && back.rows.find(x => x.n === Number(m[2]));
  if (!r) { wrong.push(c); continue; }
  const name = (back.names || []).find(h => back.cell(r, h) === c.address);
  if (String((name ? r.get(name) : undefined) ?? '') !== String(c.values[0][0])) wrong.push(c);
}
const bad = new Set(wrong.map(c => c.id));
const results = (M.results || []).map(r => bad.has(String(r.id)) ? { ...r, result: r.result + ' (read-back failed: check the tracker)' } : r);
return [{ json: { status: 200, page: JSON.stringify({ done: true, date: M.date, status: M.set, line: M.line, write: M.write, results, write_errors: wrong.map(c => c.sheet + '!' + c.address), cells: cells.length }) } }];
