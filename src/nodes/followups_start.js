// FOLLOW-UPS DUE, step 1: GET /webhook/followups-due-data?date=YYYY-MM-DD with the token in the
// X-Agent-Token header. Called only by tools/refresh_notes_server.mjs on this Mac (http://localhost:5681/followups-due). Read only.
//@helpers
const W = (() => { try { return $('Followups Due Link').first().json || {}; } catch (e) { return {}; } })();
const q = W.query || {}, tok = String((W.headers || {})['x-agent-token'] || '');
const no = (status, why) => [{ json: { ok: false, status, page: JSON.stringify({ done: false, why }) } }];
const want = lc((CFG.run_link || {}).token_sha256 || '');
if (!want || !tok || sha256(tok) !== want) return no(403, 'link not recognised');
const date = String(q.date || '');
if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + 'T00:00:00Z'))) return no(400, 'date must be YYYY-MM-DD');
if (!CFG.excel_workbook_id) return no(503, 'no workbook set in Config');
return [{ json: { ok: true, date } }];
