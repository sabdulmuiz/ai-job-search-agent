// One or more UK SOC 2020 codes from src/data/uk_soc.json: level, table, new-entrant minimum (base pay), the Temporary Shortage
// List, roughly how many Skilled Worker visas a year. Reads only the local file. Used by the uk-sponsor-check and interview-prep skills.
//   node tools/uk_job_code.mjs 2431 [3549 ...] [--json]
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const soc = JSON.parse(fs.readFileSync(path.join(root, 'src/data/uk_soc.json'), 'utf8'));
const FLOOR = 33400;
const codes = process.argv.slice(2).filter(a => /^\d{4}$/.test(a));
if (!codes.length) { console.error('usage: node tools/uk_job_code.mjs <4-digit code> [...] [--json]'); process.exit(1); }
const gbp = n => '£' + Math.round(n).toLocaleString('en-GB');
const out = codes.map(c => {
  const e = soc.codes[c];
  if (!e) return { code: c, found: false };
  const rqf6 = e.level === 'rqf6', tsl = !!(e.tsl && e.tsl.on);
  const min = Math.max(FLOOR, e.new_entrant_rate || e.going_rate || 0);
  return { code: c, found: true, title: e.title, level: rqf6 ? 'RQF 6+' : 'RQF 3-5', table: e.table || '', tsl, tsl_until: tsl ? e.tsl.until : '',
    new_applicant: rqf6 ? `sponsorable: new-entrant minimum ${gbp(min)} base pay`
      : tsl ? `sponsorable only while on the Temporary Shortage List (to ${e.tsl.until}): minimum ${gbp(min)} base pay; no partner or children can join`
        : 'the employer cannot sponsor a new applicant under this code',
    min_base: rqf6 || tsl ? min : null, grants_last_year: e.grants_last_year || null };
});
if (process.argv.includes('--json')) console.log(JSON.stringify({ tables_of: String((soc.source || {}).public_updated_at || '').slice(0, 10), codes: out }, null, 1));
else {
  console.log(`Appendix Skilled Occupations, tables of ${String((soc.source || {}).public_updated_at || '?').slice(0, 10)}`);
  for (const o of out) console.log(o.found ? `${o.code} ${o.title}: ${o.level}${o.table ? ' (Table ' + o.table + ')' : ''}. New applicant: ${o.new_applicant}.${o.grants_last_year ? ` About ${o.grants_last_year} Skilled Worker visas last year.` : ''}` : `${o.code}: not in the official list`);
}
