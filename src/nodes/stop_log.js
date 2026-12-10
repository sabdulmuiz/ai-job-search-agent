// STOP LOG (code, 2 Dec 2026, A1): a run the guard stopped (mode "stopped") appends one line to guard_log.txt in the
// agent's files folder, saying whether its Runs row was written. The daily review reads this file, so a stop shows
// even when the workbook could not be reached. Paused rows and runs that go ahead write nothing here.
//@helpers
const g = $('Control Done').first().json;
const row = g.paused_run_row;
if (!row || row.mode !== 'stopped') return [];
const dir = String(((CFG.sponsor_check || {}).files_dir) || '').replace(/\/+$/, '');
if (!dir) return [];
// a stop with no Graph calls (asleep, slow Graph) keeps its Runs row in pending_runs.jsonl; the next run's Build
// Run Output adds it to Runs (unless Runs already has that run_id).
const r = g.no_graph ? { error: 'kept for the next run (no Graph calls while asleep or slow)' } : (() => { try { return $('Add Paused Run').first().json || {}; } catch (e) { return { error: 'not run' }; } })();
const failed = !!r.error;
const why = failed ? String((r.error && (r.error.message || r.error)) || 'no reply').slice(0, 160) : '';
const line = `${CFG.started || CFG.today}\t${row.run_id}\tstopped\t${g.trigger}\t${row.note}\tRuns row ${failed ? 'NOT written (' + why + ')' : 'written'}\n`;
const file = (name, text) => ({ json: { path: dir + '/' + name, line: text }, binary: { data: { data: Buffer.from(text).toString('base64'), mimeType: 'text/plain', fileName: name } } });
return [file('guard_log.txt', line), ...(g.no_graph ? [file('pending_runs.jsonl', JSON.stringify(row) + '\n')] : [])];
