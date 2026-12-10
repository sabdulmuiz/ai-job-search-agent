// ROLE-FIRST CONTACTS, step 3: code picks a contact for each Tier A role still without one from the search's
// LinkedIn results (no second model call). A person counts only when the result names this company, shows them working there
// now (contactCompanyWhy, 3 Dec 2026: the employer the result shows must be this company; named only in the snippet is not
// enough), is not marked former, is shown in the role's market (Remote and Other are not
// checked) and passes the team and region checks (contactTeamWhy, contactRegionWhy). Someone in the role's own function
// (contact_functions) comes first. A role with nobody keeps the reason in Notes; it may still get the Hunter fallback.
// when no one in the team qualifies, a recruiter or talent partner at the company now, shown in
// the role's market (and its region), is the contact instead.
//@helpers
const B = $('RF Contact Search Build').first().json || {};
const s = B;   // the company's state (the Serper node's output is only the search reply)
const searched = !!B.rf_search;
let res = {};
if (searched) { try { res = $('Serper RF Contact Search').first().json || {}; } catch (e) { res = {}; } }
const roles_out = (s.roles_out || []).map(r => ({ ...r }));
const candidates_out = [...(s.candidates_out || [])];
let contact_needed = [...(s.contact_needed || [])];
const stats = { ...(s.stats || {}), serper_searches: ((s.stats || {}).serper_searches || 0) + (searched ? 1 : 0) };
let contactFound = s.contact_found || 0;
const coWords = lc(s.linkedin_name || s.company).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !['the', 'and', 'inc', 'ltd', 'llc', 'group', 'company'].includes(w));
const FORMER = /\b(ex|former|formerly|previously|past)[\s-]/i;
const RECRUITER = CONTACT_HR;   // recruiters, talent and HR (an "HCM Specialist" is a recruiter-type contact)
const recruiterOk = !!(((CFG.sources || {}).role_first) || {}).recruiter_fallback;
// a LinkedIn name without direction marks, a second name in quotes or brackets, or other scripts (a name followed by the same name in Arabic, in quotes)
const personName = t => clean(String(t || '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\u201c"\u00ab(\[][^\u201d"\u00bb)\]]*[\u201d"\u00bb)\]]/g, ' ')
  .replace(/[^\p{Script=Latin}\s.'-]/gu, ' '));
const results = (res.organic || []).map(o => {
  const handle = handleOf(String(o.link || '').split('?')[0]);
  const text = [o.title, o.subtitle, o.snippet].filter(Boolean).join(' ');
  const parts = clean(o.title || '').replace(/\s*\|\s*LinkedIn.*$/i, '').split(/\s+[-–|]\s+/);
  return { o, handle, text, name: personName(parts[0] || ''), role: clean(parts[1] || ''), head: [o.title, String(o.subtitle || '').split('·')[0]].join(' | ') };
}).filter(x => x.handle && x.name.split(/\s+/).length >= 2);
const judge = r => {
  const p = (s.postings || []).find(x => x.url === r.job_link) || {};
  const fnWords = (CFG.contact_functions || {})[r.track] || [];
  return results.map(x => {
    let w = '';
    const cw = coWords.length ? contactCompanyWhy(x.o, coWords.join(' ')) : 'no company to check';   // current company must match
    if (!coWords.length || !coWords.every(c => hasWord(x.text, c))) w = 'company not named';
    else if (FORMER.test(x.text)) w = 'not shown working there now';
    else if (cw) w = `not shown working there now (${cw})`;
    else if (!['Remote', 'Other'].includes(r.market) && !((CFG.markets[r.market] || {}).aliases || []).some(a => hasWord(x.text, a)) && !recruiterCovers(x.head, r.market)) w = `not shown in ${r.market}`;
    else if (contactRetail(x.head)) w = `a "${contactRetail(x.head)}" title is not a hiring contact`;
    else if (contactNoTitle(x.role)) w = 'no job title shown (a LinkedIn tagline only)';   // 19 Nov 2026 (Pinecrest Finance)
    else if (RECRUITER.test(x.role || x.head)) w = !recruiterOk ? 'a recruiter' : contactRegionWhy(x.head, r.market, p.job_region, `${r.role} ${p.location || ''}`) || '';
    else w = contactTeamWhy(x.head, r.role, r.track) || contactRegionWhy(x.head, r.market, p.job_region, `${r.role} ${p.location || ''}`) || '';
    return { ...x, w, fn: fnWords.some(k => hasWord(x.role || x.head, k)) ? 1 : 0, rec: RECRUITER.test(x.role || x.head) ? 1 : 0 };
  });
};
const secondFor = new Set(((B.rf_search || {}).second_for) || []);
const need2 = new Set(rfNeedsSecond(s).map(r => r.job_link));
for (const r of roles_out) {
  if (r.tier !== 'A' || r.contact_name) continue;
  if (!searched) { r.contact_why = `No contact: no usable job poster, and ${B.rf_skip || 'no search was made'}.`; continue; }
  const ok = judge(r);
  const best = ok.filter(x => !x.w).sort((a, b) => a.rec - b.rec || b.fn - a.fn)[0];
  if (!best) {
    const reasons = [...new Set(ok.map(x => x.w))].slice(0, 3).join('; ');
    r.contact_why = `No contact: no usable job poster; one Google search found ${results.length} profiles, none qualified${reasons ? ` (${reasons})` : ''}.`;
    continue;
  }
  const nameParts = best.name.split(' ');
  Object.assign(r, { contact_name: best.name, first_name: nameParts[0], last_name: nameParts.slice(1).join(' '), contact_role: best.role, contact_rung: best.rec ? 'recruiter (role-first fallback, picked by code)' : 'role-first search (picked by code)',
    linkedin_url: 'https://www.linkedin.com/in/' + best.handle, linkedin_handle: best.handle,
    contact_exception: !['Remote', 'Other'].includes(r.market) && !((CFG.markets[r.market] || {}).aliases || []).some(a => hasWord(best.text, a)) ? `a recruiter covering ${recruiterCovers(best.head, r.market)}` : '', match_reason: `Google result names ${s.company}${best.rec ? `; a recruiter: no one in the role's team qualified` : best.fn ? ', in the role\'s function' : ''}.` });
  delete r.contact_why;
  candidates_out.push(r); contactFound++;
  contact_needed = contact_needed.filter(x => x.job_link !== r.job_link);
}
// the second note for a role whose contact is its job poster: one person in the role's own team (never a
// recruiter, never the poster), from the same search. None passing, or no search (the cap): the role keeps its poster only.
for (const r of roles_out) {
  if (!need2.has(r.job_link)) continue;
  const first = candidates_out.find(c => c.job_link === r.job_link && !c.second_contact);
  if (!first) continue;
  if (!searched || !secondFor.has(r.job_link)) { stats.rf_second_skipped = (stats.rf_second_skipped || 0) + 1; continue; }
  const team = judge(r).filter(x => !x.w && !x.rec && x.handle !== first.linkedin_handle && lc(x.name) !== lc(first.contact_name)).sort((a, b) => b.fn - a.fn)[0];
  if (!team) { stats.rf_second_none = (stats.rf_second_none || 0) + 1; continue; }
  const n2 = team.name.split(' ');
  candidates_out.push({ ...first, second_contact: true, contact_name: team.name, first_name: n2[0], last_name: n2.slice(1).join(' '), contact_role: team.role,
    contact_rung: 'team (role-first search, picked by code)', linkedin_url: 'https://www.linkedin.com/in/' + team.handle, linkedin_handle: team.handle,
    contact_exception: '', match_reason: `Google result names ${s.company}; one person in the role's own team (second note)` });
  stats.rf_second = (stats.rf_second || 0) + 1;
}
return [{ json: { ...s, roles_out, candidates_out, contact_needed, contact_found: contactFound, stats } }];
