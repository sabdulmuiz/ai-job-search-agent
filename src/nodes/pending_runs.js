// PENDING RUNS (code, 10 Dec 2026): Runs rows a stopped run kept in pending_runs.jsonl (files_dir) because it made no Graph
// call (the Mac asleep on battery, or Graph too slow). Build Run Output adds each one Runs does not have yet. Lines older than
// 14 days are left out.
//@helpers
let text = '';
try { const b = ($input.first() || {}).binary; if (b && b.data) text = (await this.helpers.getBinaryDataBuffer(0, 'data')).toString('utf8'); } catch (e) { text = ''; }
const rows = [];
for (const l of text.split('\n')) { let r = null; try { r = JSON.parse(l); } catch (e) { r = null; }
  if (r && r.run_id && Number(r.date) >= xlDate(CFG.today) - 14) rows.push(r); }
return [{ json: { pending_runs: rows } }];
