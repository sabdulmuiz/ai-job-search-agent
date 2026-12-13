// ---- job sources (Batch C, score-v21): alert emails, Apify, JSearch, LinkedIn's public search ----
// Shared by the source nodes (Plan Sources ... Sources Done). Every role found becomes a "candidate" in one shape:
// { source, found_by, link, li_link, job_key, title, company, location, market, description, date_ms, date_source,
//   date_trusted, poster, salary, notes }. Code decides everything: tracks, markets, dates and duplicates.
const SRC = CFG.sources || {};
const SRC_LABELS = { li_alert: 'LinkedIn alert', indeed_alert: 'Indeed alert', gulftalent_alert: 'GulfTalent alert', naukrigulf_alert: 'Naukrigulf alert',
  bayt_alert: 'Bayt alert', glassdoor_alert: 'Glassdoor alert', apify_li: 'Apify LinkedIn', apify_indeed: 'Apify Indeed', jsearch: 'JSearch', li_search: 'LinkedIn search', career_sites: 'Career sites (trial)' };
// one item of alfalfa's Career Site Jobs Scraper -> a source candidate (null without a title, company or link)
const srcCareerSite = x => {
  const link = srcCleanLink(clean(x.url || x.apply_url || ''));
  const company = clean(x.organization || '') || clean(x.domain_derived || '').replace(/^www\./, '').split('.')[0];
  const title = clean(x.title || '');
  if (!link || !title || !company) return null;
  const loc = [].concat(x.locations_normalized || x.locations || []).map(l => typeof l === 'string' ? l : clean(l && (l.name || l.address || ''))).filter(Boolean).join('; ');
  const posted = srcMs(x.date_posted);
  const remote = lc(x.work_arrangement || '') === 'remote' || /TELECOMMUTE/i.test(x.location_type || '');
  const sal = clean(x.salary_text || '') || (x.salary && x.salary.value ? clean([x.salary.currency, x.salary.value.minValue, x.salary.value.maxValue && '- ' + x.salary.value.maxValue, x.salary.value.unitText && 'per ' + lc(x.salary.value.unitText)].filter(Boolean).join(' ')) : '');
  return { source: 'career_sites', link, company_link: link, title, company, location: loc, ...srcMarket(loc, remote),
    description: clean(x.description_text || stripHtml(x.description_html || '')).slice(0, 6000),
    date_ms: posted, date_source: posted != null ? `career site ${clean(x.source || '')} date_posted (Apify career-site trial${x.date_posted_approximate ? ', approximate' : ''})` : 'none',
    date_trusted: posted != null && !x.date_posted_approximate, salary: sal, cs_source: clean(x.source || '') };
};
const srcEnt = s => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
// One rule for every reader (alert senders, Apify, Indeed, JSearch, the LinkedIn search): with a Market Focus set, a source
// runs only when the focus is one of its markets (an empty list = every market). A mixed source still runs; its roles
// outside the focus are dropped later, as before.
const srcServes = markets => { const f = runFocus(); const m = [].concat(markets || []).filter(Boolean); return !f || !m.length || m.includes(f); };
// a search's markets: its markets or market, plus every market whose country code it asks for (JSearch's Gulf search)
const srcMarketsOf = s => { const out = new Set([].concat(s.markets || [], s.market || []).filter(Boolean));
  for (const c of [].concat(s.country || [])) for (const [m, v] of Object.entries(CFG.markets || {})) if (v && v.gl && lc(v.gl) === lc(c)) out.add(m);
  return [...out]; };
// the Runs column of each source skipped by the focus ("skipped (focus)" there and on the Dashboard, never a 0)
const SRC_RUN_KEY = { 'LinkedIn alerts': 'src_li_alert', 'Indeed alerts': 'src_indeed_alert', 'GulfTalent alerts': 'src_gulftalent_alert', 'Naukrigulf alerts': 'src_naukrigulf_alert',
  'Bayt alerts': 'src_bayt_alert', 'Apify LinkedIn': 'src_apify_li', 'Apify Indeed': 'src_apify_indeed', JSearch: 'src_jsearch', 'LinkedIn search': 'src_li_search' };
// Naukrigulf wraps each job in a sign-in redirect (naukrigulf.com/dl?data=...&redirect=...rUrl=<job>), encoded several
// times: only the rUrl job address is kept, never the redirect or its login token
const srcNgUnwrap = u => {
  if (!/naukrigulf\.com\/(?:dl|.*mailerLogin)|rUrl(?:=|%3D)/i.test(u)) return u;
  let d = u;
  for (let i = 0; i < 5; i++) { const m = d.match(/rUrl=(https?:\/\/(?:www\.)?naukrigulf\.com\/[^?&#"\s]*-jid-\d+)/i); if (m) return m[1];
    let n; try { n = decodeURIComponent(d); } catch (e) { break; } if (n === d) break; d = n; }
  return u;
};
// Outlook wraps links (Safe Links): the real link is its url= parameter
const srcUnwrap = u => { u = srcEnt(u).trim(); const s = u.match(/safelinks\.protection\.outlook\.com\/?\?(?:[^#]*&)?url=([^&]+)/i); if (s) { try { u = decodeURIComponent(s[1]); } catch (e) {} }
  u = srcNgUnwrap(u); const g = googleRedirect(u); return g === null ? u : g; };   // a Google redirect gives its real link, or '' (never a posting)
// a job link without sign-in tokens or tracking: GulfTalent's jwt (a sign-in token) is never kept
const srcCleanLink = u => {
  u = srcUnwrap(u);
  const li = linkedInJobId(u);
  if (/linkedin\.com/i.test(u) && li) return `https://www.linkedin.com/jobs/view/${li}/`;
  const jk = (u.match(/[?&](?:jk|vjk)=([a-f0-9]{8,})/i) || [])[1];
  if (/indeed\./i.test(u) && jk) { const cc = (u.match(/^https?:\/\/([a-z]{2})\.indeed\.com/i) || [])[1]; return `https://${cc ? lc(cc) : 'www'}.indeed.com/viewjob?jk=${lc(jk)}`; }
  // Indeed's sponsored jobs in alert emails link to pagead/clk with an ad ID and no job ID; the ad and its
  // click check are kept, the alert ID (alid), the tracking token (tmtk) and the rest dropped
  const ad = /indeed\./i.test(u) && /\/pagead\/clk/i.test(u) ? (u.match(/[?&]ad=([A-Za-z0-9_-]{10,})/) || [])[1] : '';
  if (ad) { const cc = (u.match(/^https?:\/\/([a-z]{2})\.indeed\.com/i) || [])[1];
    const keep = ['mo', 'ad', 'xkcb', 'camk', 'jsa'].map(k => (u.match(new RegExp('[?&](' + k + '=[^&#]*)')) || [])[1]).filter(Boolean);
    return `https://${cc ? lc(cc) : 'www'}.indeed.com/pagead/clk?${keep.join('&')}`; }
  if (/gulftalent\.com|naukrigulf\.com|bayt\.com/i.test(u)) return u.split(/[?#]/)[0];
  // a Glassdoor alert link carries tracking and a user ID; only the job listing ID is kept
  const gd = (u.match(/^https?:\/\/(?:www\.)?(glassdoor\.[a-z.]+)\/[^\s"]*?[?&](?:jl|jobListingId)=(\d{6,})/i) || []);
  if (gd[2]) return `https://www.${lc(gd[1])}/job-listing/j?jl=${gd[2]}`;
  return cleanLink(u).replace(/([?&])(jwt|token|auth|sig|signature|session)=[^&#]*/gi, '$1').replace(/[?&]+$/, '');
};
// one key per posting: a board job ID, a LinkedIn or Indeed job ID, else the clean link
const srcJobKey = u => {
  const b = boardPostingId(u); if (b) return b.join(':').toLowerCase();
  const li = /linkedin\.com/i.test(u) ? linkedInJobId(u) : ''; if (li) return 'linkedin:' + li;
  const jk = /indeed\./i.test(u) ? (String(u).match(/[?&](?:jk|vjk)=([a-f0-9]{8,})/i) || [])[1] : ''; if (jk) return 'indeed:' + lc(jk);
  const ad = /indeed\./i.test(u) && /\/pagead\/clk/i.test(u) ? (String(u).match(/[?&]ad=([A-Za-z0-9_-]{10,})/) || [])[1] : ''; if (ad) return 'indeed:ad:' + ad;   // 12 Dec 2026 (fix c)
  const id = (String(u).match(/(?:gulftalent\.com\/.*-|naukrigulf\.com\/.*-jid-|bayt\.com\/.*-)(\d{4,})/i) || [])[1];
  if (id) return hostOf(u).split('.').slice(-2, -1)[0] + ':' + id;
  const gd = (String(u).match(/glassdoor\.[a-z.]+\/[^\s"]*?[?&](?:jl|jobListingId)=(\d{6,})/i) || [])[1]; if (gd) return 'glassdoor:' + gd;
  return canonUrl(u);
};
// company + title + place: the same job on two sites
const srcNorm = t => lc(t).replace(/\(.*?\)|[^\p{L}\p{N}& ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const srcFuzzy = c => [dupCoKey(c.company), srcNorm(c.title), srcNorm(String(c.location || '').split(/[,;|]/)[0])].join('|');
// "3 days ago", "just posted", "30+ days ago" -> days
const srcAgoDays = s => { s = lc(s); if (/just posted|today|hours? ago|minutes? ago|new\b/.test(s)) return 0; if (/yesterday/.test(s)) return 1;
  const gd = s.match(/^(\d+)\s*(h|d)\+?$/); if (gd) return gd[2] === 'h' ? 0 : Number(gd[1]);   // Glassdoor writes "22h", "4d", "30d+"
  const m = s.match(/(\d+)\+?\s*(day|week|month)s?\s+ago/); return m ? Number(m[1]) * { day: 1, week: 7, month: 30 }[m[2]] : null; };
const srcRelMs = s => { const m = lc(s).match(/(\d+)\s+(minute|hour|day|week|month)s?\s+ago/); return m ? CFG.started_ms - Number(m[1]) * { minute: 6e4, hour: 36e5, day: 864e5, week: 6048e5, month: 2592e6 }[m[2]] : null; };
const srcMs = v => { if (v == null || v === '') return null; if (typeof v === 'number') return v < 1e11 ? v * 1000 : v; const t = Date.parse(String(v)); return Number.isFinite(t) ? t : null; };

// one alert email -> its job cards. Job links are marked, the rest becomes lines; a card is the lines after its link
// (a link repeated around one card counts once). Each site writes title, company and place in that order; LinkedIn
// writes "Company · Place" on one line.
// the email's footer and its alert settings end the last card: before this the last card of every alert took
// the footer (unsubscribe text, the company's address, the line naming the account holder) as its "description", and Indeed's is
// over the 600-character text rule. A line matching this ends the card; lines after it belong to no card until the next job link.
const ALERT_FOOTER = /^(?:unsubscribe\b|manage (?:this |your )?(?:job )?alerts?\b|manage your email|edit (?:this )?alert\b|install linkedin widgets|stay updated at a glance|this (?:e-?mail|mail|message) (?:was|is) (?:intended|sent|meant) for\b|you are receiving\b|you received this (?:e-?mail|mail)\b|you(?:'re| are) receiving this\b|learn why we included this|©|\(c\) \d{4}|copyright\b|privacy policy\b|terms (?:of use|& conditions|and conditions)\b|view jobs: since\b|see all jobs\b|see more jobs\b|view all jobs\b|show more jobs\b|do you find these jobs relevant|these jobs are based on your alert|salaries estimated if unavailable|do not share this email|this email contains secure links|important: this email contains|we(?:'|’)re committed to bringing you|get the [a-z.]+ app\b|download the [a-z.]+ app\b|applies are a click away|alert frequency\b|questions\? contact|help center\b|\u00b9 displayed here are)/i;
const ALERT_NOISE = /^(easy apply|easily apply|actively recruiting|promoted|new|apply now|view job|view all.*|see all jobs.*|urgently hiring|be an early applicant|responsive employer|hiring multiple candidates|\d+\+? (connections?|school alumni|alumni|applicants?)( .*)?|\d+ (company )?alumni( .*)?|.*\bapplicants?\b.*|[\s­͏‌]*)$/i;
const ALERT_SALARY = /(?:\$|£|€|\b(?:aed|sar|qar|omr|pkr|rs\.?|usd|gbp|eur)\s?)[\d,.]+|\b\d[\d,.]*\s*(?:k\b|a (?:month|year|hour|day))|\bper (?:month|year|annum|hour)\b/i;
const ALERT_YEARS = /^\d+\s*(?:-\s*\d+\s*|\+\s*)?years?(?:\(s\))?$/i;
const ALERT_MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const srcPostedOn = l => { const m = String(l).match(/^posted on\s+(\d{1,2})\s+([a-z]{3})[a-z]*\s+(\d{2}|\d{4})$/i); if (!m || ALERT_MON[lc(m[2])] == null) return null;
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]); const t = Date.UTC(y, ALERT_MON[lc(m[2])], Number(m[1]));
  return Math.max(0, Math.floor(((CFG.started_ms || Date.now()) - t) / 864e5)); };
// an alert's set-up email ("Your new <X> job alert is ready", "... is now active", "alert created", "confirm
// your job alert") is not an alert: it is skipped and never counted in the per-sender line. Returns the reason, or ''.
const SRC_CONFIRM = /\bis now active\b|\bjob alert is (?:active|ready|set up|live)\b|\byour new\b.{0,80}\b(?:job )?alert\b|\balert (?:has been )?(?:created|set up|saved|activated)\b|\bconfirm your (?:job )?alert\b|^welcome to\b|\byou(?:'ve| have) (?:created|set up|subscribed to) (?:a |an |your )?(?:new )?(?:job )?alert\b/i;
const srcConfirmation = (subject, html = '') => SRC_CONFIRM.test(String(subject || '')) ? 'set-up email (subject)' : '';
const alertCards = (html, linkRx, opts = {}) => {
  const rx = linkRx instanceof RegExp ? linkRx : new RegExp(linkRx, 'i');
  let h = String(html || '').replace(/<style[\s\S]*?<\/style>|<head[\s\S]*?<\/head>/gi, ' ');
  h = h.replace(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/gi, (x, u) => { const v = srcUnwrap(u); return rx.test(v) ? `\n@@LINK ${v}@@\n` : ' '; });
  h = h.replace(/<(br|\/a|\/p|\/div|\/td|\/tr|\/h\d|\/li|\/table|\/span)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ');
  const lines = srcEnt(h).split('\n').map(s => s.replace(/[\s­͏​-‍﻿]+/g, ' ').trim()).filter(Boolean);
  const cards = [];
  let cur = null;
  for (const line of lines) {
    const m = line.match(/^@@LINK (.+)@@$/);
    if (m) { const key = srcJobKey(m[1]); if (cur && cur.key === key) continue; cur = { link: m[1], key, lines: [] }; cards.push(cur); continue; }
    if (cur && ALERT_FOOTER.test(line)) { cur = null; continue; }   // the footer belongs to no card
    if (cur && cur.lines.length < 80) cur.lines.push(line);   // the rest of a card is kept (alert_text) when the alert carries the description
  }
  const seen = new Set();
  return cards.filter(c => !seen.has(c.key) && seen.add(c.key)).map(c => {
    let ago = null, salary = '';
    const text = [];
    for (const l of c.lines) {
      if (ago == null && srcAgoDays(l) != null && (/ago|posted|today|yesterday/i.test(l) || (opts.company_first && /^\d+\s*[hd]\+?$/i.test(l))) && l.length < 40) { ago = srcAgoDays(l); continue; }
      if (opts.company_first && /^\d(?:\.\d)?\s*★$/.test(l)) continue;   // Glassdoor's company rating
      // Glassdoor's own estimate is not the posting's pay; an "(Employer Est.)" range is the employer's
      if (opts.company_first && /\((?:Glassdoor|Employer) Est\.\)/i.test(l) && l.length < 80) { if (!salary && /Employer Est/i.test(l)) salary = clean(l.replace(/\(Employer Est\.\)/i, '')); continue; }
      const po = ago == null && l.length < 40 ? srcPostedOn(l) : null;   // Naukrigulf: "Posted on 25 Nov 26"
      if (po != null) { ago = po; continue; }
      if (ALERT_YEARS.test(l)) continue;                                  // Naukrigulf: "2 - 3 Year(s)" is experience, not the place
      if (!salary && ALERT_SALARY.test(l) && l.length < 80) { salary = l; continue; }
      if (ALERT_NOISE.test(l)) continue;
      text.push(l);
    }
    let [title = '', company = '', location = ''] = text;
    if (opts.company_first) [company, title] = [title, company];   // Glassdoor writes the company first, then the title and place
    const dot = company.split(/\s+[·•|]\s+/);
    if (dot.length > 1) { company = dot[0]; location = dot.slice(1).join(', '); }
    title = clean(title).replace(/^(?:easy\s+)?apply\s+(?=\S)/i, '').replace(/\s+(?:easy\s+)?apply$/i, '');   // Bayt's button text ("Apply ... Apply")
    return { link: c.link, key: c.key, title: clean(title).slice(0, 160), company: clean(company).slice(0, 120), location: clean(location).slice(0, 120), ago_days: ago, salary,
      alert_text: text.slice(3).join('\n').slice(0, 20000) };
  }).filter(c => c.title && c.title.length > 2);
};

// LinkedIn's public job search page (logged out): each card's job ID, title, company, place and date
const parseLiSearch = html => {
  const out = [];
  for (const blk of String(html || '').split(/<li\b/i).slice(1)) {
    const id = (blk.match(/urn:li:jobPosting:(\d{6,})/) || blk.match(/jobs\/view\/(?:[^"?]*?-)?(\d{6,})/) || [])[1];
    if (!id || out.some(x => x.id === id)) continue;
    const txt = re => clean(stripHtml(srcEnt((blk.match(re) || [])[1] || '')));
    out.push({ id, title: txt(/class="[^"]*base-search-card__title[^"]*"[^>]*>([\s\S]*?)<\/h3>/i),
      company: txt(/class="[^"]*base-search-card__subtitle[^"]*"[^>]*>([\s\S]*?)<\/h4>/i),
      location: txt(/class="[^"]*job-search-card__location[^"]*"[^>]*>([\s\S]*?)<\/span>/i),
      date: (blk.match(/<time[^>]*datetime="([^"]+)"/i) || [])[1] || '' });
  }
  return out.filter(x => x.title);
};
const liSearchUrl = (titles, location, hours, fE) => `${CFG.endpoints.linkedin_search}?keywords=${encodeURIComponent(titles.map(t => /\s/.test(t) ? `"${t}"` : t).join(' OR '))}`
  + `&location=${encodeURIComponent(location)}&f_TPR=r${Math.round((hours || 24) * 3600)}${(fE || []).length ? '&f_E=' + encodeURIComponent(fE.join(',')) : ''}`;

// worth reading? A title on your tracks, not excluded, not SDR/BDR, not senior, in your markets (Other and unknown places too: the
// rules later decide). Returns '' or the reason it is dropped.
const srcTracks = (title, market) => market && ukLaneTrack(title, market) ? [ukLaneTrack(title, market)] : Object.keys(CFG.tracks).filter(t => CFG.tracks[t].some(w => hasKw(title, w)));   // UK core lane
const srcDrop = c => {
  if (!c.title) return 'no title';
  c.title = tidyTitle(c.title);   // "Vacancy: ...", "Job: ...", "Role: ..." lose the label (every source role passes here)
  if ('link' in c && !String(c.link || '').trim() && !String(c.company_link || '').trim()) return 'no link';   // an opaque Google redirect
  if (/^https?:\/\//i.test(String(c.title).trim())) return 'link as title';
  if (ukHardHold(c.title, c.market)) return 'UK: medium-skilled title (job code)';   // never sponsorable for a new applicant
  if (ukSeniorHold(c.title, c.market, null)) return 'UK: senior title';   // senior analyst titles wait for their text
  if (!srcTracks(c.title, c.market).length) return 'off-track';
  if (excludedTitle(c.title, c.market)) return 'excluded title';
  if (pmDreamHold(c.title, c.company)) return 'product manager (dream targets only)';   // score-v46
  if (sdrTitle(c.title)) return 'SDR/BDR';
  // head, director, VP, chief and principal titles are never 0-3 years; "senior" and "lead" go on to the years rule
  if (seniorHold(c.title, Object.keys(CFG.tracks)) || /\b(head|director|vp|vice president|chief|principal|leaders?)\b/i.test(c.title)) return 'senior title';
  if (c.market === 'Other') return 'outside your markets';
  return '';
};
// the order roles are read and chosen in before they are scored (Pipeline's own order where it is known before
// scoring): SALES last, the estimated tier (B for a senior title or a role with no description yet), a tech or start-up
// company, track priority, then the newest
const srcTrack = m => titleTrack(m.title, Object.keys(CFG.tracks), m.sector || '', m.market) || srcTracks(m.title, m.market)[0] || '';
// a role with its full text (not only the alert email's card); and how many roles Apify's details actor may read this
// run (its budget from Plan Sources, at most details.max_per_run). Intake and Role Details use the same count.
const srcHasText = d => !d.alert_only && String(d.description || '').length >= 300;
// the checks a role's full text allows before it is chosen for scoring (years asked, a language required, US
// residence for a Remote role): { key, stage, reason } or null. A role with no text yet passes (checked once it has text).
const srcNationals = txt => { for (const p of ((CFG.eligibility_rules || {}).nationals_only || [])) { const m = String(txt || '').match(new RegExp(p, 'i')); if (m) return clean(m[0]).slice(0, 80); } return ''; };
const srcTextCheck = (d, market) => {
  // a nationals-only title is held before choosing, text or not ("Assistant Manager (UAE National)")
  const vieT = vieQuote(d.title);
  if (vieT) return { key: 'vie', stage: 'eligibility', reason: `${CFG.vie_reason || 'V.I.E.: usually EU citizens only'} ("${vieT}")` };
  const natT = srcNationals(d.title);
  if (natT) return { key: 'nationals only', stage: 'eligibility', reason: `Keyword blocker: nationals_only: "${natT}"` };
  if (!srcHasText(d)) return null;
  // the posting itself names a dropped title ("The Role: Business Systems Analyst" under "Business Analyst")
  const dt = postingDroppedTitle(d.title, d.description);
  if (dt) return { key: 'excluded title', stage: 'filter', reason: `Excluded title in the posting: it names the role "${dt.title}" (${dt.word}).` };
  const txt = d.title + '. ' + d.description;
  const vie = vieQuote(txt);
  if (vie) return { key: 'vie', stage: 'eligibility', reason: `${CFG.vie_reason || 'V.I.E.: usually EU citizens only'} ("${vie}")` };
  const nat = srcNationals(txt);
  if (nat) return { key: 'nationals only', stage: 'eligibility', reason: `Keyword blocker: nationals_only: "${nat}"` };
  const y = yearsIn(txt);
  if (y.n > CFG.max_years_required) return { key: 'years', stage: 'eligibility', reason: `Keyword blocker: years_required: ${y.n}+ (max ${CFG.max_years_required}) ("${y.quote}")` };
  const yr = yearsRangeSenior(d.title, txt);
  if (yr) return { key: 'years', stage: 'eligibility', reason: 'Keyword blocker: ' + yearsRangeReason(yr) };   // 21 Nov 2026
  const L = languageCheck(txt);
  if (L.required.length) return { key: 'language', stage: 'eligibility', reason: 'Keyword blocker: ' + L.required.map(r => `language: ${r.language} required ("${r.quote}")`).join('; ') };
  if (market === 'Remote' || d.auth_check) { const q = workAuthNeeded(txt, 'US', { noSponsor: !d.auth_check }); if (q) return { key: 'US residence', stage: 'eligibility', reason: `Needs US residence (US work authorisation): "${q}"` }; }
  // residence or a work permit in a market you need a visa for; an on-site place outside your markets in the text
  const rs = residenceNeeded(txt, market);
  if (rs) return { key: 'residence', stage: 'eligibility', reason: `Needs ${rs.country} residence or work permit: "${rs.quote}"` };
  const tj = taskJobQuote(txt);   // 28 Nov 2026
  if (tj) return { key: 'task job', stage: 'check yourself', reason: `${(CFG.task_job || {}).reason || 'Check yourself: paid job-assistance or task job'} ("${tj}")` };
  const os = onsiteElsewhere(d.description);
  if (os) return { key: 'on-site elsewhere', stage: 'eligibility', reason: `On-site in ${os.place} (the posting's text): outside your markets ("${os.quote}")` };
  // a UK role that asks for a security clearance (other markets get a Notes line in Filter Postings)
  if (market === 'UK') { const q = clearanceNeeded(txt); if (q) return { key: 'security clearance', stage: 'eligibility', reason: `Needs UK security clearance: "${q}"` }; }
  return null;
};
// the company's own board or careers site (daily board check) lists the same role: its entry ({ title, posted, id,
// url, location }), matched on the same title, then a title that contains the other in the role's market; null when none
const srcBoardHit = (d, market, list) => {
  const nt = t => lc(t).replace(/\(.*?\)|[^a-z0-9& ]+/g, ' ').replace(/\s+/g, ' ').trim(), t = nt(d.title);
  if (!list || t.length < 6) return null;
  return list.find(p => nt(p.title) === t) || list.find(p => (nt(p.title).includes(t) || t.includes(nt(p.title))) && marketInfo(p.location, false).market === market) || null;
};
const srcDetailsSlots = P => { const AP = SRC.apify || {}, AD = AP.details || {};
  const allow = Math.min(((P.apify_allow || {}).linkedin_details) || 0, P.apify_headroom != null ? P.apify_headroom : 0);
  return { allow, n: AP.enabled ? Math.max(0, Math.min(AD.max_per_run || 0, Math.floor(allow / (AD.est_usd_per_job || 1)))) : 0 }; };
const srcTierEst = m => (/\b(senior|sr\.?|lead)\b/i.test(expandAbbr(m.title)) && !(yearsIn(m.description || '').n > 0)) || String(m.description || '').length < 300 ? 'B' : 'A';
const srcPriority = (a, b) => { const ta = a.track || srcTrack(a), tb = b.track || srcTrack(b), ea = a.tier || srcTierEst(a), eb = b.tier || srcTierEst(b);
  return lastTrack(ta) - lastTrack(tb) || (a.reposted ? 1 : 0) - (b.reposted ? 1 : 0) || (ea === eb ? 0 : ea === 'A' ? -1 : 1) || techCo(b) - techCo(a) || trackRank(ta) - trackRank(tb) || (b.date_ms || 0) - (a.date_ms || 0); };
// LinkedIn's "Reposted" flag, from an Apify item (any repost field, or the posted-ago text)
const srcReposted = x => !!x && (Object.keys(x).some(k => /repost/i.test(k) && x[k] === true) || /\breposted\b/i.test(String(x.postedAgo || x.postedTimeAgo || x.postedAtRelative || x.postedAt || '')));
const srcMarket = (loc, remote) => { const mi = loc ? marketInfo(loc, !!remote) : { market: '', note: '' }; return { market: mi.market || '', market_note: mi.note || '', auth_check: mi.auth_check || '' }; };

// the month of a counter: Apify's usage cycle, or JSearch's reset day
const srcCycleStart = day => { const d = new Date(CFG.started_ms); let y = d.getUTCFullYear(), m = d.getUTCMonth(); if (d.getUTCDate() < day) { m--; if (m < 0) { m = 11; y--; } } return new Date(Date.UTC(y, m, day)).toISOString().slice(0, 10); };
const srcRand = (a, b) => a + Math.random() * (b - a);
const srcSleep = ms => new Promise(r => setTimeout(r, ms));
// a source's count against its own history (the last health.history_runs runs it ran in). Flags: 0 for
// zero_streak runs in a row after averaging zero_avg_min or more, or under low_share of its median. Weekly sources are not flagged.
const srcMedian = a => { const b = [...a].sort((x, y) => x - y), n = b.length; return !n ? 0 : n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };
const srcHealthCheck = (prev, n, weekly) => {
  const H = SRC.health || {}, hist = (prev || []).slice(-(H.history_runs || 14)), med = srcMedian(hist);
  const out = { n, median: med, runs: hist.length, flag: '' };
  if (weekly) return out;
  const z = H.zero_streak || 3, all = [...hist, n], last = all.slice(-z), before = all.slice(0, -z);
  const avg = before.length ? before.reduce((t, x) => t + x, 0) / before.length : 0;
  if (last.length === z && last.every(x => x === 0) && before.length && avg >= (H.zero_avg_min || 5)) out.flag = `0 for ${z} runs in a row (averaged ${Math.round(avg * 10) / 10} before)`;
  else if (hist.length >= (H.min_history || 5) && med > 0 && n < (H.low_share || 0.25) * med) out.flag = `${n}, under ${Math.round((H.low_share || 0.25) * 100)}% of its ${hist.length}-run median (${med})`;
  return out;
};
const srcHealthLine = (name, r) => `${name}: ${r.n} (median ${r.median} over ${r.runs} runs)${r.flag ? ' - ' + r.flag : ''}`;
// ---- end sources ----
