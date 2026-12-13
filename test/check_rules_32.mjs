// Fix request 13 Dec 2026: the hand-found poster check (section 5). Fictional names only.
import fs from 'node:fs';
import { posterCheck } from '../tools/contact_check.mjs';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
ok(/reshare/.test(posterCheck('Data Business Analyst', 'Alex Example reposted this. Jamie Sample, RPO Lead: We are hiring a Data Business Analyst! 2d', 'Alex Example')), 'poster: a reshare is not the poster');
ok(/old/.test(posterCheck('Data Business Analyst', 'We are hiring a Data Business Analyst in Solihull. 2mo', '')), 'poster: a post two months old is not this opening');
ok(/does not name this role \(missing: data\)/.test(posterCheck('Data Business Analyst', 'We are hiring a Business Analyst in Solihull. 3d')), 'poster: a post about another BA role is not this one');
ok(posterCheck('Data Business Analyst', 'Hiring! Our team is looking for a Data Business Analyst to join us in Solihull. 4d') === '', 'poster: the author of a recent post naming the role passes');
ok(posterCheck('Senior Revenue Operations Analyst (12 month FTC)', 'I am hiring a Revenue Operations Analyst for my team. 1w') === '', 'poster: seniority words and brackets are not needed in the post');
// section 6: Indeed sends at most max_queries searches a run, going round a longer list by day
{
  const SP = fs.readFileSync(new URL('../src/nodes/sources_plan.js', import.meta.url), 'utf8'), CF = fs.readFileSync(new URL('../src/nodes/config.js', import.meta.url), 'utf8');
  ok(/query: JSON\.stringify\(indeedRun\(market\)\)/.test(SP) && /max_queries: 12/.test(CF), 'Indeed: the run sends indeedRun (at most 12 searches)');
  const indeedRun = new Function('I', 'indeedQ', 'xlDate', 'today', SP.match(/const indeedRun = [\s\S]*?\};/)[0] + '\nreturn indeedRun;');
  const list = Array.from({ length: 25 }, (_, i) => 'q' + i);
  const days = [46369, 46370, 46371].map(d => indeedRun({ max_queries: 12 }, () => list, x => x, d)('UK'));
  ok(days.every(d => d.length === 12) && new Set(days.flat()).size === 25, 'Indeed: 12 a run, the 25 titles all covered in three days');
  ok(indeedRun({ max_queries: 12 }, () => list.slice(0, 11), x => x, 46369)('UAE').length === 11, 'Indeed: a list of 12 or fewer goes whole');
}

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
