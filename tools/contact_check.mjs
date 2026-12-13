// Checks one found contact before it is written (3 Dec 2026): the search result must show the role's company as the
// person's current company (contactCompanyWhy in src/nodes/_helpers.js, the rule the role-first contact pick uses).
// Used by the pack task and fix runs for any contact they find by hand. Read only.
// Usage: node tools/contact_check.mjs '<company>' '<result title>' ['<subtitle>'] ['<snippet>']
//   prints "PASS" or "FAIL <reason>"; exit 1 on FAIL.
// a "poster" found by hand from a LinkedIn post must be the post's own author, and the post must
// be about this role, recent. A reshare ("reposted", "shared a post", "reshared") is not a poster: the original author is; a post
// that does not name the role's own title words, or is a month old or more, is not this role's.
// Usage: node tools/contact_check.mjs --poster '<role title>' '<post text or snippet, with its age as LinkedIn shows it>' ['<author name>']
import fs from 'node:fs';
const helpers = fs.readFileSync(new URL('../src/nodes/_helpers.js', import.meta.url), 'utf8');
export const contactCheck = (company, o) => new Function('$', 'o', 'company', helpers + '\nreturn contactCompanyWhy(o, company);')(
  () => ({ first: () => ({ json: {} }), all: () => [] }), o, company);
const POSTER_STOP = new Set(['senior', 'sr', 'junior', 'jr', 'lead', 'associate', 'i', 'ii', 'iii', 'the', 'and', 'of', 'for', 'in', 'at', 'a', 'an', 'to', 'with', 'uk', 'emea', 'london', 'remote', 'hybrid', 'ft', 'pt', 'fte', 'ftc', 'month', 'months', 'contract']);
const RESHARE = /\b(?:re-?posted|re-?shared|shared (?:a|this|their|h(?:is|er)) (?:post|job)|reposted this|repost(?:ed)? from)\b/i;
const OLD = /\b(?:([1-9]\d*)\s*(?:mo|mos|months?)\b|([1-9]\d*)\s*(?:yr|yrs|years?)\b|([5-9]|[1-9]\d)\s*(?:w|wk|wks|weeks?)\b)/i;
export const posterCheck = (role, text, author = '') => {
  const t = String(text || ''), words = String(role || '').toLowerCase().replace(/\(.*?\)/g, ' ').split(/[^a-z0-9+#]+/).filter(w => w.length > 1 && !POSTER_STOP.has(w));
  if (RESHARE.test(t)) return `a reshare (${(t.match(RESHARE) || [''])[0]}): the poster is the original post's author${author ? `, not ${author}` : ''}`;
  if (OLD.test(t)) return `the post is old (${(t.match(OLD) || [''])[0].trim()}): not this opening`;
  const low = t.toLowerCase(), miss = words.filter(w => !new RegExp('(^|[^a-z0-9])' + w.replace(/[+#]/g, '\\$&') + '([^a-z0-9]|$)').test(low));
  if (!words.length || miss.length) return `the post does not name this role (missing: ${miss.join(', ') || 'title'})`;
  return '';
};
if (process.argv[1] && process.argv[1].endsWith('contact_check.mjs') && process.argv[2] === '--poster') {
  const [role, text, author] = process.argv.slice(3);
  if (!role || !text) { console.error("usage: node tools/contact_check.mjs --poster '<role title>' '<post text>' ['<author>']"); process.exit(2); }
  const why = posterCheck(role, text, author);
  console.log(why ? 'FAIL ' + why : 'PASS'); process.exit(why ? 1 : 0);
}
if (process.argv[1] && process.argv[1].endsWith('contact_check.mjs') && process.argv[2] !== '--poster') {
  const [company, title, subtitle, snippet] = process.argv.slice(2);
  if (!company || !title) { console.error('usage: node tools/contact_check.mjs <company> <title> [subtitle] [snippet]'); process.exit(2); }
  const why = contactCheck(company, { title, subtitle: subtitle || '', snippet: snippet || '' });
  console.log(why ? 'FAIL ' + why : 'PASS');
  process.exit(why ? 1 : 0);
}
