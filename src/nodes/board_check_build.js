// DAILY BOARD CHECK, step 1: one request per public job board (Greenhouse, Ashby, Lever, Workable, Pinpoint,
// SmartRecruiters) of your
// Target Companies (Careers Page or Job Link) and of your Shortlisted Pipeline rows. The boards' own APIs are free and
// need no Google search. Parked and suppressed companies are left out.
// companies' own careers sites (Careers Platform / Careers Board, or a Careers Page link to a system) are listed
// in the first item's careers_sites; Board Check reads them with the careers-site readers.
//@helpers
//@careers
const BC = CFG.board_check || {};
const started = Date.now();
// the postings seen on Pinpoint boards in earlier checks (boards_seen.json, read by Read Board Seen)
let seen = {};
try { const b = ($input.first() || {}).binary; if (b && b.data) seen = JSON.parse((await this.helpers.getBinaryDataBuffer(0, 'data')).toString('utf8')) || {}; } catch (e) { seen = {}; }
if (!BC.enabled) return [{ json: { url: '', started, seen, careers_sites: [] } }];
const E = CFG.endpoints;
const kinds = BC.boards || [];
const suppressed = new Set(readRows('Read Suppression').filter(r => lc(cellOf(r, 'Type')) === 'company').map(r => normName(cellOf(r, 'Value'))));
const boards = new Map();
const addBoard = (u, company, why, given) => {
  const b = given || boardOf(String(u || ''));
  if (!b || !kinds.includes(b[0])) return;
  // SmartRecruiters company names are case-sensitive (a lower-case name lists nothing), as in Build Job Requests
  const slug = b[0] === 'smartrecruiters' ? b[1] : lc(b[1]), key = b[0] + ':' + lc(b[1]);
  if (!boards.has(key)) boards.set(key, { ats: b[0], slug, companies: [], for_expiry: false });
  const x = boards.get(key);
  if (company && !x.companies.includes(company)) x.companies.push(company);
  if (why === 'expiry') x.for_expiry = true;
};
const sites = new Map();   // careers sites, by platform and board
const addSite = (site, company, why) => {
  if (!site || site.platform === 'google only' || !BC.careers_sites || (CFG.careers_sites || {}).enabled === false) return;
  const key = site.platform + ':' + lc(site.board) + (site.only ? ' for ' + lc(site.only) : '');
  if (!sites.has(key)) sites.set(key, { ats: site.platform, slug: site.board, site, companies: [], for_expiry: false });
  const x = sites.get(key);
  if (company && !x.companies.includes(company)) x.companies.push(company);
  if (why === 'expiry') x.for_expiry = true;
};
const BOARD_KINDS = ['greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'pinpoint'];
for (const r of readRows('Read Target Companies')) {
  const company = cellOf(r, 'Company');
  if (!company || suppressed.has(normName(company))) continue;
  if ((CFG.targets.never || []).some(x => lc(x) === lc(cellOf(r, 'Status')))) continue;
  if (!inFocus(cellOf(r, 'Market'))) continue;   // a focused run checks that market's companies only
  for (const u of [cellOf(r, 'Careers Page'), ...String(cellOf(r, 'Job Link', 'Job Links') || '').split(/[\s,;|]+/)]) addBoard(u, company, 'target');
  const plat = lc(clean(cellOf(r, 'Careers Platform'))), brd = clean(cellOf(r, 'Careers Board'));
  if (BOARD_KINDS.includes(plat) && brd) addBoard('', company, 'target', [plat, brd]);
  const st = careersSiteOf(plat, brd, cellOf(r, 'Careers Page'));
  addSite(st, company, 'target');
  // a job-system reader with a browser fallback ([browser fallback: <list address>] in Notes) stays first; the
  // browser reader also reads the fallback list each morning, and Board Check uses it only when the job system blocks
  const fb = (String(cellOf(r, 'Notes') || '').match(/\[browser fallback: ([^\]\s]+)\]/) || [])[1];
  if (st && fb && st.platform !== 'browser') { const x = sites.get(st.platform + ':' + lc(st.board) + (st.only ? ' for ' + lc(st.only) : '')); if (x) x.fallback = fb; }
}
// Shortlisted rows: their board is read to see whether the posting is still listed
for (const r of readRows('Read Pipeline')) {
  if (lc(cellOf(r, 'Status')) !== 'shortlisted') continue;
  const jid = String(cellOf(r, 'Job ID') || '').split(':');
  if (jid.length >= 3 && kinds.includes(jid[0])) {
    const key = jid[0] + ':' + lc(jid[1]);
    if (!boards.has(key)) boards.set(key, { ats: jid[0], slug: lc(jid[1]), companies: [], for_expiry: true });
    boards.get(key).for_expiry = true;
  } else if (jid.length >= 3 && CAREERS_READERS[jid[0]]) continue;   // careers sites list only part of their jobs (your markets, a few pages): no expiry from them
  else for (const u of [cellOf(r, 'Job Link'), cellOf(r, 'Apply Link')]) addBoard(u, '', 'expiry');
}
// same-company sweep (the user, 3 Dec 22:33). Companies with a Pipeline row added or applied to in the last recent_days (not
// closed): their board or careers site is read today, and Board Check keeps their other on-track roles within the sweep's window.
// Boards come from Target Companies (above), the row's own Job Link / Apply Link, or, with none known, one read of the company's
// Careers Page, careers.<domain> or <domain>/careers (at most discover_max a run; free, paced, a block is left alone).
const SW = CFG.same_company_sweep || {};
const sweep = [], sweep_found = [], sweep_none = [];
let sweepBlocked = [];
if (SW.enabled) {
  const closed = (CFG.closed_statuses || []).map(lc), byCo = new Map();
  for (const r of readRows('Read Pipeline')) {
    const co = cellOf(r, 'Company'), k = normName(co), st = lc(cellOf(r, 'Status'));
    if (!k || closed.includes(st) || suppressed.has(k)) continue;
    const t = Math.max(...['Date Added', 'Applied Date'].map(x => toMs(cellOf(r, x))).filter(Number.isFinite), -Infinity);
    if (!Number.isFinite(t) || daysAgo(t) > Number(SW.recent_days || 14)) continue;
    if (!inFocus(cellOf(r, 'Market'))) continue;
    const prev = byCo.get(k);
    if (!prev || t > prev.t) byCo.set(k, { k, company: co, id: cellOf(r, 'ID'), t, links: [cellOf(r, 'Job Link'), cellOf(r, 'Apply Link')].filter(Boolean) });
    else prev.links.push(...[cellOf(r, 'Job Link'), cellOf(r, 'Apply Link')].filter(Boolean));
  }
  const tcBy = new Map(readRows('Read Target Companies').map(r => [normName(cellOf(r, 'Company')), r]));
  // a careers site whose Careers Board says "blocked <date>: <platform> <board>" is never read by the
  // sweep, and a company whose own Careers Board says blocked gets no careers-site read or careers-page try from it
  const blockedSites = new Set();
  for (const r of tcBy.values()) { const m = clean(cellOf(r, 'Careers Board')).match(/blocked\s+\d{4}-\d{2}-\d{2}:\s*(\S+)\s+(\S+)/i); if (m) blockedSites.add(lc(m[1]) + ' ' + lc(m[2])); }
  const coBlocked = tc => !!tc && /\bblocked\b/i.test(clean(cellOf(tc, 'Careers Board')));
  const siteBlocked = d => blockedSites.has(lc(d.platform) + ' ' + lc(d.board));
  const sweep_blocked = [];
  const hasSource = c => [...boards.values(), ...sites.values()].some(x => (x.companies || []).some(n => normName(n) === c.k));
  const get = careersGet(o => this.helpers.httpRequest(o));
  let tries = 0;
  for (const c of [...byCo.values()].sort((a, b) => b.t - a.t)) {   // newest Pipeline row first, so tonight's picks get the discovery tries
    const tc = tcBy.get(c.k), name = tc ? cellOf(tc, 'Company') : c.company;
    if (tc && (CFG.targets.never || []).some(x => lc(x) === lc(cellOf(tc, 'Status')))) continue;
    sweep.push({ k: c.k, company: name, via_id: c.id });
    const blk = coBlocked(tc);
    for (const u of c.links) {
      addBoard(u, name, 'sweep');
      const d = isLinkedInJob(u) ? null : careersPlatform(u, '');
      if (d && d.board && CAREERS_READERS[d.platform]) { if (blk || siteBlocked(d)) { sweep_blocked.push(name); continue; } addSite({ platform: d.platform, board: d.board }, name, 'sweep'); }
    }
    if (hasSource(c)) continue;
    if (blk) { sweep_blocked.push(name); continue; }
    const page = tc ? clean(cellOf(tc, 'Careers Page')) : '', dom = tc ? lc(clean(cellOf(tc, 'Website Domain', 'Domain'))).replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '') : '';
    const urls = [...new Set([page, dom && `https://careers.${dom}/`, dom && `https://${dom}/careers`].filter(u => u && /^https?:\/\//.test(u) && !/linkedin\.com/i.test(u)))];
    let found = null;
    for (const u of urls) {
      if (tries >= Number(SW.discover_max || 8)) break;
      tries++;
      let html = '';
      try { html = String(await get(u, { text: true }) || ''); } catch (e) { if (String(e.message || '').startsWith(CS_BLOCKED)) break; continue; }
      const d = careersPlatform(u, html);
      if (!d || !d.board) continue;
      if (BOARD_KINDS.includes(d.platform) && kinds.includes(d.platform)) { addBoard('', name, 'sweep', [d.platform, d.board]); found = { ...d, from: u }; break; }
      if (CAREERS_READERS[d.platform] && siteBlocked(d)) { sweep_blocked.push(name); break; }
      if (CAREERS_READERS[d.platform] && !/^own site$/.test(d.platform)) { addSite({ platform: d.platform, board: d.board }, name, 'sweep'); found = { ...d, from: u }; break; }
    }
    if (found) sweep_found.push({ company: name, platform: found.platform, board: found.board, from: found.from });
    else sweep_none.push(name);
  }
  sweepBlocked = [...new Set(sweep_blocked)];
}
const out = [...boards.values()].map(b => {
  const s = encodeURIComponent(b.slug);
  // the light lists (no job descriptions where the board allows it): IDs, titles, places and first-published dates are enough
  const url = b.ats === 'greenhouse' ? `${E.greenhouse}/${s}/jobs`
    : b.ats === 'lever' ? `${E.lever}/${s}?mode=json`
    : b.ats === 'ashby' ? `${E.ashby}/${s}`
    : b.ats === 'pinpoint' ? E.pinpoint.replace('{slug}', s)
    : b.ats === 'smartrecruiters' ? `${E.smartrecruiters}/${s}/postings?limit=100`
    : `${E.workable}/${s}`;
  return { json: { ...b, url, started } };
});
const careers_sites = [...sites.values()];
if (out.length) Object.assign(out[0].json, { seen, careers_sites, sweep, sweep_found, sweep_none, sweep_blocked: sweepBlocked });
return out.length ? out : [{ json: { url: '', started, seen, careers_sites, sweep, sweep_found, sweep_none, sweep_blocked: sweepBlocked } }];
