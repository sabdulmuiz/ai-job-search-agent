// Second evening build, 6 Dec 2026: who gets the note (hiring manager or poster, then one team member; a recruiter only
// when neither passes, except in the Gulf), no "screening stage" question, and the second note through to Outreach.
// Runs the real Score & Gates node on made-up contacts. Usage: node test/check_rules_25.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const $now = { toFormat: () => '2026-12-06', toMillis: () => Date.now() };
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'test' }, $now, () => one({}), Date)[0].json;
const gates = read('score_gates.js').replace('//@helpers', read('_helpers.js'));
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };

const posting = (market) => ({ job_id: 'k:1', title: 'Business Analyst', description: 'Kestrel Labs. 2 years of experience. SQL and Excel.', url: 'https://jobs.example/k1',
  job_market: market, market_rank: 1, track: 'BA', posted_date: '2026-12-06', age_days: 0, date_source: 'first seen by the agent' });
const person = (n, name, title, market) => ({ n, handle: name.toLowerCase().replace(/ /g, '-'), link: 'https://www.linkedin.com/in/' + name.toLowerCase().replace(/ /g, '-'),
  title: `${name} - ${title} - Kestrel Labs`, snippet: `${title} at Kestrel Labs. ${market === 'UK' ? 'London' : 'Dubai'}.`, prescreen: true, markets_hit: [market] });
const run = (market, people, contacts) => {
  const state = { company: 'Kestrel Labs', domain: 'kestrellabs.example', market, tracks: ['BA', 'GTM', 'STRAT'], linkedin_name: 'Kestrel Labs', startup: false,
    holds: [], stats: { llm_calls: 0 }, postings: [posting(market)], candidates: people, links: Object.fromEntries(people.map(p => [p.handle, true])),
    searches_run: [], llm_ok: true, llm_attempts: 1, llm_started_ms: Date.now(), llm_model_used: 'test',
    llm_response: { choices: [{ message: { content: JSON.stringify({ postings: [{ job_id: 'k:1', fit_score: 100, fit_reason: 'line',
      criteria: { track_match: { points: 30, evidence: 'e' }, seniority_fit: { points: 25, evidence: 'e' }, skills_overlap: { points: 25, evidence: 'e' }, domain_relevance: { points: 20, evidence: 'e' } },
      eligibility_flags: [], missing_info: [], contacts }] }) } }] } };
  return new Function('$input', '$', gates)(one(state), n => one(n === 'Config' ? C : {}))[0].json;
};
const ct = (result, name, role, rung) => ({ result, name, role, rung, evidence: 'e' });

for (const market of ['UK', 'UAE']) {
  const hm = person(1, 'Jane Fallow', 'Head of Data Analytics', market), team = person(2, 'Tom Lark', 'Senior Business Analyst', market),
    rec = person(3, 'Ann Reed', 'Talent Acquisition Partner', market);
  // all three pass: the hiring manager first, the team member second, no recruiter
  const all = run(market, [rec, team, hm], [ct(3, 'Ann Reed', 'Talent Acquisition Partner', 'recruiter'), ct(2, 'Tom Lark', 'Senior Business Analyst', 'team_lead'), ct(1, 'Jane Fallow', 'Head of Data Analytics', 'hiring_manager')]);
  const c = all.candidates_out;
  ok(c.length === 2 && c[0].contact_name === 'Jane Fallow' && !c[0].second_contact && c[1].contact_name === 'Tom Lark' && c[1].second_contact === true,
    `${market}: hiring manager first, one team member second (a note for both), no recruiter (${c.map(x => x.contact_name).join(', ')})`);
  ok(all.roles_out.length === 1 && all.roles_out[0].contact_name === 'Jane Fallow', `${market}: the Pipeline row keeps the first contact`);
  // no hiring manager: UK takes the team member, the Gulf may take the recruiter
  const noHm = run(market, [rec, team], [ct(3, 'Ann Reed', 'Talent Acquisition Partner', 'recruiter'), ct(2, 'Tom Lark', 'Senior Business Analyst', 'team_lead')]);
  const n0 = noHm.candidates_out;
  ok(n0.length === 1 && (market === 'UK' ? n0[0].contact_name === 'Tom Lark' : ['Tom Lark', 'Ann Reed'].includes(n0[0].contact_name)),
    `${market}: no hiring manager = one note, ${market === 'UK' ? 'the team member, never the recruiter' : 'a recruiter for the market may come first'} (${n0.map(x => x.contact_name).join(', ')})`);
  // only a recruiter passes: the recruiter
  const onlyRec = run(market, [rec], [ct(3, 'Ann Reed', 'Talent Acquisition Partner', 'recruiter')]);
  ok(onlyRec.candidates_out.length === 1 && onlyRec.candidates_out[0].contact_name === 'Ann Reed', `${market}: a recruiter when neither the hiring manager nor a team member passes`);
}
// the Gulf: recruiter ranks with the team (the model's order and rankOf decide), never ahead of the hiring manager
ok(C.contact_order && C.contact_order.recruiter_first_markets.includes('UAE') && !C.contact_order.recruiter_first_markets.includes('UK'), 'Config contact_order: Gulf markets may put a recruiter first; the UK may not');

// downstream: Hunter skips the second contact, Build Run Output writes its Outreach row, Parse Draft carries the flag
ok(/c\.second_contact\) hunter_note = 'not checked \(second contact/.test(read('prioritise.js')), 'Prioritise: the second contact uses no Hunter credit');
ok(/const drafted2 = rowResults\.filter\(r => r\.outreach_row && r\.second_contact/.test(read('build_run_output.js')) && /\[\.\.\.drafted\.values\(\), \.\.\.drafted2\]\.filter/.test(read('build_run_output.js')),
  'Build Run Output: the second note becomes its own Outreach row, linked to the same Pipeline ID');
ok((read('parse_draft.js').match(/second_contact: !!p\.second_contact/g) || []).length === 2, 'Parse Draft keeps second_contact on drafted and not-drafted results');

// item 2: the screening-stage question is gone everywhere
ok(!JSON.stringify(C).includes('screening stage') && C.outreach.questions.recruiter.length >= 1, 'no "Is the role still at the screening stage?" in Config');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
