// Checks the 3 Dec 2026 night request (planner, 21:15) outside n8n, on made-up rows and names: full role titles in the follow-up and
// first-contact notes (cut only at " (" or " | "), log-outreach logging a first contact as a Note, and the "Find the contact" links
// inside the company's LinkedIn People tab (slug from company_li.json or a company link in the row, city, team words by track).
// Usage: node test/check_rules_15.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-03T16:00:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const $now = { toFormat: () => '2026-12-03', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
C.started_ms = NOW; C.today = '2026-12-03'; C.dry_run = false; C.write_enabled = true; C.inbox = { ...C.inbox, write: true }; C.sender_first_name = 'Alex';
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const H = new Function('$', read('_helpers.js') + '\n' + read('_inbox.js') + `
return { xlDate, ibTable, followupsPlan, logOutreachPlan, firstNote, followText, liCompanySlug, parseLinkedInJob, canonUrl };`)(n => { if (n === 'Config') return one(C); throw new Error('x'); });
const D = H.xlDate('2026-12-03');

// 1. item 2: titles in notes (the Pipeline 194 shape: a "." inside a word, then a bracketed place)
const T194 = 'Business Analyst - nova.ai & Internal Operations (Hatfield)';
const n194 = H.firstNote(T194, 'Northmove Partners', 'BA');
ok(!/nova role/.test(n194) && n194.includes('Business Analyst - nova.ai & Internal Operations') && n194.length <= 300,
  `194 shape: the title is no longer cut at the "." ("${n194.split('\n')[0].slice(0, 110)}...", ${n194.length} characters)`);
const short = H.firstNote('Data Analyst (Hatfield)', 'Acme', 'BA');
ok(short.includes('the Data Analyst (Hatfield) role at Acme'), 'a title that fits is kept whole, brackets included');
const longT = 'Senior Revenue Operations & Commercial Excellence Analyst - EMEA Go-to-Market Planning (Fixed Term Contract, 12 Months, Hybrid)';
const nl = H.firstNote(longT, 'Riverbank AI Holdings', 'GTM');
ok(nl.length <= 300 && nl.includes('Senior Revenue Operations & Commercial Excellence Analyst - EMEA Go-to-Market Planning role') && !nl.includes('(Fixed'),
  'a note over 300 characters cuts the title at " (" only, never at "." or " - "');
const pipeT = H.firstNote('GTM Systems Analyst | Remote UK', 'Acme', 'GTM');
ok(pipeT.includes('the GTM Systems Analyst | Remote UK role') || pipeT.includes('the GTM Systems Analyst role'), 'a " | " title is kept whole when it fits, else cut at " | "');
const codeNote = H.firstNote('Change Business Analyst.CXC - Lean Practice.41.Client Experience and Halcyon Markets Group of the Retail Banking Division', 'Harbor Bank', 'BA');
ok(/the Change Business Analyst role at Harbor Bank\. .+ What/.test(codeNote) && !/CXC|\.41/.test(codeNote) && codeNote.length <= 300,
  'night 2: a posting code ("Analyst.CXC", ".41.") is cut: "Change Business Analyst", proof point kept');
const mixed = H.firstNote('Business Analyst - nova.ai & Internal Operations.CXC - Lean.41.Client Group', 'Northmove Partners', 'BA');
ok(mixed.includes('the Business Analyst - nova.ai & Internal Operations role') && !/CXC/.test(mixed), 'night 2: "nova.ai" (lower case after the dot) stays whole in the same title');
ok(H.firstNote('V.I.E. - Business Analyst', 'Acme', 'BA').includes('the V.I.E. - Business Analyst role'), 'night 2: an acronym such as V.I.E. is not cut');
const fu = H.followText('dana reed', T194, 'Northmove Partners');
ok(fu.includes('Business Analyst - nova.ai & Internal Operations') && !/nova role/.test(fu), 'the section A follow-up uses the same title rule');

// 2. item 3: log-outreach, a first contact is always a Note
const PH = ['ID', 'Company', 'Role', 'Market', 'Track', 'Applied Date', 'Outreach Date', 'Status', 'Notes', 'Job Link', 'LinkedIn URL', 'Apply Link'];
const pipeV = [PH,
  [201, 'Northmove Partners', T194, 'UK', 'BA', D - 1, '', 'Applied', '', 'https://jobs.example/northmove/1', 'https://www.linkedin.com/jobs/view/4100000001/', ''],
  [202, 'Riverbank AI', 'GTM Systems Analyst', 'UK', 'GTM', D - 1, '', 'Applied', '', 'https://www.linkedin.com/jobs/view/4100000002/', '', ''],
  [203, 'Willow Freight', 'Strategy Associate', 'Ireland', 'STRAT', D - 2, '', 'Applied', 'Company page https://ie.linkedin.com/company/willow-freight-ltd/', '', '', ''],
  [204, 'Quiet Holdings', 'Data Analyst', 'UAE', 'BA', D - 2, '', 'Applied', '', 'https://quiet.example/jobs/9', '', ''],
  [205, 'Harbor Remote', 'Revenue Analyst', 'Remote', 'GTM', D - 2, '', 'Applied', '', 'https://harbor.example/jobs/3', '', ''],
  [206, 'Lantern Labs', 'Sales Operations Analyst', 'UK', 'GTM', D - 9, D - 8, 'Outreach Sent', '', '', '', '']];
const OH = ['Name', 'Company', 'Their Role', 'Type', 'Market', 'Channel', 'Date Sent', 'Replied?', 'Reply Date', 'Follow-up Due', 'Linked Pipeline ID', 'Outcome', 'Notes',
  'LinkedIn Profile', 'LinkedIn Note (draft)', 'Follow-up Sent', 'Follow-up (draft)', 'Next Follow-up'];
const outV = [OH,
  ['Omar Test', 'Lantern Labs', 'RevOps Lead', 'Note', 'UK', 'LinkedIn', D - 8, '', '', D - 1, 206, '', 'Note, 2026-11-25, invitation', 'https://www.linkedin.com/in/omar-test', '', '', '', '']];
const pipe = H.ibTable({ address: 'Pipeline!A1:L7', values: pipeV }), outr = H.ibTable({ address: 'Outreach!A1:R2', values: outV });
const lp = q => H.logOutreachPlan(pipe, outr, { date: '2026-12-03', sent_as: 'invitation', ...q });
const a = lp({ pid: '202', type: 'Follow-up', name: 'Bea Holt', title: 'RevOps Manager', profile: 'https://www.linkedin.com/in/bea-holt-test' });
ok(a.append && a.append.Type === 'Note' && a.type === 'Note' && a.results[0] === 'type=Follow-up with no row id: logged as Note' && a.append.Notes === 'Note, 2026-12-03, invitation',
  'type=Follow-up with no row id and no earlier contact: a new row with Type Note, and the reply says so');
ok(a.cells.some(c => c.sheet === 'Pipeline' && String(c.values) === 'Outreach Sent'), 'the first contact still moves Applied -> Outreach Sent');
const b = lp({ pid: '206', type: 'Follow-up', name: 'Omar Test', profile: 'https://uk.linkedin.com/in/omar-test/', sent_as: 'message' });
ok(!b.append && b.type === 'Follow-up' && !b.results.some(r => /logged as Note/.test(r)), 'a follow-up to someone already contacted (same profile and Pipeline ID) stays a follow-up on that row');
const c = lp({ pid: '206', type: 'Follow-up', row: '2', sent_as: 'message' });
ok(!c.append && c.type === 'Follow-up', 'row= stays a follow-up');
ok(lp({ pid: '202', type: 'Alumni referral', name: 'Jo Smith' }).append.Type === 'Alumni referral' && lp({ pid: '202', type: 'Note', name: 'Jo Smith' }).results.every(r => !/logged as Note/.test(r)),
  'Alumni referral and Note are unchanged');
ok(/type: plan\.type/.test(read('log_match.js')) && /type: M\.type/.test(read('log_reply.js')), 'the reply page names the type that was logged');

// 3. item 4: People-tab links
ok(H.liCompanySlug('https://uk.linkedin.com/company/acme-ltd/life?trk=x') === 'acme-ltd' && H.liCompanySlug('https://www.linkedin.com/company/12345') === '12345'
  && H.liCompanySlug('https://www.linkedin.com/in/someone') === '', 'liCompanySlug: slug from a company link, nothing from a profile link');
const html = '<h1 class="top-card-layout__title">Data Analyst</h1><a class="topcard__org-name-link topcard__flavor--black-link" href="https://uk.linkedin.com/company/northmove-partners?trk=public_jobs">Northmove Partners</a>'
  + '<span class="topcard__flavor topcard__flavor--bullet">Hatfield, England, United Kingdom</span><div class="show-more-less-html__markup">Job text</div>';
ok(H.liCompanySlug(H.parseLinkedInJob(html).company_url) === 'northmove-partners', 'parseLinkedInJob gives the company page link (topcard__org-name-link)');
const li = { companies: { 'northmove partners': { slug: 'northmove-partners' }, 'riverbank ai': { slug: 'riverbank-ai' }, 'harbor remote': { slug: 'harbor-remote' } },
  jobs: { [H.canonUrl('https://www.linkedin.com/jobs/view/4100000002/')]: { loc: 'London, England, United Kingdom' } } };
const fp = H.followupsPlan(pipe, outr, '2026-12-03', li), by = id => fp.none.find(n => n.pid === String(id)) || {};
ok(by(201).search === 'https://www.linkedin.com/company/northmove-partners/people/?keywords=analytics%20Hatfield' && by(201).company_page && by(201).city === 'Hatfield',
  'BA: the company\'s People tab with "analytics" and the city from the title\'s bracket');
ok(by(202).searches.join(' ') === 'https://www.linkedin.com/company/riverbank-ai/people/?keywords=revenue%20operations%20London https://www.linkedin.com/company/riverbank-ai/people/?keywords=sales%20operations%20London',
  'GTM: two People-tab links ("revenue operations", "sales operations") with the city from the posting\'s location');
ok(by(203).search === 'https://www.linkedin.com/company/willow-freight-ltd/people/?keywords=strategy' && by(203).searches[1] === 'https://www.linkedin.com/company/willow-freight-ltd/people/?keywords=consulting',
  'STRAT: "strategy" and "consulting"; the slug from a company link in the Pipeline row; no city known = team words only');
ok(by(204).search === 'https://www.linkedin.com/search/results/people/?keywords=Quiet%20Holdings%20analytics' && by(204).search_note === '(no company page known)' && !by(204).company_page,
  'no slug known: the plain people search, marked "(no company page known)"');
ok(by(205).search === 'https://www.linkedin.com/company/harbor-remote/people/?keywords=revenue%20operations' && by(205).city === '', 'a Remote role gets no city');
ok(C.followups.find_team.SALES.join() === 'sales' && C.followups.find_team.BA.join() === 'analytics', 'team words by track in Config (SALES "sales", BA "analytics")');

// 4. company_li.json: written by live runs, read by the Follow-ups due link
const wf = JSON.parse(fs.readFileSync(new URL('../workflow/job_search_agent.json', import.meta.url), 'utf8')); { const l = JSON.parse(fs.readFileSync(new URL('../workflow/job_search_agent_links.json', import.meta.url), 'utf8')); wf.nodes.push(...l.nodes); Object.assign(wf.connections, l.connections); }   // item 24b: the local links workflow
const N = n => wf.nodes.find(x => x.name === n), to = (x, y) => ((wf.connections[x] || {}).main || []).flat().some(k => k.node === y);
ok(to('Build Run Output', 'Read Company LI') && to('Read Company LI', 'Company LI File') && to('Company LI File', 'Save Company LI') && /company_li\.json/.test(N('Read Company LI').parameters.fileSelector),
  'the run: Read Company LI -> Company LI File -> Save Company LI after Build Run Output');
ok(to('Followups Outreach', 'Followups Company LI') && to('Followups Company LI', 'Followups Reply Data') && N('Followups Company LI').onError === 'continueRegularOutput'
  && /company_li\.json/.test(N('Followups Company LI').parameters.fileSelector), 'the Follow-ups due link reads company_li.json (a missing file = plain searches)');
ok(/li_slug: liCompanySlug\(x\.companyLinkedinUrl/.test(read('sources_postings.js')) && /m\.li_slug = liCompanySlug\(p\.company_url\)/.test(read('sources_linkedin.js')),
  'slugs come from Apify\'s companyLinkedinUrl and the LinkedIn job pages the run already reads (no new LinkedIn requests)');
// run Company LI File on made-up roles
const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
const code = read('company_li_file.js').replace('//@helpers', () => read('_helpers.js'));
const C2 = { ...C, sponsor_check: { ...C.sponsor_check, files_dir: '/tmp/agent-files' }, run_id: 'test-1' };
const old = { companies: { 'old co': { slug: 'old-co', name: 'Old Co', date: '2026-01-01' }, 'keep co': { slug: 'keep-co', name: 'Keep Co', date: '2026-11-30' } }, jobs: {} };
const $ = n => { if (n === 'Config') return one(C2); if (n === 'Build Run Output') return one({ write: true });
  if (n === 'Source Postings') return one({ merged: [{ company: 'Riverbank AI | Riverbank', li_slug: 'riverbank-ai', location: 'London, England, United Kingdom', link: 'https://www.linkedin.com/jobs/view/4100000002/', links: [] }] });
  if (n === 'LinkedIn Pages') return one({ merged: [{ company: 'Northmove Partners', li_slug: 'northmove-partners', location: '', link: 'https://jobs.example/northmove/1', links: [] }] }); throw new Error('no ' + n); };
const fn = new AsyncFn('$', '$input', 'Buffer', code);
const res = await fn.call({ helpers: { getBinaryDataBuffer: async () => Buffer.from(JSON.stringify(old)) } }, $, { first: () => ({ binary: { data: {} } }) }, Buffer);
const saved = JSON.parse(Buffer.from(res[0].binary.data.data, 'base64').toString('utf8'));
ok(res[0].json.path === '/tmp/agent-files/company_li.json' && saved.companies['riverbank ai'].slug === 'riverbank-ai' && saved.companies['northmove partners'].slug === 'northmove-partners'
  && saved.companies['keep co'] && !saved.companies['old co'] && saved.jobs[H.canonUrl('https://www.linkedin.com/jobs/view/4100000002/')].loc.startsWith('London'),
  'company_li.json: new slugs by company (name without " | ..."), job locations by link, entries older than 180 days dropped');
const $dry = n => n === 'Config' ? one({ ...C2, dry_run: true }) : $(n);
ok((await fn.call({ helpers: {} }, $dry, { first: () => ({}) }, Buffer)).length === 0, 'nothing is written on a dry run');

// 5. the page
process.env.REFRESH_NOTES_TOKEN_FILE = new URL('./build/fake_token_1203night', import.meta.url).pathname;
fs.mkdirSync(new URL('./build/', import.meta.url), { recursive: true }); fs.writeFileSync(process.env.REFRESH_NOTES_TOKEN_FILE, 'tok');
const srv = await import('../tools/refresh_notes_server.mjs');
const fake = body => async () => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });
const [c1, page] = await srv.handleFollowups(new URL('http://localhost/followups-due?date=2026-12-03'), fake({ done: true, due: fp.due, none: fp.none }));
ok(c1 === 200 && page.includes("Find the contact (the company's People tab, Hatfield): https://www.linkedin.com/company/northmove-partners/people/?keywords=analytics%20Hatfield")
  && page.includes('   Also: https://www.linkedin.com/company/riverbank-ai/people/?keywords=sales%20operations%20London')
  && page.includes('keywords=Quiet%20Holdings%20analytics (no company page known)'), 'the page: People-tab links, the second team words as "Also", "(no company page known)" after a plain search');
const [, lpg] = await srv.handleLog(new URL('http://localhost/log-outreach?date=2026-12-03&pid=202&type=Follow-up&name=Bea%20Holt&sent_as=invitation'),
  fake({ done: true, write: true, type: 'Note', results: a.results, added: 'Outreach row 9', cells: 2, write_errors: [] }));
ok(/Logged Note for Linked Pipeline ID 202/.test(lpg) && lpg.includes('type=Follow-up with no row id: logged as Note'), 'the Log outreach page says it was logged as a Note');

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
