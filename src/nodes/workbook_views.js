// WORKBOOK VIEWS (6 Dec 2026, items 20 and 22): the parts of the tracker that used to be live formulas, written as values once a run,
// after the run's other writes, from the tables as they are now (Views Control, Views Pipeline, Views Outreach, Views Holds):
//  1. As Of: ControlTbl's "As Of" cell gets today's date. The Dashboard and Pipeline formulas count days from it instead of TODAY(),
//     so the workbook does not recalculate every cell on opening (the local links write it too).
//  2. The Dashboard cells that only repeat the latest Runs value (LAST RUN and JOB SOURCES) get this run's values
//     (workbook_views.dashboard_runs).
//  3. LinkedIn Queue: drafts not sent, follow-ups to send, alumni to find and Tier A roles with no contact, as plain values, one
//     row per draft, each link its own HYPERLINK with the address written out (no spills, no colour rules).
//  5. Row format: data rows one line high, wrap text off (row_format).
//  4. Outreach fill: the rows the old Outreach colour rule marked (a role to apply to today, or applied today, and no Date Sent)
//     get a plain fill; rows this run's earlier fill marked and that no longer qualify are cleared (views_state_<live|test>.json).
// Output: one item per Graph request ({ method, path, body, what }); Write Views sends them one at a time. A view whose table or
// sheet is missing is left out with a line in `skipped`. Nothing here writes a value the user typed or a table column.
//@helpers
const V = CFG.workbook_views || {};
const B = $('Build Run Output').first().json || {};
const asOf = xlDate(CFG.today);
const vGet = n => { try { return $(n).first().json || {}; } catch (e) { return {}; } };
const vLetter = n => { let s = ''; n += 1; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
const vIndex = l => l.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
// a table's range reply as rows (empty rows kept, so a row's number is its place in the sheet)
const vTable = R => {
  const values = (R && R.values) || [], m = String((R && R.address) || '').match(/^(.*)!\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?/);
  if (!m || !values.length) return null;
  const sheet = m[1].replace(/^'(.*)'$/, '$1').replace(/''/g, "'"), c0 = vIndex(m[2]), r0 = Number(m[3]);
  const head = values[0].map(h => lc(clean(h)));
  const rows = values.slice(1).map((v, i) => ({ n: r0 + 1 + i, v, get: k => { const c = head.indexOf(lc(k)); return c < 0 ? '' : v[c]; } }));
  return { sheet, c0, r0, head, rows, first: vLetter(c0), last: vLetter(c0 + values[0].length - 1), col: k => head.indexOf(lc(k)) };
};
const sheetPath = (sheet, address) => "worksheets('" + encodeURIComponent(String(sheet).replace(/'/g, "''")) + "')/range(address='" + address + "')";
const reqs = [], skipped = [];
const put = (what, sheet, address, body) => reqs.push({ method: 'PATCH', path: sheetPath(sheet, address), body, what });
const CLOSED = (CFG.closed_statuses || []).map(lc);
const ctl = vTable(vGet('Views Control')), pipe = vTable(vGet('Views Pipeline')), outr = vTable(vGet('Views Outreach')), holds = vTable(vGet('Views Holds'));

// 1. As Of
if ((V.as_of || {}).enabled !== false) {
  const c = ctl ? ctl.col((V.as_of || {}).header || 'As Of') : -1;
  if (c < 0) skipped.push('As Of: ControlTbl has no "' + ((V.as_of || {}).header || 'As Of') + '" column (tools/upgrade_tracker.py adds it)');
  else put('as of', ctl.sheet, vLetter(ctl.c0 + c) + (ctl.r0 + 1), { values: [[asOf]], numberFormat: [[(V.as_of || {}).format || 'd mmm yyyy']] });
}

// 2. The Dashboard's latest-Runs cells, from this run's own Runs row (the latest one)
const D = V.dashboard_runs || {}, run = B.run_row || {};
if (D.enabled !== false && Object.keys(run).length) {
  for (const blk of D.blocks || []) {
    const vals = (blk.cells || []).map(x => {
      if (x && typeof x === 'object' && !Array.isArray(x) && x.cfg) {   // a label with a Config value ({ cfg: 'a.b.c', text, money })
        let v = String(x.cfg).split('.').reduce((o, k) => (o == null ? o : o[k]), CFG);
        if (v == null || v === '') return null;
        if (x.money && Number.isFinite(Number(v))) v = Number(v).toFixed(2);
        return String(x.text || '{v}').replace('{v}', String(v));
      }
      const [col, tpl] = Array.isArray(x) ? x : [x, ''];
      const v = run[col] == null ? '' : run[col];
      if (tpl) return v === '' ? '' : tpl.replace('{v}', String(v));
      return v;
    });
    if (vals.some(v => v === null)) continue;   // a Config value that is missing: the cell is left as it is
    put('dashboard ' + blk.range, D.sheet || 'Dashboard', blk.range, { values: vals.map(v => [v]) });
  }
}

// 3. LinkedIn Queue as values
const Q = V.linkedin_queue || {};
const qRows = Number(Q.rows || 100), qFirst = Number(Q.first_row || 4), qLast = qFirst + qRows - 1;
const txt = v => { const s = clean(unlink(v)); return /^[=+\-@]/.test(s) ? "'" + s : s; };
const link = (url, label) => {
  const u = clean(unlink(url));
  if (!/^https?:\/\//i.test(u)) return u ? txt(u) : '';
  return u.length <= 250 ? `=HYPERLINK("${u.replace(/"/g, '""')}","${label}")` : u;   // HYPERLINK takes at most 255 characters
};
const pById = new Map();
if (pipe) for (const r of pipe.rows) { const id = clean(r.get('ID')); if (id) pById.set(id, r); }
const shown = {};
const section = (key, cols, rows, empty) => {
  const width = cols[1] - cols[0] + 1, out = [];
  shown[key] = { rows: rows.length, written: Math.min(rows.length, qRows) };
  rows.slice(0, qRows).forEach(r => out.push(r.slice(0, width).concat(Array(Math.max(0, width - r.length)).fill(''))));
  if (!rows.length) out.push([empty].concat(Array(width - 1).fill('')));
  while (out.length < qRows) out.push(Array(width).fill(''));
  put('queue ' + key, Q.sheet || 'LinkedIn Queue', `${vLetter(cols[0])}${qFirst}:${vLetter(cols[1])}${qLast}`, { formulas: out });
};
if (Q.enabled !== false) {
  if (!pipe || !outr) skipped.push('LinkedIn Queue: Pipeline or Outreach could not be read');
  else {
    const status = id => clean((pById.get(id) || { get: () => '' }).get('Status'));
    const open = id => !CLOSED.includes(lc(status(id)));
    const noSend = r => /not sending|don't send|don’t send/i.test(String(r.get('Notes') || ''));
    const drafts = outr.rows.filter(r => clean(r.get('LinkedIn Note (draft)')) && !clean(r.get('Date Sent')) && !noSend(r) && open(clean(r.get('Linked Pipeline ID'))))
      .map(r => { const p = pById.get(clean(r.get('Linked Pipeline ID'))) || { get: () => '' };
        return { tier: clean(p.get('Tier')), co: clean(r.get('Company')), row: [clean(p.get('Tier')), txt(r.get('Company')), txt(p.get('Role')), txt(r.get('Name')),
          link(r.get('LinkedIn Profile'), 'Profile'), link(p.get('Job Link'), 'Job'), txt(r.get('LinkedIn Note (draft)')),
          /^inmail/i.test(clean(r.get('Email / InMail (draft)'))) ? 'InMail draft in Outreach' : ''] }; })
      .sort((a, b) => (a.tier || 'Z').localeCompare(b.tier || 'Z') || lc(a.co).localeCompare(lc(b.co))).map(x => x.row);
    section('drafts', [0, 7], drafts, 'Nothing to send');
    const fus = outr.rows.filter(r => clean(r.get('Follow-up (draft)')) && !clean(r.get('Follow-up Sent')) && !noSend(r))
      .map(r => [txt(r.get('Company')), txt(r.get('Name')), link(r.get('LinkedIn Profile'), 'Profile'), r.get('Date Sent') === '' ? '' : r.get('Date Sent'), txt(r.get('Follow-up (draft)'))]);
    section('follow-ups', [9, 13], fus, 'No follow-ups due');
    const alumDays = Number(Q.alumni_days || 14), seen = new Set(), alum = [];
    if (holds) for (const r of holds.rows) {
      const d = Number(r.get('Date'));
      if (lc(r.get('Stage')) !== 'alumni' || !/^no alumni found/i.test(clean(r.get('Reason'))) || !(Math.floor(d) >= asOf - alumDays)) continue;
      const k = lc(coName(r.get('Company')));
      if (seen.has(k)) continue;
      seen.add(k); alum.push([txt(r.get('Company')), txt(r.get('Role')), link(r.get('Job Link'), 'LinkedIn')]);
    }
    else skipped.push('LinkedIn Queue: Holds could not be read (alumni section left empty)');
    section('alumni', [15, 17], alum, 'Nothing to look up');
    const team = { GTM: 'revenue operations', BA: 'analytics', STRAT: 'strategy', PRODUCT: 'product', SALES: 'sales' };
    const find = pipe.rows.filter(r => clean(r.get('Tier')) === 'A' && !clean(r.get('Contact Name')) && clean(r.get('ID')) && !CLOSED.concat('offer').includes(lc(clean(r.get('Status')))))
      .map(r => { const q = (clean(coName(r.get('Company'))) + ' ' + (team[clean(r.get('Track')).toUpperCase()] || '')).trim();
        return [txt(r.get('ID')), txt(r.get('Company')), txt(r.get('Role')), txt(r.get('Market')), link('https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent(q), 'LinkedIn')]; });
    section('find contact', [vIndex('AM'), vIndex('AQ')], find, 'Nobody to find');
    for (const a of Q.clear_cells || []) put('queue helper ' + a, Q.sheet || 'LinkedIn Queue', a, { values: [['']] });   // the old hidden helper spills
  }
}

// 4. Outreach fill (the old colour rule, now a plain fill set each run and cleared the next)
const F = V.outreach_fill || {};
let prevState = {};
try { const b = ($input.first() || {}).binary; if (b && b.data) prevState = JSON.parse((await this.helpers.getBinaryDataBuffer(0, 'data')).toString('utf8')) || {}; } catch (e) { prevState = {}; }
const filled = [];
let fills = 0, clears = 0;
if (F.enabled !== false) {
  if (!pipe || !outr) skipped.push('Outreach fill: Pipeline or Outreach could not be read');
  else {
    const key = r => [clean(r.get('Linked Pipeline ID')), lc(clean(r.get('Name'))), lc(clean(unlink(r.get('LinkedIn Profile'))))].join('|');
    const today = r => {
      const p = pById.get(clean(r.get('Linked Pipeline ID')));
      if (!p || clean(r.get('Date Sent'))) return false;
      const apply = lc(clean(p.get('Status'))) === 'shortlisted' && /^apply today/i.test(clean(p.get('Next Action')));
      const applied = Math.floor(Number(p.get('Applied Date'))) === asOf;
      return apply || applied;
    };
    const before = new Set(((prevState.outreach_fill || {}).keys) || []);
    const range = r => `${outr.first}${r.n}:${outr.last}${r.n}`;
    for (const r of outr.rows) {
      if (!clean(r.get('Linked Pipeline ID'))) continue;
      const k = key(r);
      if (today(r)) { filled.push(k); if (!before.has(k)) { reqs.push({ method: 'PATCH', path: sheetPath(outr.sheet, range(r)) + '/format/fill', body: { color: F.color || '#E2EFDA' }, what: 'outreach fill' }); fills++; } }
      else if (before.has(k)) { reqs.push({ method: 'POST', path: sheetPath(outr.sheet, range(r)) + '/format/fill/clear', body: {}, what: 'outreach clear' }); clears++; }
    }
  }
}
// 5. Row format (6 Dec 2026 eve, item 7): every data row one line high (row_height) and wrap text off, on each table and again on its
//    long text columns, and on the LinkedIn Queue rows; the run's and the links' later writes then leave the height alone
const RF = V.row_format || {};
let formats = 0;
if (RF.enabled !== false) {
  const fmt = { wrapText: false, rowHeight: Number(RF.row_height || 15) };
  const tp = t => "tables('" + encodeURIComponent(t) + "')";
  for (const [t, cols] of Object.entries(RF.tables || {})) {
    reqs.push({ method: 'PATCH', path: tp(t) + '/dataBodyRange/format', body: fmt, what: 'row format ' + t }); formats++;
    // a column by its sheet address, from the table the views step read ("Email / InMail (draft)": Graph refuses a "/" in a column name)
    const T = { OutreachTbl: outr, PipelineTbl: pipe, HoldsTbl: holds }[t];
    if (!T || !T.rows.length) continue;
    const lastN = T.rows[T.rows.length - 1].n;
    for (const c of cols || []) { const i = T.col(c); if (i < 0) { skipped.push(`row format: ${t} has no "${c}" column`); continue; }
      const L = vLetter(T.c0 + i); put('no wrap ' + t + ' ' + c, T.sheet, `${L}${T.r0 + 1}:${L}${lastN}`, { wrapText: false }); formats++; }
  }
  if (RF.queue_range && (V.linkedin_queue || {}).enabled !== false) { put('row format queue', (V.linkedin_queue || {}).sheet || 'LinkedIn Queue', RF.queue_range, fmt); formats++; }
}
const state = { updated: CFG.today, run_id: CFG.run_id, outreach_fill: { keys: filled } };
const summary = { as_of: asOf, requests: reqs.length, fills, clears, formats, queue: shown, skipped };
if (!reqs.length) return [{ json: { method: '', path: '', body: {}, what: 'none', state, summary } }];
return reqs.map((q, i) => ({ json: { ...q, state: i ? undefined : state, summary: i ? undefined : summary } }));
