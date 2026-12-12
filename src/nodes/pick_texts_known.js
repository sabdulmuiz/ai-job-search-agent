// which Pipeline rows already have their job text saved (pick_texts.json in files_dir, by Pipeline ID and job link),
// read at the start of the run so the daily picks (Build Run Output) can leave out a row whose text the agent never had.
// No file (first run, tests, dry runs) = ok false: then nothing is left out for that reason.
//@helpers
let store = null;
try { const b = ($input.first() || {}).binary; if (b && b.data) store = JSON.parse((await this.helpers.getBinaryDataBuffer(0, 'data')).toString('utf8')); } catch (e) { store = null; }
if (!store || typeof store !== 'object' || Array.isArray(store)) return [{ json: { ok: false, lens: {}, fails: {} } }];
const lens = {}, fails = {};   // fails: 27 Nov 2026, rows whose re-score failed (date), so they are not read again every day
// texts the posting-text queue brought in (tools/text_queue.mjs: from chrome or browser), by Pipeline ID,
// so the pick re-score can check a UK row that has no label yet from that text
const queued = {}, src_texts = {};   // src_texts (fix b, 12 Dec): job-board roles not in Pipeline yet, by srcQueueKey ('src:glassdoor:<id>')
for (const [k, v] of Object.entries(store)) { if (/^id:src:/.test(k)) { if (v && String(v.jd || '').length >= 300) src_texts[k.slice(3)] = { jd: String(v.jd).slice(0, 20000), from: v.from || '' }; continue; } lens[k] = String((v && v.jd) || '').length; if (v && v.rescore && v.rescore.ok === false) fails[k] = v.rescore.date || v.date || '';
  if (v && /^id:/.test(k) && ['chrome', 'browser', 'queue'].includes(String(v.from || '')) && String(v.jd || '').length >= 300 && !(v.rescore && v.rescore.date)) queued[k.slice(3)] = String(v.jd).slice(0, 20000); }
return [{ json: { ok: true, lens, fails, queued, src_texts } }];
