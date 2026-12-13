// SOURCES, step 5 (Batch C): saves sources_state.json in files_dir: the counters (JSearch this month, LinkedIn pages today,
// Apify fallbacks and the Indeed turn), each source's recent counts (health) and, on live runs, the alert emails already used
// and the role-first roles not scored today ("waiting": they come back while within freshness_days).
// Dry runs save the counters too: their Apify, JSearch and LinkedIn use is real. Runs after Role Details Done (roles still without text are added to the waiting list there).
//@helpers
const dir = clean((CFG.sponsor_check || {}).files_dir).replace(/\/+$/, '');
let D = {};
try { D = $('Sources Done').first().json || {}; } catch (e) { D = {}; }
if (!dir || !D.state || !(CFG.sources || {}).enabled) return [];
const state = { ...D.state };
if (!CFG.dry_run) {
  let it = {};
  try { it = ($('Role Details Done').first().json || {})._intake || {}; } catch (e) { it = {}; }
  // the roles Intake did not score today first, then (C3) the roles past max_postings, newest first; one copy of each
  const seen = new Set(), keyOf = w => canonUrl(w.link || '') || lc(w.company + '|' + w.title);
  state.waiting = [...((it.role_first || {}).waiting || []), ...(D.overflow || [])]
    .filter(w => { const k = keyOf(w); if (!k || seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, (CFG.sources || {}).waiting_max || 300);
  // the daily report reads the waiting list's size at the end of the run and the roles that aged out
  const st = D.stats || {};
  state.waiting_report = { date: CFG.today, run_id: CFG.run_id, waiting_end: state.waiting.length, aged_out: Number(st.waiting_aged_out || 0), aged_unread: Number(st.waiting_aged_unread || 0) };
}
const out = [{ json: { path: dir + '/sources_state.json' }, binary: { data: { data: Buffer.from(JSON.stringify(state)).toString('base64'), mimeType: 'application/json', fileName: 'sources_state.json' } } }];
// the career-site trial's log, one JSON line per read (private/career_sites_trial_report.mjs reads it)
if (D.career_log) out.push({ json: { path: dir + '/career_sites_trial.jsonl', append: true }, binary: { data: { data: Buffer.from(JSON.stringify({ ...D.career_log, run: CFG.run_id }) + '\n').toString('base64'), mimeType: 'text/plain', fileName: 'career_sites_trial.jsonl' } } });
return out;
