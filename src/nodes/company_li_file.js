// company_li.json in files_dir, live runs only. It keeps each company's LinkedIn page slug
// (from Apify's LinkedIn results, companyLinkedinUrl, and the logged-out LinkedIn job pages the run read, topcard__org-name-link)
// and each job link's location, so the Follow-ups due link can open the company's People tab with the team words and the city.
// Read by Read Company LI just before; entries older than keep_days are dropped. Nothing here reads LinkedIn.
//@helpers
const dir = clean((CFG.sponsor_check || {}).files_dir).replace(/\/+$/, '');
const B = $('Build Run Output').first().json || {};
if (!dir || CFG.dry_run || !B.write) return [];
const keepDays = Number((CFG.followups || {}).company_li_keep_days || 180);
let store = {};
try { const b = ($input.first() || {}).binary; if (b && b.data) store = JSON.parse((await this.helpers.getBinaryDataBuffer(0, 'data')).toString('utf8')) || {}; } catch (e) { store = {}; }
if (!store || typeof store !== 'object' || Array.isArray(store)) store = {};
const companies = store.companies && typeof store.companies === 'object' ? store.companies : {};
const jobs = store.jobs && typeof store.jobs === 'object' ? store.jobs : {};
const roles = [];
for (const node of ['Source Postings', 'LinkedIn Pages']) { try { roles.push(...(($(node).first().json || {}).merged || [])); } catch (e) {} }
let added = 0, located = 0;
for (const m of roles) {
  const key = normName(coName(m.company));
  if (key && m.li_slug) { if (!companies[key] || companies[key].slug !== m.li_slug) added++; companies[key] = { slug: m.li_slug, name: coName(m.company), date: CFG.today }; }
  const loc = clean(m.location);
  if (loc) for (const u of [m.link, ...(m.links || []), m.li_link].filter(Boolean)) { const k = canonUrl(u); if (k) { if (!jobs[k]) located++; jobs[k] = { loc, date: CFG.today }; } }
}
const fresh = d => { const ms = Date.parse(String(d || '') + 'T00:00:00Z'); return Number.isFinite(ms) && (CFG.started_ms - ms) / 864e5 <= keepDays; };
for (const k of Object.keys(companies)) if (!fresh(companies[k].date)) delete companies[k];
for (const k of Object.keys(jobs)) if (!fresh(jobs[k].date)) delete jobs[k];
const out = { updated: CFG.today, run_id: CFG.run_id, companies, jobs };
return [{ json: { path: dir + '/company_li.json', companies: Object.keys(companies).length, jobs: Object.keys(jobs).length, added, located },
  binary: { data: { data: Buffer.from(JSON.stringify(out)).toString('base64'), mimeType: 'application/json', fileName: 'company_li.json' } } }];
