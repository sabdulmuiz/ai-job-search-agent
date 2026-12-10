// POWER STATE (code, 10 Dec 2026): the Mac's power at the start of the run, before any Graph call. Read Power State reads
// power_state.json from files_dir (tools/catchup/run_awake.sh writes it every minute: pmset -g batt and IOPMrootDomain's System
// Capabilities, where a dark wake has no graphics bit). A file older than run_guard.power_fresh_min minutes says nothing.
// The catch-up's power=asleep (it gave up at 12:00 with no full wake) counts as asleep whatever the file says.
//  asleep: on battery without a full wake. The run guard then makes no Graph call (Read Runs (Graph), Read Control are skipped).
//@helpers
const RG = CFG.run_guard || {};
let p = null;
try { const b = ($input.first() || {}).binary; if (b && b.data) p = JSON.parse((await this.helpers.getBinaryDataBuffer(0, 'data')).toString('utf8')); } catch (e) { p = null; }
const nowMs = Date.now();
const fresh = !!p && Number.isFinite(Number(p.at_ms)) && Math.abs(nowMs - Number(p.at_ms)) <= Number(RG.power_fresh_min || 10) * 60000;
const st = fresh ? p : {};
const source = CFG.power === 'battery' || CFG.power === 'asleep' ? 'on battery' : CFG.power === 'mains' ? 'on mains power' : String(st.source || 'power unknown');
const asleep = CFG.power === 'asleep' || (source === 'on battery' && st.full_wake === false);
return [{ json: { power: { source, battery: st.battery ?? null, full_wake: st.full_wake ?? null, asleep, gave_up: CFG.power === 'asleep',
  file: p ? (fresh ? 'fresh' : 'stale (' + String(p.at || '?').slice(0, 16) + ')') : 'none' } } }];
