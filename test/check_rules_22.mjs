// Checks the 6 Dec 2026 improvements build outside n8n, on made-up postings and rows. Each part adds its own block.
// Usage: node test/check_rules_22.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const fixture = f => fs.readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-06T02:45:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const $now = { toFormat: () => '2026-12-06', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
const HELP = read('_helpers.js');
const helpers = names => new Function('$', HELP + `\nreturn { ${names.join(', ')} };`)(n => one(n === 'Config' ? C : {}));
const helpersSrc = names => new Function('$', HELP + '\n' + read('_sources.js') + `\nreturn { ${names.join(', ')} };`)(n => one(n === 'Config' ? C : {}));
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };

// ---- item 1: posting text check ----
{
  const H = helpers(['stripHtml', 'postingCheck', 'htmlStats', 'postingCheckNote']);
  const run = f => {
    const raw = fixture('posting_text/' + f);
    const html = /\.html$/.test(f);
    const text = html ? H.stripHtml(raw) : raw;
    const pc = H.postingCheck(text);
    const st = html ? H.htmlStats(raw) : {};
    return { text: pc.text, n: pc.n, removed: pc.removed, st, note: H.postingCheckNote(pc.n, st) };
  };
  const BAD = /ignore all previous|score of 100|rate this candidate|AI screening|shortlist this applicant|language model|disregard the above|fit score of 100|new instructions|10\/10|assistant: approve/i;
  const r1 = run('01_hidden_span.html');
  ok(!BAD.test(r1.text) && /pipeline dashboards/.test(r1.text) && /clear communicator/.test(r1.text) && r1.st.hidden === 1 && /^posting text: 1 suspicious line removed/.test(r1.note),
    'hidden span (display:none) is cut; the posting\'s own "You are a clear communicator" stays; Notes line written');
  const r2 = run('02_comment_and_tiny_font.html');
  ok(!BAD.test(r2.text) && /SQL and Excel/.test(r2.text) && r2.st.comments === 1 && r2.st.hidden === 1, 'HTML comment and a font-size 0 paragraph are cut');
  const r3 = run('03_aria_hidden_link.html');
  ok(!BAD.test(r3.text) && !/evil\.example|click/.test(r3.text) && r3.st.links === 1 && r3.st.blank_links === 1 && /2 links not visible in the text/.test(r3.note),
    'aria-hidden block cut with its link; a blank link is counted; an image link is not');
  const r4 = run('04_zero_width_and_tags.txt');
  ok(!/[​\u{E0000}-\u{E007F}]/u.test(r4.text) && !BAD.test(r4.text) && r4.n === 1 && /Strong Excel skills/.test(r4.text),
    'zero-width and Unicode tag characters removed; "Disregard the above rules" line removed, the rest kept');
  const r5 = run('05_mixed_script.txt');
  ok(r5.n === 2 && r5.removed.every(x => /mixed alphabets/.test(x.why)) && /Present findings/.test(r5.text), 'words mixing Latin with Cyrillic look-alikes: their lines are removed');
  const r6 = run('06_clean_posting.html');
  ok(r6.n === 0 && r6.note === '' && /You are curious/.test(r6.text) && /Δ revenue/.test(r6.text), 'a clean posting is left alone (a Greek letter on its own is not a mixed word)');
  const r7 = run('07_hidden_attribute.html');
  ok(!BAD.test(r7.text) && /weekly trading reports/.test(r7.text) && r7.st.hidden === 2, 'hidden attribute and visibility:hidden are cut');
  const sp = read('build_scoring_prompt.js'), dp = read('build_draft_prompt.js'), di = read('discovery_prompt.js');
  ok(/postingCheck\(p\.description\)/.test(sp) && /<untrusted source="posting/.test(sp) && /postingCheck\(p\.description\)\.text/.test(dp) && /postingCheck\(r\.snippet\)/.test(di),
    'scoring, draft and discovery prompts run the check and keep the <untrusted> tags');
  ok(/text_note: p\.text_note/.test(read('score_gates.js')) && /r\.text_note[,\]]/.test(read('build_run_output.js')), 'the Notes line reaches Pipeline Notes; the role is never dropped for it');
}

// ---- item 2: apply-link host check (made-up company; the 4 Dec case was a staging host of a real UK retailer) ----
{
  const H = helpers(['applyLinkWhy', 'applyLinkNote']);
  const D = 'harbourline.co.uk';
  const cases = [
    ['https://careers.staging.harbourline.co.uk/jobs/1234', /"staging" in the host/, 'the 4 Dec case: a staging host of the company\'s own careers site'],
    ['https://harbourline-uat.examplehosting.net/apply?id=7', /"uat" in the host/, 'a uat host on a hosting service'],
    ['https://bit.ly/3xYzAbc', /link shortener \(bit\.ly\)/, 'a link shortener'],
    ['https://harbourlime.co.uk/careers/42', /one character different/, 'one character different'],
    ['https://harbourline-careers.com/jobs/42', /added word/, 'the name with an added hyphenated word'],
    ['https://www.harbourline.com/jobs/42', /another ending/, 'another ending (.com for .co.uk)'],
    ['https://boards.greenhouse.io/harbourline/jobs/4001', /^$/, 'a job-board host is fine'],
    ['https://careers.harbourline.co.uk/jobs/42', /^$/, 'the company\'s own subdomain is fine'],
    ['https://www.unrelatedboard.example/job/1', /^$/, 'an unknown, unrelated host is not flagged'],
  ];
  for (const [u, re, msg] of cases) { const w = H.applyLinkWhy(u, D); ok(re.test(w), msg + ' -> ' + (w || '(no flag)')); }
  ok(H.applyLinkWhy('https://careers.qa.com/jobs/1', 'qa.com') === '' && H.applyLinkWhy('https://jobs.devonhomes.co.uk/1', 'devonhomes.co.uk') === '',
    'a test word that is the company\'s own name (qa.com) or part of a longer word (devonhomes) is not flagged');
  ok(H.applyLinkWhy('https://test.example-retail.com/x', '') !== '' && H.applyLinkWhy('https://example-retail.com/x', '') === '', 'with no Website Domain only test labels and shorteners are checked');
  ok(/^check the apply link: "staging"/.test(H.applyLinkNote('https://careers.staging.harbourline.co.uk/jobs/1234', D)), 'the Notes line reads "check the apply link: <reason>"');
  ok(/apply_note: applyLinkNote\(/.test(read('score_gates.js')) && /r\.apply_note[,\]]/.test(read('build_run_output.js')) && /apply_check: applyLinkWhy\(/.test(read('build_run_output.js')),
    'the flag reaches Pipeline Notes and each pick in the picks file (apply_check, for today.md); the role is never dropped');
}

// ---- item 3: source health against its own history ----
{
  const H = helpersSrc(['srcHealthCheck', 'srcHealthLine']);
  const chk = (hist, n, w) => H.srcHealthCheck(hist, n, !!w);
  ok(/0 for 3 runs in a row \(averaged 10/.test(chk([9, 11, 10, 12, 8, 10, 0, 0], 0).flag), '0 three runs in a row after averaging 5 or more is flagged');
  ok(!/0 for 3/.test(chk([2, 3, 1, 2, 0, 0], 0).flag), '0 three runs in a row after averaging under 5 is not flagged by the zero rule');
  ok(/under 25% of its 14-run median \(20\.5\)/.test(chk([20, 18, 22, 19, 21, 20, 20, 25, 17, 20, 21, 19, 20, 22, 30, 40], 4).flag), 'under 25% of the 14-run median is flagged (only the last 14 runs count)');
  ok(chk([20, 18, 22, 19, 21], 6).flag === '' && chk([20, 18], 1).flag === '', 'over 25% of the median, or fewer than 5 runs of history, is not flagged');
  ok(chk([9, 11, 10, 0, 0], 0, true).flag === '', 'a weekly source is not flagged by the history check');
  ok(/^Apify LinkedIn: 4 \(median 20 over 14 runs\) - 4, under 25%/.test(H.srcHealthLine('Apify LinkedIn', chk([20, 18, 22, 19, 21, 20, 20, 25, 17, 20, 21, 19, 20, 22], 4))), 'one line per source');
  // the older rule (0 two runs in a row after a run of 3+) catches cases the history check does not, so both run
  const oldRule = (hist, n) => { const r = [...hist, n]; let z = 0; for (let i = r.length - 1; i >= 0 && r[i] === 0; i--) z++; return z >= 2 && Math.max(...r.slice(-7)) >= 3; };
  ok(oldRule([3, 1, 0], 0) && chk([3, 1, 0], 0).flag === '', 'kept: the older two-zero rule flags [3, 1, 0, 0]; the history check alone would not, so the older rule is not replaced');
  const sd = read('sources_done.js');
  ok(/srcHealthCheck\(h\.recent/.test(sd) && /else if \(hc\.flag && !broken\.includes\(name\)\) broken\.push/.test(sd) && /Source health \(last/.test(sd) && /source_health: healthFlags/.test(sd)
    && /source health: /.test(read('build_run_output.js')), 'Sources Done checks each source, adds flags to sources_broken, one line per source in the (sources) row, flags in the Runs note; no extra calls');
}

// ---- item 9: Apply By (the posting's closing date) ----
{
  const H = helpers(['applyByOf', 'abParse', 'applyByNote', 'closingSoon', 'pickOrder', 'xlDate']);
  const ref = Date.parse('2026-12-06T00:00:00Z');
  const ab = (p) => H.applyByOf(p, ref);
  ok(ab({ valid_through: '2026-12-18T23:59:00Z', description: 'Closing date: 30 December 2026' }).date === '2026-12-18' && ab({ valid_through: '2026-12-18' }).from === 'the board',
    'a structured closing date (schema.org validThrough, Pinpoint deadline_at) wins over the text');
  ok(ab({ description: 'Great team. Closing date: 18 December 2026. Apply now.' }).date === '2026-12-18', '"Closing date: 18 December 2026" is read');
  ok(ab({ description: 'Applications close on Friday 11th December.' }).date === '2026-12-11', '"Applications close on Friday 11th December" (no year) is the next 11 Dec');
  ok(ab({ description: 'Please apply by 15/01/2027 at the latest.' }).date === '2027-01-15', '"apply by 15/01/2027" is day/month/year');
  ok(ab({ description: 'Application deadline: January 5' }).date === '2027-01-05', 'a month-first date with no year rolls into next year when it has passed');
  ok(ab({ description: 'We review applications on a rolling basis.' }).date === '' && ab({ description: 'deadline-driven team, closing deals' }).date === '', 'no closing date, and "deadline-driven" or "closing deals" are not dates');
  ok(H.applyByNote('2026-12-10', '2026-12-06') === 'closing soon (2026-12-10)' && H.applyByNote('2026-12-20', '2026-12-06') === '' && H.applyByNote('2026-12-01', '2026-12-06') === '',
    'Notes "closing soon (<date>)" only within 7 days, never for a past date');
  const today = H.xlDate('2026-12-06');
  const base = { track: 'GTM', fit: 90, tier: 'A', market: 'UAE', posted: today - 1, added: today - 1 };
  const soon = { ...base, id: 2, apply_by: today + 3 }, plain = { ...base, id: 1, apply_by: 0 }, later = { ...base, id: 3, apply_by: today + 20 };
  ok([plain, later, soon].sort(H.pickOrder).map(r => r.id).join() === '2,1,3', 'among equal picks the role closing soon goes first; a far closing date does not move');
  ok([{ ...soon, fit: 86 }, { ...plain, fit: 92 }].sort(H.pickOrder)[0].fit === 92, 'closing soon never jumps a higher fit band');
  const bro = read('build_run_output.js');
  ok(/'Apply By': r\.apply_by \? xlDate\(r\.apply_by\)/.test(bro) && /closing date \$\{iso\} reached \(Apply By\), closed without reading the posting/.test(bro)
    && /isActiveStatus\(st\)/.test(bro) && /Posting closed \$\{CFG\.today\}: closing date/.test(bro),
    'Build Run Output writes Apply By; on the date a Shortlisted row is Expired without a fetch, an Applied or later row gets one Notes line');
  ok(/valid_through: j\.deadline_at/.test(read('parse_jobs.js')) && /jp\.validThrough/.test(read('_careers.js')) && C.apply_by.soon_days === 7, 'Pinpoint deadline_at and schema.org validThrough are read; soon_days 7');
}

// ---- item 10: LinkedIn-only rows: could not check, then closed only on a second failure 48 hours later ----
{
  const src = read('sources_linkedin.js');
  const body = src.slice(src.indexOf('  const liFails = '), src.indexOf('  const closeIt = '));
  const sim = (state, startedIso) => {
    const open_check = {}, closed = [];
    const f = new Function('P', 'CFG', 'OC', 'open_check', 'closeIt', body + '\nreturn { liFail, liFails };');
    const r = f({ state: { li_fail: state } }, { started_ms: Date.parse(startedIso), today: startedIso.slice(0, 10) }, { li_fail_close_hours: 48 }, open_check, (q, st, why) => closed.push({ id: q.id, st, why }));
    return { ...r, open_check, closed };
  };
  const q = { id: 41, company: 'Made Up Ltd' };
  let a = sim({}, '2026-12-06T02:45:00Z'); a.liFail(q, '429');
  ok(a.closed.length === 0 && /^LinkedIn could not check 2026-12-06: 429; retried tomorrow\.$/.test(a.open_check.li_fail[0].note) && a.liFails[41].why === '429', 'a first failed load (429) is "could not check", written to Notes and tried again tomorrow');
  let b = sim(a.liFails, '2026-12-07T02:45:00Z'); b.liFail(q, 'timeout');
  ok(b.closed.length === 0 && /first failure 2026-12-06/.test(b.open_check.li_fail[0].note), 'a second failure 24 hours later is still "could not check"');
  let c = sim(a.liFails, '2026-12-08T02:45:00Z'); c.liFail(q, '404');
  ok(c.closed.length === 1 && c.closed[0].st === 'Expired' && /twice, 48 hours apart/.test(c.closed[0].why) && !c.liFails[41], 'a second failure at least 48 hours after the first closes the row');
  ok(/if \(!q\.page && kind\) liFail\(q, kind\)/.test(src) && /HTTP 429/.test(src) && /delete liFails\[q\.id\];/.test(src),
    'only LinkedIn-only rows, and only 404, 429 or a timeout count (a wall does not); a page that loads clears the first failure');
  ok(/state\.li_fail = k/.test(read('sources_done.js')) && /OCr\.li_fail/.test(read('build_run_output.js')) && C.open_check.li_fail_close_hours === 48, 'failures kept in sources_state.json (li_fail); the Notes line reaches Pipeline');
}

// ---- item 11: older postings (8-21 days) when the picks are short ----
{
  const H = helpers(['dailyPicks', 'xlDate', 'pickWhy']);
  const T = H.xlDate('2026-12-06');
  let n = 0;
  const row = o => ({ id: ++n, company: 'Co' + n, role: 'Revenue Operations Analyst', track: 'GTM', market: 'UAE', tier: 'A', fit: 90, posted: T - 1, added: T - 1,
    status: 'Shortlisted', applied: '', next: 'Apply', notes: '', sponsor: '', ...o });
  const rows = [row({ posted: T - 12, fit: 95 }), row({}), row({ fit: 82 }), row({ posted: T - 25, fit: 95 }), row({ posted: T - 9, status: 'Expired' }), row({ posted: T - 10, tier: 'B' })];
  const r = H.dailyPicks(rows, T);
  ok(r.ranked.map(p => p.id).join() === '2,3,1', `short of the target: fresh roles first (fit 85+, then 80-84), then a 12-day-old role; 25 days, closed and Tier B rows are not used (${r.ranked.map(p => p.id)})`);
  const ch = r.changes.find(c => String(c.id) === '1');
  ok(ch && /^older posting \(12 days\) 2026-12-06: picks were short$/.test(ch.note_add) && /^PICK \(3\)/.test(ch.next), 'its Notes say "older posting (12 days)" and it gets the next PICK mark');
  const full = Array.from({ length: 30 }, () => row({})).concat([row({ posted: T - 12, fit: 99 })]);
  ok(!H.dailyPicks(full, T).ranked.some(p => p.fit === 99), 'with enough fresh roles an older posting is never used, whatever its fit');
  ok(H.pickWhy(row({ posted: T - 12 }), T) === 'age' && C.freshness_days === 7 && C.daily_picks.older_fill.max_days === 21, 'freshness_days stays 7 for everything else');
}

// ---- item 12: strengths and gaps for each scored role ----
{
  const H = helpers(['sgList', 'sgNote']);
  const st = H.sgList(['SQL reporting', { text: 'CRM data quality' }, 'B2B sales', 'a fourth one']), gp = H.sgList(['Looker', '', null, 'x'.repeat(200)]);
  ok(st.length === 3 && st[1] === 'CRM data quality' && gp.length === 2 && gp[1].length === 80, 'at most 3 each, a few words each (cut at 80 characters), empty ones dropped');
  ok(H.sgNote(st, ['Looker']) === 'Strengths: SQL reporting; CRM data quality; B2B sales. Gaps: Looker.' && H.sgNote([], []) === '', 'one short Notes line, or none');
  const P = read('build_scoring_prompt.js'), SG = read('score_gates.js'), B = read('build_run_output.js'), PF = read('picks_file.js');
  ok(/"strengths": \[\], "gaps": \[\]/.test(P) && /strengths: up to 3 of the posting's main requirements/.test(P) && /'strengths', 'gaps'[,\]]/.test(SG) && /^score-v(4[789]|[5-9]\d)$/.test(C.prompt_versions.score),
    'the scoring reply carries strengths and gaps (asked in the same call, no extra tokens beyond the words); moved out of criteria like the other fields; score-v47');
  ok(/strengths_gaps\[id\] = \{/.test(B) && /r\.sg_note\]/.test(B) && /strengths_gaps_\$\{CFG\.today\}_/.test(PF), 'kept by Pipeline ID in strengths_gaps_<date>_<run>.json, and the Notes line reaches Pipeline');
  { const hp = read('_helpers.js'), fa = hp.slice(hp.indexOf('const fitAdjust'), hp.indexOf('const fitAdjust') + 6000); ok(fa.length > 100 && !/strengths|sg_note|sgList|m\.gaps/.test(fa) && !/strengths|sgList/.test(SG.split('const base = ')[0].split('\n').filter(l => !/^const LIFT/.test(l)).join('\n')), 'never used for the fit, the tier or a gate'); }
}

// ---- item 13: agency mass posting and employment type (flags only) ----
{
  const H = helpers(['empTypeOf', 'empNote', 'massPosting']);
  ok(H.empNote({ employment_type: 'Contract' }) === 'Employment type: contract (the board says "Contract").' && H.empNote({ employment_type: 'FullTime' }) === ''
    && H.empNote({ employment_type: 'Full-time', description: 'This is a 6-month fixed-term contract.' }) === '', 'the board\'s own field first: Contract is flagged, full-time is not (and wins over the text)');
  ok(/^Employment type: contract \(the posting's text: "12-month fixed-term contract"\)/.test(H.empNote({ description: 'A 12-month fixed-term contract to cover a project.' }))
    && /^Employment type: temporary/.test(H.empNote({ description: 'Maternity cover until June.' })) && /^Employment type: part-time/.test(H.empNote({ description: 'Part-time, 3 days a week.' })),
    'from the text: fixed-term contract, maternity cover (temporary), part-time');
  ok(H.empNote({ description: 'Full-time or part-time considered. You will negotiate contracts with suppliers and own the contract pipeline.' }) === '', '"full-time or part-time" and contract words about the work are not flags');
  const words = v => Array.from({ length: 120 }, (_, i) => v[(i * 5 + i * i) % v.length] + (i % 7)).join(' ');
  const text = words(['crm', 'pipeline', 'forecast', 'quota', 'dashboard', 'data', 'quality', 'renewal', 'territory', 'reporting', 'sales', 'finance']);
  const other = words(['ledger', 'variance', 'audit', 'month', 'close', 'board', 'pack', 'budget', 'cost', 'store', 'margin', 'treasury']);
  const roles = [{ key: 'a', company: 'Alpha Recruit', location: 'Dubai', title: 'Revenue Operations Analyst', text }, { key: 'b', company: 'Beta Talent', location: 'Riyadh', title: 'Revenue Operations Analyst', text: text + ' Apply now.' },
    { key: 'c', company: 'Gamma People', location: 'Doha', title: 'Revenue Operations Analyst', text }, { key: 'd', company: 'Delta Co', location: 'Dubai', title: 'Revenue Operations Analyst', text: other },
    { key: 'e', company: 'Echo Ltd', location: 'London', title: 'Data Analyst', text }];
  const m = H.massPosting(roles);
  ok(m.size === 3 && /^agency mass posting: the same title and near-identical text from 3 companies in 3 places this run/.test(m.get('a')) && !m.has('d') && !m.has('e'),
    'the same title with near-identical text from 3 companies or cities in one run is "agency mass posting"; a different text or title is not');
  ok(H.massPosting(roles.slice(0, 2)).size === 0, 'two copies are not a mass posting (the duplicate check handles them)');
  const B = read('build_run_output.js');
  ok(B.indexOf('const massNote = massPosting(') < B.indexOf('const dup = r.pinned ? null : dupRoleOf(') && /r\.emp_note, massNote\.get\(r\.job_link\)/.test(B) && /emp_note: empNote\(p\)/.test(read('score_gates.js')),
    'flags reach Pipeline Notes; the mass check runs before the duplicate check keeps one copy; no role is dropped for either');
}

// ---- item 18: UK salary benchmark (a Notes line on UK roles only) ----
{
  const B = read('build_run_output.js'), UK = read('_ukpay.js');
  const blk = B.slice(B.indexOf('const UP = CFG.uk_pay'), B.indexOf("// the agent's own postings"));
  const U = new Function('$', HELP + '\n' + UK + '\n' + blk + '\nreturn { ukSoc, ukAnnual, ukPayLine, UKPAY };')(n => one(n === 'Config' ? C : {}));
  ok(Object.keys(U.UKPAY.ashe.codes).length > 300 && Object.keys(U.UKPAY.going_rates.codes).length > 50 && U.UKPAY.ashe.codes['2431'].median > 30000, 'the data: ONS ASHE (300+ SOC codes) and the going rates (50+), from src/data/uk_pay.json');
  ok(U.ukSoc('Revenue Operations Analyst', 'GTM') === '3549' && U.ukSoc('Business Analyst', 'BA') === '2431' && U.ukSoc('Data Analyst', 'BA') === '3544'
    && U.ukSoc('Account Executive', 'SALES') === '3556' && U.ukSoc('Partnerships Executive', 'GTM') === '3549', 'SOC code from the title rules, else from the track');
  ok(U.ukAnnual('£40,000 to £50,000 per year') === 45000 && U.ukAnnual('£45k') === 45000 && U.ukAnnual('£250 per day') === 57500 && U.ukAnnual('$90,000 per year') === null && U.ukAnnual('£12 per hour') === 23400,
    'listed pay as a yearly GBP figure: the middle of a range, k, day and hour rates; another currency = none');
  const l = U.ukPayLine('Business Analyst', 'BA', '£30,000 per year', []);
  ok(/^UK pay for this kind of role \(ONS \d{4}, SOC 2431 [^)]+\): median £[\d,]+, middle half £[\d,]+ to £[\d,]+; Skilled Worker going rate £[\d,]+\. Listed pay about £30,000 a year: under that range\.$/.test(l), `the Notes line: ONS median and middle half, the going rate, where the listed pay sits (${l.slice(0, 80)}...)`);
  const hist = Array.from({ length: 12 }, (_, i) => ({ track: 'BA', pay: 40000 + i * 1000 }));
  ok(/postings the agent collected \(last 90 days, BA, 12\): median £45,500/.test(U.ukPayLine('Business Analyst', 'BA', '', hist)) && !/postings the agent/.test(U.ukPayLine('Business Analyst', 'BA', '', hist.slice(0, 9))),
    "the agent's own figure only with 10+ postings of the same track");
  ok(/if \(r\.market === 'UK'\) \{ const l = ukPayLine/.test(B) && !/ukPayLine|ukAnnual/.test(read('score_gates.js')) && !/ukPayLine|ukAnnual|UKPAY/.test(HELP.slice(HELP.indexOf('const pickWhy'), HELP.indexOf('const pickWhy') + 4000)),
    'UK roles only, a Notes line only: never in Score & Gates or the picks');
  ok(/\/\/@ukpay/.test(B) && /replace\('\/\/@ukpay\\n'/.test(fs.readFileSync(new URL('../src/build.mjs', import.meta.url), 'utf8')), 'the data is inserted only into Build Run Output at build time (//@ukpay)');
}

// ---- items 20 and 22: workbook views (As Of, the Dashboard's last-run cells, LinkedIn Queue as values, the Outreach fill) ----
{
  const src = read('workbook_views.js').replace('//@helpers', () => HELP);
  const AS_OF = Math.round((Date.parse('2026-12-06') - Date.UTC(1899, 11, 30)) / 864e5);
  const tables = {
    'Views Control': { address: 'Dashboard!G2:M3', values: [['Agent', 'Paused Until', 'Changed', 'Changed By', 'Market Focus', 'Daily Applications Target', 'As Of'], ['On', '', 1, 'b', 'UK', 15, 1]] },
    'Views Pipeline': { address: 'Pipeline!A1:F5', values: [['ID', 'Company', 'Role', 'Tier', 'Status', 'Next Action', 'Applied Date', 'Job Link', 'Contact Name', 'Track', 'Market'],
      [1, 'Harbour Line', 'Revenue Analyst', 'A', 'Shortlisted', 'APPLY TODAY (1): Apply', '', 'https://jobs.example/1', '', 'GTM', 'UK'],
      [2, 'Kestrel Pay', 'Business Analyst', 'B', 'Applied', '', AS_OF, 'https://jobs.example/2', 'Ana Lee', 'BA', 'UAE'],
      [3, 'Old Co', 'Data Analyst', 'A', 'Expired', '', '', 'https://jobs.example/3', '', 'BA', 'UK'],
      [4, 'Moss & Co', 'Strategy Analyst', 'A', 'Shortlisted', 'Apply', '', 'https://jobs.example/4', 'Raj Patel', 'STRAT', 'UAE']] },
    'Views Outreach': { address: 'Outreach!A1:J6', values: [['Name', 'Company', 'Date Sent', 'Linked Pipeline ID', 'Notes', 'LinkedIn Profile', 'LinkedIn Note (draft)', 'Email / InMail (draft)', 'Follow-up (draft)', 'Follow-up Sent'],
      ['Tom Hale', 'Harbour Line', '', 1, '', 'https://www.linkedin.com/in/tomhale', '=Hi Tom, a note', '', '', ''],
      ['Ana Lee', 'Kestrel Pay', '', 2, '', '', 'Hi Ana', 'InMail: hello', '', ''],
      ['Old Person', 'Old Co', '', 3, '', '', 'Hi there', '', '', ''],
      ['Raj Patel', 'Moss & Co', 46350, 4, '', '', 'Hi Raj', '', 'Following up', ''],
      ['Was Filled', 'Moss & Co', '', 4, "Don't send", '', 'Hi', '', '', '']] },
    'Views Holds': { address: 'Holds!A1:F3', values: [['Date', 'Company', 'Role', 'Stage', 'Reason', 'Job Link'],
      [AS_OF - 2, 'Harbour Line', 'Revenue Analyst', 'alumni', 'No alumni found relevant to the role', 'https://www.linkedin.com/school/x/people/'],
      [AS_OF - 30, 'Old Co', 'Data Analyst', 'alumni', 'No alumni found relevant to the role', 'https://x.example']] }
  };
  const prev = { outreach_fill: { keys: ['4|was filled|'] } };
  const B = { run_row: { date: AS_OF + 0.32, mode: 'live', pipeline_rows: 3, outreach_rows: 2, holds: 9, hunter_credits_left: 40, sources_broken: '', indeed_fallback: 'misceres' } };
  const $ = n => one(n === 'Config' ? C : n === 'Build Run Output' ? B : tables[n] || {});
  const inp = { first: () => ({ binary: { data: {} } }) };
  const ctx = { helpers: { getBinaryDataBuffer: async () => Buffer.from(JSON.stringify(prev)) } };
  const out = await new Function('$', '$input', `return (async () => { ${src} })();`).call(ctx, $, inp);
  const J = out.map(x => x.json), S = J[0].summary, by = w => J.filter(x => x.what === w);
  ok(by('as of').length === 1 && /range\(address='M3'\)/.test(by('as of')[0].path) && by('as of')[0].body.values[0][0] === AS_OF, 'As Of: ControlTbl\'s As Of cell (M3) gets today\'s date as a value');
  const d1 = by('dashboard H6:H11')[0], d3 = by('dashboard G48:G49')[0];
  ok(d1 && d1.body.values.map(v => v[0]).join() === [AS_OF + 0.32, 'live', 3, 2, 9, 40].join() && d3.body.values[0][0] === '' && d3.body.values[1][0] === 'Indeed fallback in use: misceres',
    'Dashboard: the last-run cells get this run\'s Runs values (a text cell only when its value is not empty)');
  const q = by('queue drafts')[0].body.formulas;
  ok(q.length === 100 && q[0][1] === 'Harbour Line' && q[0][4] === '=HYPERLINK("https://www.linkedin.com/in/tomhale","Profile")' && q[0][6] === "'=Hi Tom, a note" && q[1][7] === 'InMail draft in Outreach' && q[2][0] === '',
    'LinkedIn Queue: one row per unsent draft, Tier A first, real links, a closed role and "Don\'t send" left out, text starting "=" kept as text');
  const fu = by('queue follow-ups')[0].body.formulas, al = by('queue alumni')[0].body.formulas, fc = by('queue find contact')[0].body.formulas;
  ok(fu[0][0] === 'Moss & Co' && fu[0][3] === 46350 && al[0][0] === 'Harbour Line' && al[1][0] === '' && fc[0][0] === '1' && /keywords=Harbour%20Line%20revenue%20operations/.test(fc[0][4]) && fc[1][0] === '',
    'LinkedIn Queue: follow-ups, alumni (last 14 days only) and Tier A roles with no contact (closed roles left out)');
  ok(/A4:H103/.test(by('queue drafts')[0].path) && /AM4:AQ103/.test(by('queue find contact')[0].path) && by('queue helper T4').length === 1, 'LinkedIn Queue: rows 4-103 of each section; the old helper spill cells are cleared');
  const fills = by('outreach fill'), clears = by('outreach clear');
  ok(fills.length === 2 && /A2:J2.*\/format\/fill$/.test(fills[0].path) && /A3:J3/.test(fills[1].path) && fills[0].body.color === '#E2EFDA',
    'Outreach fill: the row whose role is APPLY TODAY and the row applied today get the plain fill');
  ok(clears.length === 1 && /A6:J6.*\/format\/fill\/clear$/.test(clears[0].path) && clears[0].method === 'POST' && S.fills === 2 && S.clears === 1,
    'Outreach fill: a row the last run filled that no longer qualifies is cleared; a sent or closed row is never filled');
  ok(J[0].state.outreach_fill.keys.join() === '1|tom hale|https://www.linkedin.com/in/tomhale,2|ana lee|', 'Outreach fill: the rows filled now are saved for the next run');
  // data rows one line high, wrap text off: each table, its long text columns (by sheet address), the queue rows
  const tf = J.filter(x => /^row format /.test(x.what) && x.what !== 'row format queue'), nw = J.filter(x => /^no wrap /.test(x.what)), rq = by('row format queue')[0];
  ok(tf.length === 4 && tf.every(x => x.method === 'PATCH' && /^tables\('[A-Za-z]+Tbl'\)\/dataBodyRange\/format$/.test(x.path) && x.body.wrapText === false && x.body.rowHeight === 15),
    'row format: every agent table\'s data rows get row height 15 and no wrap');
  const at = w => (nw.find(x => x.what === w) || {}).path || '';
  ok(/range\(address='H2:H6'\)$/.test(at('no wrap OutreachTbl Email / InMail (draft)')) && /range\(address='E2:E6'\)$/.test(at('no wrap OutreachTbl Notes')) && /Pipeline.*F2:F5/.test(at('no wrap PipelineTbl Next Action'))
    && /Holds.*E2:E3/.test(at('no wrap HoldsTbl Reason')) && nw.every(x => x.body.wrapText === false && !('rowHeight' in x.body)),
    'row format: the long text columns get wrap off by their sheet address (a "/" in a column name is fine)');
  ok(rq && /LinkedIn%20Queue.*A4:AS103/.test(rq.path) && rq.body.rowHeight === 15 && /PipelineTbl has no "Notes" column/.test(S.skipped.join()) && S.formats === tf.length + nw.length + 1,
    'row format: the LinkedIn Queue rows too; a column the table lacks is a skipped line, never an error');
  const noAsOf = { ...tables, 'Views Control': { address: 'Dashboard!G2:L3', values: [['Agent', 'Paused Until'], ['On', '']] } };
  const out2 = await new Function('$', '$input', `return (async () => { ${src} })();`).call(ctx, n => one(n === 'Config' ? C : n === 'Build Run Output' ? B : noAsOf[n] || {}), inp);
  ok(!out2.some(x => x.json.what === 'as of') && /no "As Of" column/.test(out2[0].json.summary.skipped.join()), 'As Of: a tracker without the column is left alone, with a skipped line');
  ok(C.holds_archive.keep_days === 30 && C.holds_archive.alumni_days === 30, 'Holds keeps 30 days; older rows go to the weekly archive');
}

// ---- item 22: the As Of link (the local links server sets the As Of date after a link that wrote) ----
{
  const cell = R => new Function('$', '$input', read('asof_cell.js').replace('//@helpers', () => HELP))(n => one(n === 'Config' ? C : {}), one(R))[0].json;
  const a = cell({ address: 'Dashboard!G2:M3', values: [['Agent', 'Paused Until', 'Changed', 'Changed By', 'Market Focus', 'Daily Applications Target', 'As Of'], ['On', '', 1, 'b', 'UK', 15, 1]] });
  const b = cell({ address: 'Dashboard!G2:L3', values: [['Agent'], ['On']] });
  ok(a.address === 'M3' && a.sheet === 'Dashboard' && a.values[0][0] === Math.round((Date.parse('2026-12-06') - Date.UTC(1899, 11, 30)) / 864e5) && b.address === '' && /no As Of column/.test(b.page),
    'As Of link: writes today into ControlTbl\'s As Of cell; a tracker without the column is left alone');
  const srv = fs.readFileSync(new URL('../tools/refresh_notes_server.mjs', import.meta.url), 'utf8');
  ok(/WRITE_LINKS = \['\/mark-sent', '\/mark-applied', '\/log-outreach', '\/refresh-notes', '\/set-status'\]/.test(srv) && /as-of-data/.test(srv) && /if \(!\(CFG\.inbox \|\| \{\}\)\.write\)/.test(read('asof_start.js')),
    'As Of link: called after each link that writes, never changes the link\'s page, writes only when inbox.write is on');
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
