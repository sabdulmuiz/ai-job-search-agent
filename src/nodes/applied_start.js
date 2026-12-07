// MARK APPLIED, step 1: GET /webhook/mark-applied-data?date=YYYY-MM-DD&ids=198,211 with the token in the
// X-Agent-Token header (never in the link). Called only by tools/refresh_notes_server.mjs on this Mac
// (http://localhost:5681/mark-applied, opened by the daily-applications skill). The same token as the Run link; anything else is
// refused and nothing is read or written.
//@helpers
const W = (() => { try { return $('Mark Applied Link').first().json || {}; } catch (e) { return {}; } })();
const q = W.query || {}, tok = String((W.headers || {})['x-agent-token'] || '');
const no = (status, why) => [{ json: { ok: false, status, page: JSON.stringify({ done: false, why }) } }];
const want = lc((CFG.run_link || {}).token_sha256 || '');
if (!want || !tok || sha256(tok) !== want) return no(403, 'link not recognised');
const date = String(q.date || '');
if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + 'T00:00:00Z'))) return no(400, 'date must be YYYY-MM-DD');
const raw = String(q.ids || '').split(',').map(s => s.trim()).filter(Boolean);
const ids = [...new Set(raw.filter(s => /^\d{1,6}$/.test(s)))].slice(0, 40), bad = raw.filter(s => !/^\d{1,6}$/.test(s));
if (!ids.length) return no(400, 'no Pipeline IDs given');
if (!CFG.excel_workbook_id) return no(503, 'no workbook set in Config');
return [{ json: { ok: true, date, ids, bad } }];
