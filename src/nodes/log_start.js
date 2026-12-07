// LOG OUTREACH, step 1: GET /webhook/log-outreach-data?date=&pid=&type=&name=&title=&profile=&sent_as=&row=&note=
// with the token in the X-Agent-Token header. Called only by tools/refresh_notes_server.mjs (http://localhost:5681/log-outreach).
//@helpers
const W = (() => { try { return $('Log Outreach Link').first().json || {}; } catch (e) { return {}; } })();
const q = W.query || {}, tok = String((W.headers || {})['x-agent-token'] || '');
const no = (status, why) => [{ json: { ok: false, status, page: JSON.stringify({ done: false, why }) } }];
const want = lc((CFG.run_link || {}).token_sha256 || '');
if (!want || !tok || sha256(tok) !== want) return no(403, 'link not recognised');
const date = String(q.date || '');
if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + 'T00:00:00Z'))) return no(400, 'date must be YYYY-MM-DD');
if (!/^\d{1,6}$/.test(String(q.pid || ''))) return no(400, 'pid must be a Linked Pipeline ID');
if (q.row && !/^\d{1,6}$/.test(String(q.row))) return no(400, 'row must be an Outreach sheet row number');
const profile = clean(q.profile || '');
if (profile && !/^https?:\/\/([a-z]{2,3}\.|www\.)?linkedin\.com\/in\/[^\s]+$/i.test(profile)) return no(400, 'profile must be a LinkedIn profile link');
if (!CFG.excel_workbook_id) return no(503, 'no workbook set in Config');
const cut = (v, n) => clean(v || '').slice(0, n);
return [{ json: { ok: true, q: { date, pid: String(q.pid), type: cut(q.type, 30), name: cut(q.name, 80), title: cut(q.title, 120), profile, sent_as: cut(q.sent_as, 20), row: cut(q.row, 6), note: cut(q.note, 200) } } }];
