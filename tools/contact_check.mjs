// Checks one found contact before it is written (3 Dec 2026): the search result must show the role's company as the
// person's current company (contactCompanyWhy in src/nodes/_helpers.js, the rule the role-first contact pick uses).
// Used by the pack task and fix runs for any contact they find by hand. Read only.
// Usage: node tools/contact_check.mjs '<company>' '<result title>' ['<subtitle>'] ['<snippet>']
//   prints "PASS" or "FAIL <reason>"; exit 1 on FAIL.
import fs from 'node:fs';
const helpers = fs.readFileSync(new URL('../src/nodes/_helpers.js', import.meta.url), 'utf8');
export const contactCheck = (company, o) => new Function('$', 'o', 'company', helpers + '\nreturn contactCompanyWhy(o, company);')(
  () => ({ first: () => ({ json: {} }), all: () => [] }), o, company);
if (process.argv[1] && process.argv[1].endsWith('contact_check.mjs')) {
  const [company, title, subtitle, snippet] = process.argv.slice(2);
  if (!company || !title) { console.error('usage: node tools/contact_check.mjs <company> <title> [subtitle] [snippet]'); process.exit(2); }
  const why = contactCheck(company, { title, subtitle: subtitle || '', snippet: snippet || '' });
  console.log(why ? 'FAIL ' + why : 'PASS');
  process.exit(why ? 1 : 0);
}
