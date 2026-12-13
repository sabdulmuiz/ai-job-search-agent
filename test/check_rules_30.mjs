// Checks the 10 Dec 2026 build request (sleep fixes and the rest) outside n8n, on made-up companies and people.
// Usage: node test/check_rules_30.mjs
import fs from 'node:fs';
import crypto from 'node:crypto';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-10T02:43:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const items = arr => ({ first: () => ({ json: arr[0] }), all: () => arr.map(j => ({ json: j })) });
const $now = { toFormat: () => '2026-12-10', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
C.started_ms = NOW; C.today = '2026-12-10'; C.started = '2026-12-10 07:43';
const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const withHelpers = f => read(f).replace('//@helpers\n', () => read('_helpers.js')).replace('//@sources\n', () => read('_sources.js'));
// run a Code node with a fixed clock (Date.now) and given node outputs
const runNode = async (file, nodes, { now = NOW, input = [{}], binary = null, self = {} } = {}) => {
  const $ = n => { if (!(n in nodes)) throw new Error('no node ' + n); return items(nodes[n]); };
  const RealDate = Date; class FakeDate extends RealDate { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } }
  const inp = { first: () => ({ json: input[0], binary }), all: () => input.map(j => ({ json: j })) };
  return (await new AsyncFn('$', '$input', '$execution', 'Date', 'Buffer', withHelpers(file)).call(self, $, inp, { id: '900' }, FakeDate, Buffer)).map(i => i.json);
};

// ---- 1. scheduled runs stop cleanly on battery or a slow Graph (wall clock, not timers) ----
const TOKEN = 'tok-1210';
const cfg = (o = {}) => ({ ...C, trigger: 'schedule', dry_run: false, link_token: TOKEN, run_link: { token_sha256: crypto.createHash('sha256').update(TOKEN).digest('hex') }, ...o });
const CTL = { address: 'Dashboard!G2:M3', values: [['Agent', 'Paused Until', 'Changed', 'Changed By', 'Market Focus', 'Daily Applications Target', 'As Of'], ['On', '', 46360, 'setup', 'All markets', 15, 46365]] };
// a faked slow Graph: Read Runs's reply comes back 47 minutes after the start
let rr = await runNode('read_runs.js', { Config: [cfg()] }, { now: NOW + 47 * 60000, input: [{ values: [['run_id', 'date', 'mode'], ['x-live', 46364.3, 'live']] }] });
ok(rr[0].read_failed && rr[0].slow === 'read_runs' && rr[0].minutes === 47, `Read Runs 47 min after the start (limit ${C.run_guard.wall_limits_min.read_runs}): slow, whatever the timer said`);
const fast = await runNode('read_runs.js', { Config: [cfg()] }, { now: NOW + 60000, input: [{ values: [['run_id', 'date', 'mode'], ['x-live', 46364.3, 'live']] }] });
ok(fast.length === 1 && fast[0].mode === 'live', 'Read Runs 1 min after the start: rows as before');
const btn = await runNode('read_runs.js', { Config: [cfg({ trigger: 'button' })] }, { now: NOW + 47 * 60000, input: [{ values: [['run_id'], ['x']] }] });
ok(!btn[0].read_failed, 'the Run button is never stopped by the wall clock');
const power = async (state, o = {}) => (await runNode('power_state.js', { Config: [cfg(o)] }, { binary: state ? { data: { data: 'x' } } : null,
  self: { helpers: { getBinaryDataBuffer: async () => Buffer.from(JSON.stringify(state)) } } }))[0];
const asleepFile = { at: '2026-12-10T02:42:00Z', at_ms: NOW - 60000, source: 'on battery', battery: 25, capabilities: 9, full_wake: false };
let pw = await power(asleepFile);
ok(pw.power.asleep && pw.power.source === 'on battery' && pw.power.battery === 25, 'power_state.json on battery with no graphics bit (dark wake): asleep');
pw = await power({ ...asleepFile, full_wake: true, capabilities: 15 });
ok(!pw.power.asleep, 'on battery after a full wake: not asleep');
pw = await power({ ...asleepFile, at_ms: NOW - 40 * 60000 });
ok(!pw.power.asleep && /stale/.test(pw.power.file), 'a file 40 minutes old says nothing');
pw = await power(null, { power: 'asleep' });
ok(pw.power.asleep && pw.power.gave_up, 'the catch-up giving up at 12:00 (power=asleep) is asleep');
const guard = async (o, nodes, now = NOW) => (await runNode('run_guard.js', { Config: [cfg(o)], 'Read Control': [CTL], 'n8n API: Running Runs': [{ data: [] }], ...nodes }, { now }))[0];
let g = await guard({}, { 'Power State': [await power(asleepFile)] });
ok(!g.go && g.guard === 'asleep' && g.stopped_row && g.no_graph && !g.stop_email && /catch-up starts the run/.test(g.why), 'schedule on battery without a full wake: no Graph call, hands over to the catch-up (no email)');
g = await guard({ trigger: 'catchup', power: 'asleep' }, { 'Power State': [await power(null, { power: 'asleep' })] });
ok(!g.go && g.guard === 'asleep' && g.no_graph && g.stop_email && /never fully woke by 12:00/.test(g.why), 'catch-up gave up at 12:00: Runs row "battery / asleep" and the failure email');
g = await guard({}, { 'Power State': [{ power: { source: 'on battery', asleep: false, battery: 31 } }], 'Read Runs': [rr[0]] }, NOW + 47 * 60000);
ok(!g.go && g.guard === 'asleep' && g.stop_email && g.no_graph && /^battery \/ asleep: Read Runs \(Graph\) was still going 47 min .*47 min lost/.test(g.why), `slow Read Runs on battery: "${g.why}"`);
g = await guard({}, { 'Power State': [{ power: { source: 'on mains power', asleep: false } }], 'Read Runs': [{ run_id: 'x', date: 46363, mode: 'live' }] }, NOW + 12 * 60000);
ok(!g.go && g.guard === 'slowgraph' && /^slow Graph: Read Control was still going 12 min/.test(g.why) && g.stop_email, `slow Read Control on mains: "${g.why}"`);
g = await guard({}, { 'Power State': [{ power: { source: 'on mains power', asleep: false } }], 'Read Runs': [{ run_id: 'x', date: 46363, mode: 'live' }] }, NOW + 2 * 60000);
ok(g.go, 'on mains, Graph in time: the run goes ahead');
g = await guard({ trigger: 'button' }, { 'Power State': [await power(asleepFile)], 'Read Runs': [{}] }, NOW + 47 * 60000);
ok(g.go, 'the Run button goes ahead');
g = await guard({ trigger: 'backlog' }, { 'Power State': [{ power: { source: 'on mains power' } }], 'Read Runs': [rr[0]] }, NOW + 47 * 60000);
ok(!g.go && g.guard === 'slowgraph' && !g.stop_email, 'backlog run: stops, no failure email');
g = await guard({ trigger: 'catchup' }, { 'Power State': [{ power: {} }], 'Read Runs': [{ run_id: 'x', date: 46363, mode: 'live' }], 'n8n API: Running Runs': [{ data: [{ id: '880', mode: 'error' }] }] }, NOW + 60000);
ok(g.go, 'an earlier error-mail execution (mode "error") does not block the catch-up');
// Control Done: the Runs row, mode "stopped", the reason as the note; Stop Log keeps it for the next run
g = await guard({}, { 'Power State': [{ power: { source: 'on battery', asleep: false, battery: 31 } }], 'Read Runs': [rr[0]] }, NOW + 47 * 60000);
const cd = (await runNode('control_done.js', { Config: [cfg({ run_id: '20261210T0743-live' })], 'Run Guard': [g] }))[0];
ok(cd.paused_run_row && cd.paused_run_row.mode === 'stopped' && /^battery \/ asleep: .*47 min lost/.test(cd.paused_run_row.note) && cd.paused_run_row.run_id === '20261210T0743-stopped', `Runs row: mode stopped, note "${cd.paused_run_row.note}"`);
const sl = await runNode('stop_log.js', { Config: [cfg({ run_id: '20261210T0743-live', sponsor_check: { files_dir: '/tmp/agent' } })], 'Control Done': [cd] });
ok(sl.length === 2 && sl[1].path === '/tmp/agent/pending_runs.jsonl' && JSON.parse(sl[1].line).run_id === '20261210T0743-stopped' && /kept for the next run/.test(sl[0].line), 'Stop Log: guard_log line, and the Runs row kept in pending_runs.jsonl (no Graph call)');
const pr = await runNode('pending_runs.js', { Config: [cfg()] }, { binary: { data: { data: 'x' } }, self: { helpers: { getBinaryDataBuffer: async () => Buffer.from(sl[1].line + '{"run_id":"old","date":46000}\nnot json\n') } } });
ok(pr[0].pending_runs.length === 1 && pr[0].pending_runs[0].run_id === '20261210T0743-stopped', 'Pending Runs: the kept row comes back; old and broken lines are left out');
ok(/safe\('Pending Runs'/.test(read('build_run_output.js')), 'Build Run Output adds pending rows Runs does not have');
// the failure email names the reason in plain words
const mail = (await runNode('summary_build.js', { 'Failure Config': [{ ...cfg(), summary_email: { enabled: true, to: 'me@example.com' } }],
  'On Error': [{ execution: { id: '1882', lastNodeExecuted: 'Stop Notice', error: { message: 'Stopped cleanly: ' + cd.why } } }] }))[0];
ok(/the run stopped \(battery \/ asleep\)/.test(mail.message.subject) && /asleep on battery/.test(mail.message.body.content) && /47 min lost/.test(mail.message.body.content), `failure email: "${mail.message.subject}"`);
const wf = JSON.parse(fs.readFileSync(new URL('../workflow/job_search_agent.json', import.meta.url), 'utf8'));
const conn = (a, i = 0) => ((wf.connections[a] || {}).main || [])[i] || [];
ok(conn('Awake?', 1).some(c => c.node === 'Run Guard') && conn('Runs In Time?', 1).some(c => c.node === 'Run Guard') && conn('Graph Row?', 1).some(c => c.node === 'Stop Log')
  && conn('Stop Email?', 0).some(c => c.node === 'Stop Notice'), 'workflow: asleep skips both Graph reads, a slow Runs read skips Read Control, no Graph row, Stop Notice sends the failure email');

// ---- 3. backlog run one more week ----
// the job script keeps no date of its own; the run guard reads backlog_run.until from Config (check_rules_31)
ok(C.backlog_run.until < '2026-12-14' && !/2026-12-1\d/.test(fs.readFileSync(new URL('../tools/catchup/backlog_run.sh', import.meta.url), 'utf8')), 'backlog_run.until is past (backlog run off since 14 Dec); the job script has no date of its own');

// ---- 8b. client placements: FDM-style still caught, the big consultancies never ----
const HP = new Function('$', read('_helpers.js') + '\nreturn { clientPlacement, otherEmployer, consultingSkip, placementExempt };')(n => { if (n === 'Config') return one(C); throw new Error('x'); });
ok(!!HP.clientPlacement('Graduates are placed with one of our clients for a minimum of two years after training.', 'Brightpath Academy'), '8b: an FDM-style "placed with one of our clients" posting is still a placement');
ok(HP.clientPlacement('You will be client-facing, work with our clients at client sites and at the client site in Leeds.', 'Accenture') === '', '8b: an Accenture consulting posting with client work is not a placement');
ok(HP.clientPlacement('As part of EY-Parthenon you will join a leading bank\'s transformation team at the client site.', 'EY-Parthenon') === '' && HP.clientPlacement('Work with our clients on site.', 'EY') === '', '8b: EY and EY-Parthenon postings pass');
ok(HP.otherEmployer('Accenture', 'Northbank is a global bank. You will help Northbank with its data. Northbank is a client-facing ...') === '', '8b: a consultancy naming its client is not "another employer"');
ok(HP.placementExempt('PwC Middle East') && HP.placementExempt('Deloitte LLP') && !HP.placementExempt('Brightpath Academy') && !HP.placementExempt('EYEcare Ltd'), '8b: the exempt list matches a firm with words after it, not a longer word');
ok(HP.consultingSkip('SAP Consultant', 'Consulting') && HP.consultingSkip('GRC Analyst', 'Consulting'), '8b: the SAP/SOC/GRC consulting rule is unchanged');
ok(HP.clientPlacement('Work with our clients and be client-facing every day.', 'Harbourline Advisory') === '', '8b: "work with our clients" and "client-facing" alone are never a placement');

// ---- 8c. the career-site trial: parse, plan (start on Mon/Wed/Fri, read a finished run, budget and max charge) ----
const HS = new Function('$', read('_helpers.js') + '\n' + read('_sources.js') + '\nreturn { srcCareerSite, SRC_LABELS };')(n => { if (n === 'Config') return one(C); throw new Error('x'); });
const sample = JSON.parse(fs.readFileSync(new URL('./fixtures/career_sites_sample.json', import.meta.url), 'utf8'));
const cands = sample.map(HS.srcCareerSite);
ok(cands[0] && cands[0].market === 'UK' && cands[0].company === 'Brightfold Analytics' && cands[0].date_trusted && /greenhouse/.test(cands[0].date_source) && /38,000/.test(cands[0].salary) && cands[0].description.length > 300,
  '8c: a Greenhouse item reads as a UK role with its posting date, pay and text');
ok(cands[1] && cands[1].company === 'quayline-logistics' && !cands[1].date_trusted && /GBP 35000 - 40000 per year/.test(cands[1].salary) && /Gather requirements/.test(cands[1].description),
  '8c: no organisation: the company comes from the domain; an approximate date is not trusted; a salary object reads as pay');
ok(cands[2] === null && cands[3] === null, '8c: an item with no title or no link is dropped');
ok(HS.SRC_LABELS.career_sites === 'Career sites (trial)', '8c: Found By "Career sites (trial)"');
const CS = C.sources.apify.career_sites;
ok(CS.max_charge_usd === 0.3 && CS.max_jobs === 80 && CS.posted_within_days === 3 && JSON.stringify(CS.days) === '[1,3,5]' && CS.trial_until === '2026-12-19' && JSON.stringify(CS.locations) === '["United Kingdom"]',
  '8c: trial settings: Mon/Wed/Fri, 80 jobs, 3 days, UK, at most $0.30 a run, until 19 Dec');
ok(C.sources.apify.budgets.indeed === 1.75 && C.sources.apify.budgets.career_sites === 0.75 && C.sources.apify.stop_usd === 9, '8c: the trial\'s $0.75 comes out of the Indeed line; the $9.00 stop is unchanged');
const planRun = async (today, st, runsList, usage = 2) => {
  const cfgp = { ...C, today, started_ms: Date.parse(today + 'T02:43:00Z'), trigger: 'schedule', market_focus: 'UAE',
    sources: { ...C.sources, alerts: { enabled: false }, jsearch: { enabled: false }, apify: { ...C.sources.apify, searches: [], company_search: { enabled: false }, indeed: { ...C.sources.apify.indeed, countries: {} } } } };
  const nodes = { Config: [cfgp], 'Apify Usage': [{ data: { usageCycle: { startAt: '2026-11-15T00:00:00Z', endAt: '2026-12-14T23:59:59Z' }, totalUsageCreditsUsd: usage } }], 'Apify Run List': [{ data: { items: runsList } }],
    'Read Runs': [{ runs: [] }], 'Run Guard': [{}], 'Board Check': [{}] };
  const bin = { data: { data: Buffer.from(JSON.stringify({ apify: st })).toString('base64') } };
  const self = { helpers: { getBinaryDataBuffer: async () => Buffer.from(JSON.stringify({ apify: st })) } };
  try { return (await runNode('sources_plan.js', nodes, { input: [{}], binary: bin, self, now: Date.parse(today + 'T02:43:00Z') }).catch(e => { throw e; }))[0].plan; }
  catch (e) { return { error: String(e.message || e) }; }
};
let pl = await planRun('2026-12-11', {}, []);
ok(pl.career_start && /maxTotalChargeUsd=0.3/.test(pl.career_start.url) && pl.career_start.input.maxJobs === 80 && pl.career_start.input.postedWithinDays === 3 && pl.career_start.input.locations[0] === 'United Kingdom' && pl.career_start.input.keywords.length > 5,
  `8c: Friday 11 Dec (UAE focus): the trial starts anyway, UK only, at most $0.30 ${pl.error || ''}`);
pl = await planRun('2026-12-12', { career_sites: { pending: { id: 'r1', date: '2026-12-11' }, runs: [{ id: 'r1' }] } }, [{ id: 'r1', status: 'RUNNING', startedAt: '2026-12-11T02:44:00Z', usageTotalUsd: 0.1 }]);
ok(!pl.career_read && !pl.career_start && pl.notes.some(n => /still RUNNING; read next run/.test(n)), '8c: a run still going is not read (never half a list); Saturday starts nothing');
pl = await planRun('2026-12-14', { career_sites: { pending: { id: 'r1', date: '2026-12-11' }, runs: [{ id: 'r1' }] } }, [{ id: 'r1', status: 'SUCCEEDED', startedAt: '2026-12-11T02:44:00Z', usageTotalUsd: 0.24 }]);
ok(pl.career_read && pl.career_read.id === 'r1' && /actor-runs\/r1\/dataset\/items/.test(pl.career_read.url) && pl.career_start && pl.apify_spent.career_sites === 0.24, '8c: Monday reads the finished run and starts the next; its spend is counted');
pl = await planRun('2026-12-14', { career_sites: { runs: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] } }, ['a', 'b', 'c'].map(id => ({ id, status: 'SUCCEEDED', startedAt: '2026-12-01T02:44:00Z', usageTotalUsd: 0.2 })));
ok(!pl.career_start && pl.notes.some(n => /budget left \$0\.15, no run today/.test(n)), '8c: with $0.60 of $0.75 spent this cycle there is no room for $0.30: no run');
pl = await planRun('2026-12-14', {}, [], 8.8);
ok(!pl.career_start, '8c: never past the $9.00 stop');
pl = await planRun('2026-12-21', {}, []);
ok(!pl.career_start && !pl.career_read, '8c: after the trial nothing starts');
const sd = read('sources_done.js'), sp = read('sources_postings.js');
ok(/track\('Career sites \(trial\)'/.test(sd) && /career_sites_trial\.jsonl/.test(read('sources_state_file.js')) && /companies_not_in_targets/.test(sd) && /srcCareerSite\(x\)/.test(sp),
  '8c: health-checked, logged per read (jobs, new, only here, companies not in Target Companies, cost)');

//@more
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
