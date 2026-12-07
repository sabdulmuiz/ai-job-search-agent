// SET STATUS, step 1 (6 Dec 2026, item 23): GET /webhook/set-status-data?date=YYYY-MM-DD&ids=198,211&status=...&by=you|chat|planner
// &note=...[&park=1][&force=1] with the token in the X-Agent-Token header (never in the link). Called only by
// tools/refresh_notes_server.mjs on this Mac (http://localhost:5681/set-status). The same token as the Run link; anything else is
// refused and nothing is read or written. The status must be on the Status drop-down (set_status.statuses in Config).
//@helpers
const W = (() => { try { return $('Set Status Link').first().json || {}; } catch (e) { return {}; } })();
const q = W.query || {}, tok = String((W.headers || {})['x-agent-token'] || '');
const no = (status, why) => [{ json: { ok: false, status, page: JSON.stringify({ done: false, why }) } }];
const want = lc((CFG.run_link || {}).token_sha256 || '');
if (!want || !tok || sha256(tok) !== want) return no(403, 'link not recognised');
const date = String(q.date || '');
if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + 'T00:00:00Z'))) return no(400, 'date must be YYYY-MM-DD');
const raw = String(q.ids || '').split(',').map(s => s.trim()).filter(Boolean);
const ids = [...new Set(raw.filter(s => /^\d{1,6}$/.test(s)))].slice(0, 40), bad = raw.filter(s => !/^\d{1,6}$/.test(s));
if (!ids.length) return no(400, 'no Pipeline IDs given');
const allowed = ((CFG.set_status || {}).statuses || []);
if (!allowed.some(s => lc(s) === lc(clean(q.status)))) return no(400, `status must be one of: ${allowed.join(', ')}`);
if (!['you', 'chat', 'planner'].includes(lc(clean(q.by)))) return no(400, 'by must be you, chat or planner');
if (!CFG.excel_workbook_id) return no(503, 'no workbook set in Config');
const flag = v => ['1', 'true', 'yes'].includes(lc(clean(v)));
return [{ json: { ok: true, date, ids, bad, status: clean(q.status), by: clean(q.by), note: clean(q.note).slice(0, 200), park: flag(q.park), force: flag(q.force) } }];
