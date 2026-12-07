// AS OF, step 1 (6 Dec 2026, item 22): GET /webhook/as-of-data with the Run link's token in X-Agent-Token. Called by
// tools/refresh_notes_server.mjs after each local link that wrote to the tracker, so the As Of date the Dashboard and Pipeline
// formulas count from is today's even on a day the run has not finished yet. Writes only when inbox.write is on.
//@helpers
const W = (() => { try { return $('As Of Link').first().json || {}; } catch (e) { return {}; } })();
const tok = String((W.headers || {})['x-agent-token'] || '');
const no = (status, why) => [{ json: { ok: false, status, page: JSON.stringify({ done: false, why }) } }];
const want = lc((CFG.run_link || {}).token_sha256 || '');
if (!want || !tok || sha256(tok) !== want) return no(403, 'link not recognised');
if (!CFG.excel_workbook_id) return no(503, 'no workbook set in Config');
if (!(CFG.inbox || {}).write) return [{ json: { ok: false, status: 200, page: JSON.stringify({ done: true, write: false }) } }];
return [{ json: { ok: true } }];
