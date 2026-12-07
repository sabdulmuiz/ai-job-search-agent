// AS OF, step 2: ControlTbl's As Of cell, from the table just read (Asof Control). No such column: nothing written.
//@helpers
const R = $input.first().json || {};
const m = String(R.address || '').match(/^(.*)!\$?([A-Z]+)\$?(\d+)/), head = ((R.values || [])[0] || []).map(h => lc(clean(h)));
const c = head.indexOf(lc(((CFG.workbook_views || {}).as_of || {}).header || 'As Of'));
const day = xlDate(CFG.today);
if (!m || c < 0) return [{ json: { address: '', page: JSON.stringify({ done: true, as_of: '', why: 'ControlTbl has no As Of column' }) } }];
const col = m[2].split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) + c;
let s = '', n = col; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
return [{ json: { sheet: m[1].replace(/^'(.*)'$/, '$1').replace(/''/g, "'"), address: s + (Number(m[3]) + 1), values: [[day]], numberFormat: [[((CFG.workbook_views || {}).as_of || {}).format || 'd mmm yyyy']],
  page: JSON.stringify({ done: true, as_of: CFG.today }) } }];
