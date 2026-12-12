// Checks that a Job Search Tracker workbook still fits the agent. Read-only: it never changes a workbook.
//
//   node tools/check_workbook.mjs                        both OneDrive workbooks in private/workbook_ids.json
//   node tools/check_workbook.mjs --workbook <item id>   one OneDrive workbook
//   node tools/check_workbook.mjs --file tracker.xlsx    a local file (for example the template)
//   add --recalc: also recalculate a copy in LibreOffice when it is installed and list formulas that end in an error
//
// OneDrive workbooks are read through Microsoft Graph with your n8n "Microsoft Excel" credential: a temporary
// n8n workflow (deleted when it finishes, tools/n8n_temp.mjs) asks Graph for the file's details and a short-lived download link, and the file is read in
// memory (Graph cannot list drop-down lists, so the file itself is read). The credential id comes from
// --credential <id> or private/credentials.json. Needs n8n (N8N_BIN, default /usr/local/lib/node_modules/n8n/bin/n8n).
//
// Prints PASS or FAIL for: every table and header in sample-data/workbook_schema.json (ControlTbl included);
// headers in row 1 of each agent table; no formulas or merged cells in Target Companies; the file is still
// .xlsx; every drop-down list on a column the agent writes contains the values the agent writes there.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { runTemp } from './n8n_temp.mjs';

// a shared formula moved from one cell to another: relative references shift by the same rows and columns ($ parts stay);
// text in quotes, function names, table references ([...]) and sheet names are left alone
const colName = n => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
const shiftFormula = (fx, from, to) => {
  const [, fc, fr] = from.match(/^([A-Z]+)(\d+)$/), [, tc, tr] = to.match(/^([A-Z]+)(\d+)$/);
  const dc = colNum(tc) - colNum(fc), dr = +tr - +fr;
  return fx.split(/("(?:[^"]|"")*"|\[[^\]]*\])/).map((part, i) => i % 2 ? part : part.replace(/(^|[^A-Za-z0-9_.$])(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Za-z_])/g,
    (m, pre, dcol, col, drow, row) => pre + dcol + (dcol ? col : colName(colNum(col) + dc)) + drow + (drow ? row : +row + dr))).join('');
};

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SCHEMA = JSON.parse(fs.readFileSync(path.join(ROOT, 'sample-data/workbook_schema.json'), 'utf8'));
const AGENT_TABLES = ['pipeline', 'outreach', 'targets', 'holds', 'runs', 'suppression'];

// ---------- the values the agent writes (from Config) ----------
function agentValues() {
  const src = fs.readFileSync(path.join(ROOT, 'src/nodes/config.js'), 'utf8');
  const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
  const C = new Function('$input', '$execution', '$now', '$', src)(one({ mode: 'live' }), { mode: 'test' },
    { toFormat: () => '2026-01-01', toMillis: () => Date.now() }, () => one({}))[0].json;
  const S = C.pipeline_values, T = C.targets, tracks = Object.keys(C.tracks);
  const markets = [...S.markets, 'Other'];
  return {
    pipeline: { 'Status': [S.status, 'Expired', 'Not accepting applications'], 'Track': tracks, 'Market': markets, 'Tier': ['A', 'B'],
      'Source': [...new Set([...S.sources.map(s => s[1]), 'Company site', 'Other'])], 'Visa Sponsored?': ['Yes', 'No', 'Unknown'],
      'CV Version': [S.cv_version.A, ...new Set([...tracks, ...Object.values(C.cv_master_by_title || {}).flatMap(Object.values)])],   // each track's own master (a product analyst writes BA)
      // the UK job code columns (Claude in Excel adds these drop-downs; Graph cannot)
      'UK Skill Level': ['Likely RQF 6', 'Shortage list lane', 'Borderline', 'Likely RQF 3-5'], 'UK Lane': ['Core', 'Professional', 'Finance', 'Shortage list', 'Sales'] },
    outreach: { 'Type': ['Hiring manager', 'Hiring team', 'Recruiter', 'Alumni'], 'Market': markets, 'Channel': ['Email', 'LinkedIn'],
      'Ask Variant': Object.keys(C.ab_test.asks.hiring_manager) },
    // Target Companies: the agent writes a Market only for companies it adds from discovery
    targets: { 'Market': [...new Set(C.discovery.searches.map(x => x.market))], 'Track Fit': [...tracks, 'Multiple'], 'Hires Expats / Sponsors?': ['Yes', 'No', 'Check', 'Verify'],
      'Contact Found?': ['Yes', 'No'], 'Status': [T.first[0], T.after_research] },
    control: { 'Agent': SCHEMA.control.values.Agent },
    _set_statuses: (C.set_status || {}).statuses || []   // item 23: the Set status link's list
  };
}

// ---------- reading an .xlsx (a zip of XML files) ----------
function unzip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip file');
  const n = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  const files = {};
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extra = buf.readUInt16LE(p + 30), comment = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nameLen).toString('utf8');
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.slice(start, start + size);
    files[name] = method === 8 ? zlib.inflateRawSync(data) : data;
    p += 46 + nameLen + extra + comment;
  }
  return files;
}
const ent = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, d) => String.fromCharCode(d)).replace(/&amp;/g, '&');
const attr = (tag, a) => { const m = tag.match(new RegExp('\\b' + a + '="([^"]*)"')); return m ? ent(m[1]) : null; };
const colNum = s => s.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const parseRef = r => { const m = r.replace(/\$/g, '').match(/^([A-Z]+)?(\d+)?(?::([A-Z]+)?(\d+)?)?$/); if (!m) return null;
  return { c1: m[1] ? colNum(m[1]) : 1, r1: m[2] ? +m[2] : 1, c2: m[3] ? colNum(m[3]) : (m[1] && !m[3] && m[4] === undefined && r.includes(':') ? 16384 : (m[1] ? colNum(m[3] || m[1]) : 16384)), r2: m[4] ? +m[4] : (m[2] && !r.includes(':') ? +m[2] : 1048576) }; };

function readWorkbook(buf) {
  const f = unzip(buf);
  const txt = n => (f[n] ? f[n].toString('utf8') : '');
  const shared = [...txt('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => ent([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')));
  const wbx = txt('xl/workbook.xml');
  const rels = Object.fromEntries([...txt('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)].map(m => [attr(m[0], 'Id'), attr(m[0], 'Target')]));
  const names = Object.fromEntries([...wbx.matchAll(/<definedName\b([^>]*)>([^<]*)<\/definedName>/g)].map(m => [attr(m[1], 'name'), ent(m[2])]));
  const sheets = {};
  for (const m of wbx.matchAll(/<sheet\b[^>]*\/>/g)) {
    const name = attr(m[0], 'name'), target = rels[attr(m[0], 'r:id')];
    const file = 'xl/' + target.replace(/^\/?xl\//, '');
    const xml = txt(file);
    const srels = Object.fromEntries([...txt(file.replace(/worksheets\//, 'worksheets/_rels/') + '.rels').matchAll(/<Relationship\b[^>]*>/g)].map(r => [attr(r[0], 'Id'), attr(r[0], 'Target')]));
    const cells = {};
    for (const c of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(c[1], 'r'), t = attr(c[1], 't'), inner = c[2] || '';
      const v = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      const is = (inner.match(/<is>([\s\S]*?)<\/is>/) || [])[1];
      const value = t === 's' ? shared[+v] : t === 'inlineStr' ? ent([...(is || '').matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')) : v != null ? ent(v) : '';
      const ftag = (inner.match(/<f\b[^>]*>/) || [''])[0];
      cells[ref] = { value, formula: /<f\b/.test(inner), fx: /\/>$/.test(ftag) ? '' : ent((inner.match(/<f\b[^>]*>([\s\S]*?)<\/f>/) || [])[1] || ''),
        si: /t="shared"/.test(ftag) ? attr(ftag, 'si') : '' };
    }
    // Excel saves a filled-down formula once ("shared", on its first cell) and leaves the other cells pointing at it:
    // rebuild each one by moving the first cell's relative references
    const master = {};
    for (const [ref, c] of Object.entries(cells)) if (c.si && c.fx) master[c.si] = { ref, fx: c.fx };
    for (const [ref, c] of Object.entries(cells)) if (c.si && !c.fx && master[c.si]) c.fx = shiftFormula(master[c.si].fx, master[c.si].ref, ref);
    const tables = [...xml.matchAll(/<tablePart\b[^>]*\/>/g)].map(tp => {
      const tf = 'xl/' + srels[attr(tp[0], 'r:id')].replace(/^(\.\.\/|\/xl\/)/, '');
      const tx = txt(tf);
      return { name: attr(tx.match(/<table\b[^>]*>/)[0], 'displayName') || attr(tx.match(/<table\b[^>]*>/)[0], 'name'), ref: attr(tx.match(/<table\b[^>]*>/)[0], 'ref'),
        columns: [...tx.matchAll(/<tableColumn\b([^>]*?)(\/>|>([\s\S]*?)<\/tableColumn>)/g)].map(c => ({ name: attr(c[1], 'name'), formula: /calculatedColumnFormula/.test(c[3] || ''), calc: ent(((c[3] || '').match(/<calculatedColumnFormula[^>]*>([\s\S]*?)<\/calculatedColumnFormula>/) || [])[1] || '') })) };
    });
    const dvs = [];
    for (const d of xml.matchAll(/<dataValidation\b([^>]*)>([\s\S]*?)<\/dataValidation>/g)) {
      if (attr(d[1], 'type') !== 'list') continue;
      dvs.push({ sqref: attr(d[1], 'sqref') || ent((d[2].match(/<xm:sqref>([\s\S]*?)<\/xm:sqref>/) || [])[1] || ''),
        formula: ent((d[2].match(/<formula1>(?:<xm:f>)?([\s\S]*?)(?:<\/xm:f>)?<\/formula1>/) || [])[1] || '') });
    }
    for (const d of xml.matchAll(/<x14:dataValidation\b([^>]*)>([\s\S]*?)<\/x14:dataValidation>/g)) {
      if (attr(d[1], 'type') !== 'list') continue;
      dvs.push({ sqref: ent((d[2].match(/<xm:sqref>([\s\S]*?)<\/xm:sqref>/) || [])[1] || ''), formula: ent((d[2].match(/<xm:f>([\s\S]*?)<\/xm:f>/) || [])[1] || '') });
    }
    // the rows the sheet stores (a formatted empty row is stored too) and its colour rules
    const rowNums = [...xml.matchAll(/<row\b[^>]*\br="(\d+)"/g)].map(m => Number(m[1]));
    const cfs = [];
    for (const c of xml.matchAll(/<conditionalFormatting\b([^>]*)>([\s\S]*?)<\/conditionalFormatting>/g))
      cfs.push({ sqref: attr(c[1], 'sqref'), formulas: [...c[2].matchAll(/<formula>([\s\S]*?)<\/formula>/g)].map(f => ent(f[1])) });
    for (const c of xml.matchAll(/<x14:conditionalFormatting\b[^>]*>([\s\S]*?)<\/x14:conditionalFormatting>/g))
      cfs.push({ sqref: ent((c[1].match(/<xm:sqref>([\s\S]*?)<\/xm:sqref>/) || [])[1] || ''), formulas: [...c[1].matchAll(/<xm:f>([\s\S]*?)<\/xm:f>/g)].map(f => ent(f[1])) });
    sheets[name] = { cells, tables, dvs, rowNums, cfs, merged: [...xml.matchAll(/<mergeCell\b[^>]*\/>/g)].map(m => attr(m[0], 'ref')) };
  }
  return { sheets, names, macros: !!f['xl/vbaProject.bin'], ok: !!f['xl/workbook.xml'] };
}

// the items of a list drop-down: "a,b,c", a range (Lists!$A$2:$A$9) or a defined name pointing at one
function listItems(wb, sheetName, formula) {
  let fx = formula.replace(/^=/, '').trim();
  if (/^".*"$/.test(fx)) return fx.slice(1, -1).split(',').map(s => s.trim());
  if (wb.names[fx]) fx = wb.names[fx].replace(/^=/, '');
  const m = fx.match(/^(?:'?((?:[^'!]|'')+)'?!)?(\$?[A-Z]+\$?\d+(?::\$?[A-Z]+\$?\d+)?)$/);
  if (!m) return null;
  const sh = wb.sheets[(m[1] || sheetName).replace(/''/g, "'")];
  const r = parseRef(m[2]);
  if (!sh || !r) return null;
  const out = [];
  for (let row = r.r1; row <= r.r2; row++) for (let col = r.c1; col <= r.c2; col++) {
    let ref = '', n = col; while (n > 0) { ref = String.fromCharCode(65 + ((n - 1) % 26)) + ref; n = Math.floor((n - 1) / 26); }
    const v = (sh.cells[ref + row] || {}).value;
    if (v !== undefined && v !== '') out.push(String(v).trim());
  }
  return out;
}

// ---------- the checks ----------
function check(label, wb, file) {
  let fails = 0;
  const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
  console.log(`\n=== ${label}`);
  ok(/\.xlsx$/i.test(file.name || '') && wb.ok && !wb.macros && (!file.mimeType || /spreadsheetml\.sheet$/.test(file.mimeType)),
    `the file is still .xlsx (${file.name || 'unnamed'})`);
  const values = agentValues();
  const allTables = Object.entries(wb.sheets).flatMap(([s, sh]) => sh.tables.map(t => ({ ...t, sheet: s })));
  for (const [key, spec] of Object.entries(SCHEMA).filter(([k]) => !k.startsWith('_'))) {
    const t = allTables.find(x => x.name === spec.table);
    if (!t) { ok(false, `${spec.table} exists (on ${spec.sheet})`); continue; }
    const want = [...spec.columns, ...spec.agent_columns];
    const have = t.columns.map(c => c.name);
    const missing = want.filter(c => !have.includes(c));
    ok(t.sheet === spec.sheet && !missing.length, `${spec.table} on ${spec.sheet} has every header the agent expects` + (missing.length ? ` (missing: ${missing.join(', ')})` : '') + (t.sheet !== spec.sheet ? ` (found on ${t.sheet})` : ''));
    const r = parseRef(t.ref.split(':')[0]);
    if (AGENT_TABLES.includes(key)) ok(r.r1 === 1, `${spec.table}: the header is in row 1 (table at ${t.ref})`);
    else console.log(`     ${spec.table} is at ${t.sheet}!${t.ref}`);
    const sh = wb.sheets[t.sheet];
    if (key === 'targets') {
      const f = Object.entries(sh.cells).filter(([, c]) => c.formula).map(([ref]) => ref);
      ok(!f.length && !t.columns.some(c => c.formula), 'Target Companies has no formulas' + (f.length ? ` (cells ${f.slice(0, 8).join(', ')}${f.length > 8 ? '...' : ''})` : ''));
      ok(!sh.merged.length, 'Target Companies has no merged cells' + (sh.merged.length ? ` (${sh.merged.slice(0, 8).join(', ')})` : ''));
    }
    // drop-downs on the columns the agent writes: the validation on the first data row, the table's last row and row 2000
    // (where the formatting reaches) must list every value
    const tr = parseRef(t.ref);
    for (const [col, vals] of Object.entries(values[key] || {})) {
      const i = have.indexOf(col);
      if (i < 0) continue;
      const c = tr.c1 + i;
      const rows = [...new Set([tr.r1 + 1, Math.max(tr.r1 + 1, tr.r2), 2000])];
      const dvAt = row => sh.dvs.find(d => d.sqref.split(/\s+/).some(s => { const q = parseRef(s); return q && c >= q.c1 && c <= q.c2 && row >= q.r1 && row <= q.r2; }));
      if (!dvAt(rows[0])) { console.log(`NOTE ${spec.sheet} ${col}: no drop-down (the agent writes ${vals.join(', ')})`); continue; }
      const bad = [];
      for (const row of rows) {
        const dv = dvAt(row);
        if (!dv) { if (row !== 2000) bad.push(`row ${row}: no drop-down`); continue; }   // the template's lists end at its last row
        const items = listItems(wb, t.sheet, dv.formula);
        if (!items) { bad.push(`row ${row}: list could not be read (${dv.formula})`); continue; }
        const lower = new Set(items.map(x => x.toLowerCase()));
        const miss = vals.filter(v => !lower.has(String(v).toLowerCase()));
        if (miss.length) bad.push(`row ${row}: missing ${miss.join(', ')}`);
      }
      ok(!bad.length, `${spec.sheet} ${col}: drop-down has every value the agent writes (rows ${rows.join(', ')})` + (bad.length ? ` (${[...new Set(bad)].join('; ')}; ranges: ${sh.dvs.filter(d => d.sqref.split(/\s+/).some(x => { const q = parseRef(x); return q && c >= q.c1 && c <= q.c2; })).map(d => d.sqref + ' = ' + d.formula).join(' | ').slice(0, 300)})` : ''));
    }
  }
  // what made the desktop app stick. Rows stored below a table (formatted empty rows), colour rules and
  // drop-downs that run past the table, and colour rules that count over whole columns of another sheet.
  for (const s of [...new Set(AGENT_TABLES.map(k => SCHEMA[k].sheet))]) {
    const sh = wb.sheets[s];
    if (!sh || !sh.tables.length) continue;
    const last = Math.max(...sh.tables.map(t => parseRef(t.ref).r2));
    const below = sh.rowNums.filter(n => n > last).length;
    ok(below <= 50, `${s}: at most 50 rows stored below its table (${below} below row ${last})`);
    const past = d => d.sqref.split(/\s+/).some(x => { const q = parseRef(x); return q && q.r2 > last; });
    const cfPast = sh.cfs.filter(past), dvPast = sh.dvs.filter(past);
    ok(!cfPast.length && !dvPast.length, `${s}: no colour rule or drop-down runs past the table (row ${last})` + (cfPast.length || dvPast.length ? ` (${[...cfPast.map(d => 'colour rule ' + d.sqref), ...dvPast.map(d => 'drop-down ' + d.sqref)].join('; ').slice(0, 300)})` : ''));
    const whole = sh.cfs.filter(d => d.formulas.some(f => [...f.matchAll(/(?:'((?:[^']|'')+)'|([A-Za-z_][\w ]*?))!\$?([A-Z]+):\$?([A-Z]+)\b/g)].some(m => (m[1] || m[2]).replace(/''/g, "'") !== s)));
    ok(!whole.length, `${s}: no colour rule counts over whole columns of another sheet` + (whole.length ? ` (${whole.map(d => d.sqref + ': ' + d.formulas[0].slice(0, 60)).join('; ')})` : ''));
  }
  // item 23: the Set status link's list is the workbook's own Status drop-down, so the two never drift
  { const pt = allTables.find(x => x.name === SCHEMA.pipeline.table);
    if (pt && (values._set_statuses || []).length) { const tr2 = parseRef(pt.ref), ci = tr2.c1 + pt.columns.findIndex(c => c.name === 'Status'), sh = wb.sheets[pt.sheet];
      const dv = sh.dvs.find(d => d.sqref.split(/\s+/).some(x => { const q = parseRef(x); return q && ci >= q.c1 && ci <= q.c2 && tr2.r1 + 1 >= q.r1 && tr2.r1 + 1 <= q.r2; }));
      const items = dv ? listItems(wb, pt.sheet, dv.formula) : null, want = values._set_statuses || [];
      ok(!!items && items.length === want.length && want.every(v => items.some(x => x.toLowerCase() === v.toLowerCase())), `Pipeline Status drop-down = the Set status link's list (Config set_status.statuses)` + (items ? (items.length === want.length && want.every(v => items.includes(v)) ? '' : ` (drop-down: ${items.join(', ')})`) : ' (no drop-down)')); } }
  // LinkedIn Queue (6 Dec 2026, item 22): values the run writes each morning, one row per draft; no formula below the headings,
  // no hidden helper spill and no colour rule
  const q = wb.sheets['LinkedIn Queue'];
  if (q) {
    const fx = Object.entries(q.cells).filter(([ref, c]) => c.formula && Number(ref.replace(/^[A-Z]+/, '')) >= 4 && !/^HYPERLINK\("https?:/i.test(c.fx)).map(([ref]) => ref);
    ok(!fx.length && !q.cfs.length, 'LinkedIn Queue: values only below the headings (links as HYPERLINK with the address written out), no colour rules'
      + (fx.length ? ` (formulas: ${fx.slice(0, 5).join(', ')}${fx.length > 5 ? ', ...' : ''})` : '') + (q.cfs.length ? ` (colour rules: ${q.cfs.map(c => c.sqref).join(', ')})` : ''));
  }
  // item 22: no TODAY() anywhere (formulas count from ControlTbl[As Of]); ControlTbl has the As Of column
  { const today = [];
    for (const [name, sh] of Object.entries(wb.sheets)) for (const [ref, c] of Object.entries(sh.cells)) if (/TODAY\(\)/i.test(c.fx || '')) today.push(`${name}!${ref}`);
    for (const t of allTables) for (const c of t.columns) if (/TODAY\(\)/i.test(c.calc || '')) today.push(`${t.name}[${c.name}]`);
    ok(!today.length, 'no TODAY() in any formula (they count from ControlTbl[As Of])' + (today.length ? ` (${today.slice(0, 6).join(', ')}${today.length > 6 ? ', ...' : ''})` : '')); }
  return fails;
}

// ---------- Graph through a temporary n8n workflow ----------
function graphFiles(itemIds, credId) {
  const WF = 'tmpCheckWorkbook1';
  const nodes = [{ id: 's', name: 'Start', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, position: [0, 0], parameters: {} }];
  const connections = {};
  let prev = 'Start';
  itemIds.forEach((id, i) => {
    const name = 'Item ' + i;
    nodes.push({ id: 'n' + i, name, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position: [200 * (i + 1), 0], executeOnce: true,
      alwaysOutputData: true, onError: 'continueRegularOutput', parameters: { method: 'GET',
        url: `https://graph.microsoft.com/v1.0/me/drive/items/${encodeURIComponent(id)}`,
        authentication: 'predefinedCredentialType', nodeCredentialType: 'microsoftExcelOAuth2Api', options: {} },
      credentials: { microsoftExcelOAuth2Api: { id: credId, name: 'Microsoft Excel' } } });
    connections[prev] = { main: [[{ node: name, type: 'main', index: 0 }]] };
    prev = name;
  });
  const rd = runTemp({ id: WF, name: 'TEMP check workbook (read-only, safe to delete)', active: false, settings: {}, nodes, connections });   // deleted afterwards
  return itemIds.map((id, i) => { const r = (rd.runData['Item ' + i] || [])[0]; const it = r && r.data && r.data.main[0][0]; return it ? it.json : { error: 'no reply' }; });
}

// A real recalculation (7 Dec 2026, Part E): when LibreOffice is installed (SOFFICE, the macOS app, or soffice on PATH), a copy of
// the workbook is opened headless with a throwaway profile set to recalculate every formula on load, saved again, and every
// formula that now ends in an error (#REF!, #NAME?, #VALUE!, #N/A, #NULL!, #NUM!) is listed. Without LibreOffice the check says so
// and the other checks stand (Excel's own saved values, read through Graph, stay the comparison).
import { execFileSync as _exec } from 'node:child_process';
const sofficePath = () => [process.env.SOFFICE, '/Applications/LibreOffice.app/Contents/MacOS/soffice',
  (() => { try { return _exec('sh', ['-c', 'command -v soffice'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } })()].find(x => x && fs.existsSync(x)) || '';
const RECALC_ERR = /^#(REF!|NAME\?|VALUE!|N\/A|NULL!|NUM!)/;
function recalcCheck(label, buf) {
  const bin = sofficePath();
  if (!bin) { console.log(`INFO ${label}: LibreOffice not installed, no recalculation (Excel's saved values stand)`); return 0; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lo_recalc_')), prof = path.join(dir, 'profile', 'user'), out = path.join(dir, 'out');
  fs.mkdirSync(prof, { recursive: true }); fs.mkdirSync(out);
  fs.writeFileSync(path.join(prof, 'registrymodifications.xcu'), '<?xml version="1.0" encoding="UTF-8"?>\n<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n'
    + '<item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="OOXMLRecalcMode" oor:op="fuse"><value>0</value></prop></item>\n'
    + '<item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="ODFRecalcMode" oor:op="fuse"><value>0</value></prop></item>\n</oor:items>\n');
  const src = path.join(dir, 'in.xlsx'); fs.writeFileSync(src, buf);
  try {
    _exec(bin, ['-env:UserInstallation=file://' + path.join(dir, 'profile'), '--headless', '--norestore', '--convert-to', 'xlsx:Calc MS Excel 2007 XML', '--outdir', out, src], { stdio: 'ignore', timeout: 180000 });
    const wb = readWorkbook(fs.readFileSync(path.join(out, 'in.xlsx')));
    const bad = Object.entries(wb.sheets).flatMap(([n, sh]) => Object.entries(sh.cells).filter(([, c]) => c.formula && RECALC_ERR.test(String(c.value))).map(([r, c]) => `${n}!${r} ${c.value}`));
    const before = readWorkbook(buf), num = v => (v === '' || v == null || isNaN(Number(v)) ? String(v ?? '') : String(Math.round(Number(v) * 1e6) / 1e6));
    let nf = 0, saved = 0, diff = 0; const changed = [];
    for (const [n, sh] of Object.entries(wb.sheets)) for (const [r, c] of Object.entries(sh.cells)) if (c.formula) {
      nf++; const o = ((before.sheets[n] || {}).cells || {})[r]; if (o && o.value !== '' && o.value != null) { saved++; if (num(o.value) !== num(c.value)) { diff++; changed.push(`${n}!${r} ${o.value} -> ${c.value}`); } } }
    console.log(`${bad.length ? 'FAIL' : 'PASS'} ${label}: recalculated in LibreOffice, ${nf} formulas (${saved} with a saved value, ${diff} of those changed), ${bad.length} formulas in error${bad.length ? ': ' + bad.slice(0, 12).join(', ') + (bad.length > 12 ? ' ...' : '') : ''}`);
    if (changed.length) console.log(`INFO ${label}: changed on recalculation (Excel's saved value -> LibreOffice): ${changed.slice(0, 12).join('; ')}${changed.length > 12 ? ' ...' : ''}`);
    return bad.length ? 1 : 0;
  } catch (e) { console.log(`INFO ${label}: LibreOffice recalculation did not run (${String(e.message).slice(0, 120)}); Excel's saved values stand`); return 0; }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

async function main() {
  const args = process.argv.slice(2);
  const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  let fails = 0;
  if (opt('--file')) {
    const p = opt('--file');
    fails += check(p, readWorkbook(fs.readFileSync(p)), { name: path.basename(p) });
    if (args.includes('--recalc')) fails += recalcCheck(path.basename(p), fs.readFileSync(p));
  } else {
    const priv = f => path.join(ROOT, 'private', f);
    const ids = opt('--workbook') ? { workbook: opt('--workbook') } : (() => { const j = JSON.parse(fs.readFileSync(priv('workbook_ids.json'), 'utf8')); return { 'your workbook': j.agent, 'TEST workbook': j.test }; })();
    const cred = opt('--credential') || (fs.existsSync(priv('credentials.json')) ? (JSON.parse(fs.readFileSync(priv('credentials.json'), 'utf8')).microsoft || {}).id : null);
    if (!cred) { console.error('Give --credential <the id of your n8n Microsoft Excel credential>.'); process.exit(2); }
    const items = graphFiles(Object.values(ids), cred);
    for (const [k, item] of Object.entries(ids).map(([k], i) => [k, items[i]])) {
      const url = item['@microsoft.graph.downloadUrl'];
      if (!url) { console.log(`\n=== ${k}\nFAIL could not read the file through Graph: ${JSON.stringify(item.error || item).slice(0, 200)}`); fails++; continue; }
      const res = await fetch(url);
      if (!res.ok) { console.log(`\n=== ${k}\nFAIL download failed (${res.status})`); fails++; continue; }
      const buf = Buffer.from(await res.arrayBuffer());
      fails += check(`${k}: ${item.name}`, readWorkbook(buf), { name: item.name, mimeType: (item.file || {}).mimeType });
      if (args.includes('--recalc')) fails += recalcCheck(`${k}: ${item.name}`, buf);
    }
  }
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
}
main();
