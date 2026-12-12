// OFFICIAL STATUS (code, 12 Dec 2026): the daily check of the official UK data (tools/uk_official_data.py writes official/status.json in
// files_dir at 07:31): its date, the rules' date, and any change or alert. Build Run Output puts it in the Notes lines and the summary
// email repeats changes. No file, or one older than 3 days, is said so.
//@helpers
let st = null;
try { const b = ($input.first() || {}).binary; if (b && b.data) st = JSON.parse((await this.helpers.getBinaryDataBuffer(0, 'data')).toString('utf8')); } catch (e) { st = null; }
const days = st && st.date ? Math.round((Date.parse(CFG.today + 'T12:00:00Z') - Date.parse(String(st.date).slice(0, 10) + 'T12:00:00Z')) / 864e5) : null;
const alerts = st ? [].concat(st.alerts || []).map(a => clean(typeof a === 'string' ? a : a.text || JSON.stringify(a))).filter(Boolean) : [];
const changes = st ? [].concat(st.changes || []).map(a => clean(typeof a === 'string' ? a : `${a.source || ''}: ${a.what || a.text || 'changed'}`)).filter(Boolean) : [];
if (!st) alerts.push('Official UK data: no daily check found (the 07:31 job did not run)');
else if (days != null && days > 3) alerts.push(`Official UK data: last checked ${st.date} (${days} days ago)`);
return [{ json: { uk_official: { checked: st ? String(st.date || '').slice(0, 10) : '', rules_date: st ? st.rules_date || '' : '', alerts, changes } } }];
