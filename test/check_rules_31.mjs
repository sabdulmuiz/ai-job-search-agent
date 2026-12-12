// Checks the 11 Dec 2026 fix request outside n8n, on made-up companies and people.
// Usage: node test/check_rules_31.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const root = new URL('..', import.meta.url).pathname;
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };

// ---- 1. the evening backlog job reads its end date from Config (through the run guard), never a date of its own ----
{
  const script = fs.readFileSync(path.join(root, 'tools/catchup/backlog_run.sh'), 'utf8');
  ok(!/UNTIL=|20\d\d-\d\d-\d\d"/.test(script) && !/its 7 days ended/.test(script), 'backlog_run.sh keeps no end date of its own');
  const run = (page, day) => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bl1211-'));
    const dir = path.join(home, '.job-search-agent'); const bin = path.join(home, 'bin'); const la = path.join(home, 'Library/LaunchAgents');
    fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(bin); fs.mkdirSync(la, { recursive: true }); fs.mkdirSync(path.join(home, 'Library/Logs'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'token'), 'tok');
    fs.writeFileSync(path.join(la, 'test.jsa.backlog1211.plist'), '<plist/>');
    fs.writeFileSync(path.join(bin, 'curl'), `#!/bin/bash\ncat >/dev/null 2>&1 <&0 &\necho '${page}'\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'nocaff'), '#!/bin/bash\nexit 0\n', { mode: 0o755 });
    execFileSync('/bin/bash', [path.join(root, 'tools/catchup/backlog_run.sh')], { env: { PATH: bin + ':/usr/bin:/bin:/usr/sbin', HOME: home,
      JOB_AGENT_FAKE_TODAY: day, JOB_AGENT_FAKE_HM: '2013', JOB_AGENT_FAKE_CAPS: '15', JOB_AGENT_CAFFEINATE: path.join(bin, 'nocaff'),
      JOB_AGENT_BACKLOG_LABEL: 'test.jsa.backlog1211' } });
    const log = fs.readFileSync(path.join(home, 'Library/Logs/job-search-agent-backlog.log'), 'utf8');
    const kept = fs.existsSync(path.join(la, 'test.jsa.backlog1211.plist'));
    fs.rmSync(home, { recursive: true, force: true });
    return { log, kept };
  };
  let r = run('<p>Started a live run (backlog).</p>', '2026-12-10');
  ok(/backlog run started/.test(r.log) && r.kept, '10 Dec (the day the old job removed itself): the guard starts the run and the job stays');
  r = run('<p>Not started: the evening backlog run is over (its 7 days ended or the backlog is cleared).</p>', '2026-12-17');
  ok(/removing the evening backlog job/.test(r.log) && !r.kept, '17 Dec: the guard (Config backlog_run.until 2026-12-16) says it is over and the job removes itself');
}

// ---- 2-4. agencies, dropped titles named in the posting, "Vacancy:" labels ----
{
  const read = f => fs.readFileSync(path.join(root, 'src/nodes', f), 'utf8');
  const NOW = Date.parse('2026-12-11T05:00:00Z');
  const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
  const $now = { toFormat: () => '2026-12-11', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
  const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
  C.today = '2026-12-11';
  const H = new Function('$', read('_helpers.js') + '\n' + read('_sources.js') + '\nreturn { agencyWhy, tidyTitle, namedTitle, postingDroppedTitle, srcDrop, srcTextCheck };')(n => { if (n === 'Config') return one(C); throw new Error('x'); });
  ok(/recruitment agency/.test(H.agencyWhy('iXceed Solutions', 'Business Analyst (20359)', '')) && /recruitment agency/.test(H.agencyWhy('Arrows', 'SAP Supply Chain Business Analyst', ''))
    && /recruitment agency/.test(H.agencyWhy('Arrows Group', 'Analyst', '')), '2: iXceed Solutions, Arrows and Arrows Group are agencies');
  ok(/job code in the title/.test(H.agencyWhy('Northwind Talent Co', 'Business Analyst (20359)', 'Location: London. Contract: 6 months. Hybrid.')), '2: a job code in the title with "Contract: 6 months" is an agency posting');
  ok(/job code in the title/.test(H.agencyWhy('Northwind Talent Co', 'Data Analyst - Ref: BA-4471', 'Pay: £300 per day, inside IR35.')), '2: a job code with a day rate is an agency posting');
  ok(H.agencyWhy('Harbor Analytics', 'Business Analyst (20359)', 'A permanent role in our London office.') === '' && H.agencyWhy('Harbor Analytics', 'Business Analyst', 'Contract: 6 months.') === '',
    '2: a job code alone, or a contract alone, is not an agency');
  ok(H.tidyTitle('Vacancy: Marketing Automation Specialist') === 'Marketing Automation Specialist' && H.tidyTitle('Job: Data Analyst') === 'Data Analyst'
    && H.tidyTitle('Role: Revenue Analyst') === 'Revenue Analyst' && H.tidyTitle('Revenue Operations Analyst') === 'Revenue Operations Analyst' && H.tidyTitle('Job Analyst') === 'Job Analyst',
    '4: "Vacancy:", "Job:" and "Role:" labels are cut; other titles stay as written');
  const c = { title: 'Vacancy: Marketing Automation Specialist', company: 'Fenwick Institute', link: 'https://example.com/j/1', market: 'UK' };
  H.srcDrop(c);
  ok(c.title === 'Marketing Automation Specialist', '4: every source role loses the label at srcDrop');
  const tata = 'The Role: Business Systems Analyst\nWe are looking for a Business Systems Analyst to support a bespoke IT application. 3+ years in relational databases.';
  const dt = H.postingDroppedTitle('Business Analyst', tata);
  ok(dt && dt.title === 'Business Systems Analyst' && /business systems analyst/i.test(dt.word), '3: "The Role: Business Systems Analyst" under "Business Analyst" is that dropped title');
  ok(H.postingDroppedTitle('Business Analyst', 'Business Systems Analyst\nAbout the team. We build things.')?.title === 'Business Systems Analyst', '3: a first line that is only a dropped title counts too');
  ok(H.postingDroppedTitle('Business Analyst', 'The Role: Business Analyst\nYou will gather requirements.') === null
    && H.postingDroppedTitle('Business Analyst', 'Business Intelligence and Analytics team\nWe are growing.') === null
    && H.postingDroppedTitle('Business Analyst', 'About us. We are a leasing software company with offices in Malvern.') === null, '3: the same title, a team heading or a plain first sentence is not a title');
  const long = tata + ' ' + 'You will work with stakeholders across the business on requirements and testing. '.repeat(6);
  const rc = H.srcTextCheck({ title: 'Business Analyst', description: long, company: 'Tata Example' }, 'UK');
  ok(rc && rc.key === 'excluded title' && /Business Systems Analyst/.test(rc.reason), `3: a role-first role is held: "${rc && rc.reason}"`);
  const fp = read('filter_postings.js'), pj = read('parse_jobs.js');
  ok(/postingDroppedTitle\(p\.title, p\.description\)/.test(fp) && /tidyTitle\(clean\(fixText\(p\.title\)\)\)/.test(pj), '3-4: Filter Postings holds a dropped title named in the posting; Parse Jobs cuts the label');
}

// ---- 6. the run's LinkedIn open check: picks only, at most 5 pages, paced ----
{
  const cfgSrc = fs.readFileSync(path.join(root, 'src/nodes/config.js'), 'utf8');
  ok(/max_linkedin: 5,/.test(cfgSrc) && /linkedin_max_group: 0,/.test(cfgSrc), '6: open check reads at most 5 LinkedIn pages, picks only');
  const li = fs.readFileSync(path.join(root, 'src/nodes/sources_linkedin.js'), 'utf8');
  ok(/if \(!first\) await srcSleep\(srcRand\(pa, pb\) \* 1000\)/.test(li) && /linkedin_gap_s/.test(li), '6: every LinkedIn page after the first waits (pause_s), and the open check keeps linkedin_gap_s between its pages');
}

console.log(fails ? `FAILED (${fails})` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
