// LOG OUTREACH, step 3 (3 Dec 2026 eve): after the writes and a 5 s settle, reads Pipeline and Outreach again and checks every
// written cell and the new row; answers tools/refresh_notes_server.mjs (JSON).
//@helpers
//@inbox
const M = $('Log Match').first().json || {};
if (!M.ok) return [{ json: { status: M.status || 500, page: M.page || JSON.stringify({ done: false, why: 'log outreach failed' }) } }];
const cells = M.cells || [];
let pb = ibTable(null), ob = ibTable(null);
if (cells.length || M.append) { try { pb = ibTable($('Log Read Pipeline').first().json); } catch (e) {} try { ob = ibTable($('Log Read Outreach').first().json); } catch (e) {} }
const wrong = [];
for (const c of cells) {
  const t = c.sheet === ob.sheet ? ob : pb;
  const m = String(c.address).match(/^([A-Z]+)(\d+)$/); const r = m && t.rows.find(x => x.n === Number(m[2]));
  const name = r && (t.names || []).find(h => t.cell(r, h) === c.address);
  if (!name || String(r.get(name) ?? '') !== String(c.values[0][0])) wrong.push(c.address);
}
let added = '';
if (M.append) {
  const v = M.append[0], obj = Object.fromEntries(ob.names.map((h, i) => [h, v[i]]));
  const hit = ob.rows.filter(o => String(clean(o.get('Linked Pipeline ID'))) === String(obj['Linked Pipeline ID']) && normName(o.get('Name')) === normName(obj['Name'])
    && Number(o.get('Date Sent')) === Number(obj['Date Sent']) && lc(clean(o.get('Type'))) === lc(obj['Type']));
  if (hit.length) added = `Outreach row ${hit[hit.length - 1].n}`; else wrong.push('new Outreach row');
}
return [{ json: { status: 200, page: JSON.stringify({ done: true, q: M.q, type: M.type, write: M.write, results: M.results || [], added, write_errors: wrong, cells: cells.length }) } }];
