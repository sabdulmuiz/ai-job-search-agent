// the Runs table, read through Graph with a time limit (Read Runs (Graph)), as rows keyed by column,
// like the Excel node's table rows (raw values: dates are Excel day numbers). If it could not be read, one item { read_failed }.
// wall clock. A node's timer pauses while the Mac sleeps (10 Dec: 8 to 75 minutes a Graph step), so the real time
// since the run's start (Date.now() against CFG.started_ms) is compared with run_guard.wall_limits_min.read_runs. Over it, a
// scheduled, catch-up or backlog run stops: one item { read_failed, slow, minutes } and Read Control is skipped.
//@helpers
const j = ($input.first() || {}).json || {};
const lim = Number((((CFG.run_guard || {}).wall_limits_min) || {}).read_runs || 0);
const mins = CFG.started_ms ? (Date.now() - Number(CFG.started_ms)) / 60000 : 0;
if (lim && mins > lim && !['button', 'editor', 'pause'].includes(CFG.trigger) && !CFG.dry_run)
  return [{ json: { read_failed: true, slow: 'read_runs', minutes: Math.round(mins), why: `Read Runs (Graph) took until ${Math.round(mins)} min after the start (limit ${lim})` } }];
const vals = Array.isArray(j.values) ? j.values : null;
if (!vals || !vals.length) return [{ json: { read_failed: true, why: clean((j.error && (j.error.message || j.error)) || 'no reply').slice(0, 120) } }];
const head = vals[0].map(h => String(h));
const rows = vals.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] === undefined ? '' : r[i]])));
return rows.length ? rows.map(r => ({ json: r })) : [{ json: {} }];
