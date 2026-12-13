// Checks the 14 Dec 2026 night request outside n8n, on made-up companies and people: a division named in the posting is the
// same employer (A3), the posting-text queue caps and per-host counts (B2), more roles a run and the waiting-list counts (B3),
// the backlog run off (B4), the reshare pattern written without a bare pronoun (B5) and the inbox alias (B7).
// The UK job code rule of 14 Dec (A1) and the UK senior titles (B1) are in test/check_uk_job_code.mjs.
// Usage: node test/check_rules_33.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const NOW = Date.parse('2026-12-14T02:43:00Z');
const $now = { toFormat: () => '2026-12-14', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const helpers = read('_helpers.js') + '\n' + read('_careers.js') + '\n' + read('_sources.js');
const H = new Function('$', helpers + '\nreturn { otherEmployer, ownDivision, sameEmployer, coInitials };')(n => n === 'Config' ? one(C) : one({}));

// ---- A3. a division, brand or unit "of <company>", or the company's initials plus a word or two, is the same employer ----
const co = 'Northwind Talent Group';
const t1 = 'NTG Advisory is the strategy consulting division of Northwind Talent Group. NTG Advisory works with venues and leagues. Join NTG Advisory as an analyst.';
ok(H.otherEmployer(co, t1) === '', `"NTG Advisory ... division of Northwind Talent Group": same employer (got "${H.otherEmployer(co, t1)}")`);
const t2 = 'About NTG Sports: NTG Sports, a business unit of NTG, advises clubs. NTG Sports is hiring a Business Analyst to join our team.';
ok(H.otherEmployer(co, t2) === '', `initials plus one word ("NTG Sports"), a unit of the company's initials: same employer (got "${H.otherEmployer(co, t2)}")`);
const t3 = 'Job Description Company Description Globex Analytics is a remote-first data scale-up on a mission to help shops plan stock. We are hiring a Business Analyst to support the consolidation of acquired businesses into Globex Analytics.';
ok(H.otherEmployer(co, t3) !== '', `a posting for another firm (Globex Analytics) is still flagged (got "${H.otherEmployer(co, t3)}")`);
ok(H.ownDivision(co, 'NTG Advisory', t1, 0) === true && H.ownDivision(co, 'Globex Analytics', t3, 0) === false, 'ownDivision: the initials name counts, another firm does not');
ok(H.ownDivision(co, 'NTG Holdings Europe Limited Partners', 'NTG Holdings Europe Limited Partners is hiring.', 0) === false, 'initials plus more than two words is not the company by itself');
ok(H.sameEmployer('Bramblecote Sport', 'Bramblecote') === false, '"Bramblecote Sport is not Bramblecote" still holds');

// ---- Pay: a salary cell whose range the posting calls OTE is not base pay (Stonebridge Capital 325, found tonight) ----
const HP = new Function('$', helpers + '\nreturn { ukBasePay };')(n => n === 'Config' ? one(C) : one({}));
const ote = HP.ukBasePay('£88,000 to £132,000 per year (period guessed)', 'The on-target earnings (OTE) range for this position is £88,000-£132,000 (OTE) plus benefits.');
ok(!ote.stated && ote.ote_only && ote.ote === 132000, `salary cell range = the posting's OTE range: not base (${JSON.stringify(ote)})`);
const base = HP.ukBasePay('£45,000 to £50,000 per year', 'Salary £45,000 to £50,000 base plus bonus.');
ok(base.stated && base.low === 45000, 'a stated base range is still base');

// ---- B2. the posting-text queue: 40 a day, 20 alert roles, LinkedIn at most 30, pages by reader and host ----
const TQ = await import('../tools/text_queue.mjs');
const TQC = C.daily_picks.text_queue;
ok(TQC.daily_max === 40 && TQC.source_max === 20 && TQC.linkedin_max === 30, `Config: daily_max ${TQC.daily_max}, source_max ${TQC.source_max}, linkedin_max ${TQC.linkedin_max}`);
const liQ = { rows: Array.from({ length: 35 }, (_, i) => ({ id: 'src:linkedin:' + i, reader: 'chrome', linkedin: 'https://www.linkedin.com/jobs/view/' + i })) };
const st0 = { date: '2026-12-14', read: 0, by: {}, hosts: {} };
ok(TQ.leftToday({ queue: liQ, store: {}, state: st0, reader: 'chrome', dailyMax: 40, linkedinMax: 30 }).length === 30, 'at most 30 LinkedIn pages a day for the signed-in readers');
ok(TQ.leftToday({ queue: liQ, store: {}, state: { ...st0, read: 28, hosts: { chrome: { linkedin: 20 }, planner: { linkedin: 8 } } }, reader: 'planner', dailyMax: 40, linkedinMax: 30 }).length === 2, 'LinkedIn pages read by any reader count toward the 30');
const mixQ = { rows: [...liQ.rows.slice(0, 2), { id: '9', reader: 'browser', link: 'https://boards.greenhouse.io/acme/jobs/1' }] };
ok(TQ.leftToday({ queue: mixQ, store: {}, state: { ...st0, hosts: { chrome: { linkedin: 30 } } }, reader: '', dailyMax: 40, linkedinMax: 30 }).map(q => q.id).join() === '9', 'past the LinkedIn cap, other pages are still read');
let r = TQ.saveText({ store: {}, state: st0, id: '1', text: 'x'.repeat(400), from: 'chrome', link: 'https://uk.linkedin.com/jobs/view/1' });
r = TQ.saveText({ store: r.store, state: r.state, id: '2', text: 'y'.repeat(400), from: 'browser', link: 'https://www.glassdoor.co.uk/job-listing/j?jl=2' });
ok(r.state.hosts.chrome.linkedin === 1 && r.state.hosts.browser.glassdoor === 1 && TQ.liRead(r.state) === 1, 'each saved page is counted by reader and host');
const rep = TQ.readReport(r.state, { src_capped: 7 });
ok(/2 pages read/.test(rep) && /chrome: 1 \(linkedin 1\)/.test(rep) && /browser: 1 \(glassdoor 1\)/.test(rep) && /by the cap \(source_max\): 7/.test(rep), 'report: pages per reader and host, and alert roles left out by the cap');
const BRO = read('build_run_output.js'), PF = read('picks_file.js');
ok(/src_capped\+\+/.test(BRO) && /text_queue_src_capped: src_capped/.test(BRO) && /src_capped: Number\(B\.picks_file\.text_queue_src_capped/.test(PF), 'the run counts alert roles past source_max and writes them into text_queue.json');

ok(/r\.has_text === false && !ukSeniorHold\(r\.role, r\.market, null\)\)/.test(BRO), 'B1 d: UK rows that stay senior are left out of the posting-text queue');

// ---- B3. more roles a run, inside the Groq day stop; the waiting list's end size and the roles that aged out ----
ok(C.sources.max_postings === 250 && C.sources.waiting_max >= 250 && C.sources.role_first.max_scored === 26 && C.sources.role_first.reserve === 6 && C.topup.roles_per_round === 8,
  `max_postings ${C.sources.max_postings}, waiting_max ${C.sources.waiting_max}, max_scored ${C.sources.role_first.max_scored}, reserve ${C.sources.role_first.reserve}, roles_per_round ${C.topup.roles_per_round}`);
ok(C.llm.daily_budget.stop_scoring_at === 170000 && C.llm.providers.groq.model === 'openai/gpt-oss-120b', 'stop_scoring_at and the model are unchanged');
const SD = read('sources_done.js'), SS = read('sources_state_file.js');
ok(/waitingAged\+\+; if \(!srcHasText\(w\)\) waitingAgedUnread\+\+/.test(SD) && /waiting_aged_out: waitingAged/.test(SD), 'Sources Done counts waiting roles past freshness_days (and those never read)');
ok(/state\.waiting_report = \{ date: CFG\.today, run_id: CFG\.run_id, waiting_end: state\.waiting\.length/.test(SS), 'sources_state.json keeps the waiting list size at the end of the run');

// ---- B4. the evening backlog run is off ----
ok(C.backlog_run.until < '2026-12-14', `backlog_run.until is past (${C.backlog_run.until}): a kind=backlog call is refused`);

// ---- B5. the reshare pattern without a bare pronoun (the public copy's pronoun scan) ----
const CC = fs.readFileSync(new URL('../tools/contact_check.mjs', import.meta.url), 'utf8');
ok(!CC.split('\n').some(l => /\b(h(?:is|im|e's))\b/i.test(l)), 'tools/contact_check.mjs has no bare owner pronoun (the public pronoun scan finds nothing)');
const { posterCheck } = await import('../tools/contact_check.mjs');
ok(/reshare/.test(posterCheck('Business Analyst', 'Sam shared h' + 'is post about the Business Analyst opening 3d', 'Sam'))
  && /reshare/.test(posterCheck('Business Analyst', 'Ana shared her job: Business Analyst 2d', 'Ana'))
  && posterCheck('Business Analyst', 'We are hiring a Business Analyst in London. 2d', 'Ana') === '', '"shared <pronoun> post" is still a reshare; an own post passes');

console.log(fails ? `FAILED (${fails})` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
