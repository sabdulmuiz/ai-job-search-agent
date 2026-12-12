// ---- inbox tracking and Outreach sync (Batch E3, apply-v1): inserted by //@inbox after //@helpers ----
// Mail is read only. Code sorts each email by fixed phrases (rejection, interview invite, assessment, confirmation, offer)
// and a reply from an Outreach contact by its sender; code matches it to one open Pipeline row by company (the sender's
// domain, or the company named by an application system's email) and role, and decides every change. Anything unclear
// changes nothing and is listed as not matched. Status only moves forward; an offer is listed, never set.
const IB = () => CFG.inbox || {};
const STATUS_ORDER = ['Shortlisted', 'Applied', 'Outreach Sent', 'Replied', 'Screening', 'Interview 1', 'Interview 2+', 'Case / Task', 'Offer'];
const statusRank = s => STATUS_ORDER.map(lc).indexOf(lc(clean(s)));
const isClosedStatus = s => (CFG.closed_statuses || []).map(lc).includes(lc(clean(s)));
// a table read through Graph (values with the header first, and the range's address) -> rows with their cell addresses
const ibTable = R => {
  const values = (R && R.values) || [], m = String((R && R.address) || '').match(/^(.*)!\$?([A-Z]+)\$?(\d+)/);
  if (!m || !values.length) return { rows: [], col: () => -1, cell: () => '', sheet: '', names: [] };
  const sheet = m[1].replace(/^'(.*)'$/, '$1').replace(/''/g, "'");
  const col0 = m[2].split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1, row0 = Number(m[3]);
  const letter = i => { let n = col0 + i + 1, s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
  const head = values[0].map(h => lc(clean(h)));
  const col = name => head.indexOf(lc(name));
  const rows = values.slice(1).map((v, i) => ({ v, n: row0 + 1 + i, get: name => { const c = col(name); return c < 0 ? '' : v[c]; } }))
    .filter(r => r.v.some(x => clean(x) !== ''));
  return { rows, col, sheet, names: values[0].map(h => clean(h)), cell: (r, name) => { const c = col(name); return c < 0 ? '' : `${letter(c)}${r.n}`; } };
};
const ibHas = (text, list) => (list || []).some(p => lc(text).includes(lc(p)));
// an offer needs offer wording in a sentence that is not conditional ("any offer of employment is
// contingent on ..." in a Workday confirmation is no offer), and a confirmation subject ("Thank you for your application with
// <company>") is a confirmation unless the subject itself names an offer
const OFFER_COND = /\b(any|an?|if|should|once|before|prior to|until|contingent|conditional|subject to|pending|upon|future)\b[^.!?]{0,40}\boffers?\b|\boffers?\b[^.!?]{0,60}\b(contingent|conditional|subject to|pending|dependent)\b/i;
const offerReal = text => String(text || '').split(/(?<=[.!?])\s+|\n+/).some(s => ibHas(s, (IB().phrases || {}).offer) && !OFFER_COND.test(s));
const inboxType = (text, subject) => {
  const R = IB().phrases || {};
  const subj = String(subject || '');
  const confSubj = !!subj && ibHas(subj, R.confirmation) && !/\boffer\b/i.test(subj);
  for (const t of ['offer', 'rejection', 'interview', 'assessment', 'confirmation']) {
    if (t === 'offer') { if (!confSubj && offerReal(text)) return t; continue; }
    if (ibHas(text, R[t])) return t;
    if ((R[t + '_patterns'] || []).some(p => new RegExp(p, 'i').test(String(text || '')))) return t;   // 2 Dec 2026 (F3)
  }
  return '';
};
const mailDomain = a => lc(String(a || '').split('@')[1] || '');
const domainHit = (d, list) => list.some(x => x && (d === x || d.endsWith('.' + x)));
// an application system's mail domain with "-mail" in it (a recruiter writing from recruitee-mail.com) counts as that system
const atsHit = d => domainHit(d, IB().ats_domains || []) || domainHit(d.replace(/-mail(?=\.)/, ''), IB().ats_domains || []);
// a company with no Website Domain is known by a sender domain one of whose labels is its whole name
// (no-reply@acme.com, careers.acme.com for a company named Acme), 4+ letters, never the last label
const nameDomainHit = (d, k) => { const n = String(k || '').replace(/ /g, ''); if (n.length < 4) return false; const l = d.split('.'); return l.slice(0, -1).includes(n); };
const companyKeysOf = (d, ctx) => { const keys = [];
  for (const k of ctx.companies.keys()) { const ds = ctx.domains.get(k); if (ds && ds.length ? domainHit(d, ds) : nameDomainHit(d, k)) keys.push(k); }
  return keys; };
const plainMail = html => String(html || '').replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, ' ').trim();
// What the run knows: open Pipeline rows by company, company domains, Outreach contacts' emails
const inboxContext = (pipe, outr, targ) => {
  const domains = new Map();   // normName(company) -> [domains]
  for (const r of targ.rows) { const d = lc(clean(r.get('Website Domain'))).replace(/^www\./, ''); if (d) domains.set(normName(r.get('Company')), [d]); }
  const companies = new Map();   // normName -> { name, rows }
  for (const r of pipe.rows) {
    const k = normName(r.get('Company')); if (!k) continue;
    if (!companies.has(k)) companies.set(k, { name: clean(r.get('Company')), rows: [] });
    companies.get(k).rows.push(r);
  }
  const contacts = new Map();   // email -> outreach rows
  for (const r of outr.rows) { const e = lc(clean(r.get('Email'))); if (e && /@/.test(e)) { if (!contacts.has(e)) contacts.set(e, []); contacts.get(e).push(r); } }
  return { companies, domains, contacts, outr };
};
// Which listed messages are worth reading in full: a tracked company's domain, an application system, or an Outreach contact
// LinkedIn Easy Apply confirmation -> the company named in its subject, or ''
const easyApplyCompany = msg => {
  const E = IB().easy_apply || {}, addr = lc(((msg.from || {}).emailAddress || {}).address || '');
  if (!(E.senders || []).map(lc).includes(addr)) return '';
  const subj = clean(msg.subject), i = lc(subj).indexOf(lc(E.subject || 'your application was sent to'));
  return i < 0 ? '' : clean(subj.slice(i + String(E.subject || 'your application was sent to').length)).replace(/[.!]+$/, '').trim();
};
// LinkedIn's application updates, "Your application to <Role> at <Company>" from jobs-noreply@linkedin.com:
// the company (after the last " at ") and the role come from the subject; the body decides the type (a rejection)
const liUpdate = msg => {
  const E = IB().easy_apply || {}, addr = lc(((msg.from || {}).emailAddress || {}).address || '');
  if (!E.update_subject || !(E.senders || []).map(lc).includes(addr)) return {};
  const subj = clean(msg.subject), m = subj.match(new RegExp('^' + String(E.update_subject).replace(/[.*+?^\u0024{}()|[\]\\]/g, c => '\\' + c) + '\\s+(.+)\\s+at\\s+(.+?)[.!]*\u0024', 'i'));
  return m ? { role: clean(m[1]), company: coName(clean(m[2])) } : {};
};
const inboxCandidate = (msg, ctx) => {
  const addr = lc(((msg.from || {}).emailAddress || {}).address || ''), d = mailDomain(addr);
  if (!d) return '';
  if (ctx.contacts.has(addr)) return 'contact';
  if (liSocial(msg).kind) return 'li_social';   // LinkedIn accepted / message emails, before skip_senders
  if (coName(easyApplyCompany(msg))) return 'easy_apply';
  if (liUpdate(msg).company) return 'li_update';
  if ((IB().skip_senders || []).some(x => addr.includes(lc(x)))) return '';
  if (atsHit(d)) return 'ats';
  if (companyKeysOf(d, ctx).length) return 'company';
  return '';
};
// a normalised company name without the place words at its end ("northgate ireland" -> "northgate")
const inboxBaseName = k => {
  const words = (CFG.company_place_words || []).map(normName).filter(Boolean);
  let cut = String(k || '').trim();
  for (let i = 0; i < 3; i++) { const w = words.find(x => cut.endsWith(' ' + x)); if (!w) break; cut = cut.slice(0, -w.length - 1).trim(); }
  return cut;
};
// an application email that asks applicants not to contact staff
const NO_CONTACT_RE = /\b(?:ask|request|kindly ask)(?:s|ed)?\s+(?:that\s+)?(?:you|applicants|candidates)\s+(?:do\s+)?not\s+(?:to\s+)?contact\b|\bplease\s+(?:do\s+not|don't|refrain\s+from)\s+contact(?:ing)?\b|\bnot\s+to\s+contact\s+(?:anyone|any|our|members|staff|employees|the)\b|\b(?:do\s+not|don't)\s+contact\s+(?:our|any|members|staff|employees|the\s+hiring)\b/i;
const NO_CONTACT_NOTE = 'Not sending: the company asks applicants not to contact staff';
// One email -> { type, company, row (Pipeline), out (Outreach rows), why } or { why } when nothing is changed
const inboxMatch = (msg, ctx) => { const m = inboxMatch0(msg, ctx);
  if (m && m.company && !m.out && m.type && m.type !== 'reply') { const b = plainMail(((msg.body || {}).content) || msg.bodyPreview || '');
    if (NO_CONTACT_RE.test(`${clean(msg.subject)}. ${b}`)) m.no_contact = true; }
  return m; };
const inboxMatch0 = (msg, ctx) => {
  const addr = lc(((msg.from || {}).emailAddress || {}).address || ''), fromName = clean(((msg.from || {}).emailAddress || {}).name || '');
  const subject = clean(msg.subject), body = plainMail(((msg.body || {}).content) || msg.bodyPreview || '');
  const text = `${fromName} ${subject} ${body}`, date = String(msg.receivedDateTime || '').slice(0, 10);
  const base = { id: msg.id, date, from: addr, subject: subject.slice(0, 120) };
  if (liSocial(msg).kind) return liSocialMatch(msg, ctx.outr || ibTable(null));   // 3 Dec 2026 eve
  if (ctx.contacts.has(addr)) {
    const out = ctx.contacts.get(addr);
    return { ...base, type: 'reply', company: clean(out[0].get('Company')), out, pid: clean(out[0].get('Linked Pipeline ID')) };
  }
  const ea = coName(easyApplyCompany(msg));   // "Silverbirch Cloud | <second name>" -> "Silverbirch Cloud"
  const lu = ea ? {} : liUpdate(msg);
  const type = ea ? 'confirmation' : inboxType(`${subject}. ${body}`, subject);
  if (!type) return { ...base, why: 'not a status email' };
  const d = mailDomain(addr);
  let keys = [];
  const byName = (nm, label) => {   // the subject's company only, matched by name (aliases too)
    const k = normName(nm), al = normName(aliasOf(nm, [...ctx.companies.values()].map(c => c.name)));
    const ks = [...ctx.companies.keys()].filter(x => x === k || x === al || inboxBaseName(x) === k || (k.length >= 5 && dupCoKey(x) === dupCoKey(k)));   // dupCoKey
    return ks.length === 1 ? ks : (ks.length ? ks.filter(x => x === k || x === al) : []);
  };
  if (ea || lu.company) {
    keys = byName(ea || lu.company);
    if (keys.length !== 1) return { ...base, type, company: ea || lu.company, why: (ea ? 'LinkedIn Easy Apply' : 'LinkedIn application update') + ': company not in Pipeline' };
  } else keys = companyKeysOf(d, ctx);
  if (!keys.length) {   // an application system: the company it names (whole words), longest name first
    const t = ' ' + normName(text) + ' ';
    // a short name (under 5 letters, like "Per") counts only written exactly as in Pipeline, as a whole word
    const raw = ' ' + String(text).replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
    // a Pipeline name with a place after it ("Northgate Ireland") also matches the name alone ("Northgate"), 5+ letters,
    // so the company the email names counts whatever the application system's sender (a Workday tenant name)
    // also the company key without company words ("kestrel labs" -> "universal music", dupCoKey)
    const names = k => [k, inboxBaseName(k), dupCoKey(k)].filter((x, i, a) => x && a.indexOf(x) === i && (i === 0 || x.length >= 5));
    keys = [...ctx.companies.keys()].filter(k => names(k).some(v => v.length >= 3 && t.includes(' ' + v + ' ')
      && (v.length >= 5 || raw.includes(' ' + ctx.companies.get(k).name.replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ')))).sort((a, b) => b.length - a.length);
    keys = keys.filter(k => t.includes(' ' + k + ' ') || !keys.includes(inboxBaseName(k)));   // "Northgate" itself in Pipeline wins over "Northgate Ireland" named as "Northgate"
    keys = keys.filter(k => !keys.some(o => o !== k && o.includes(k) && t.includes(' ' + o + ' ')));   // "Acme" inside "Acme Pay": keep the longer
    // several companies named (Ashby's own board: "Thanks for your interest in Ashby!", Salesforce in the body):
    // the one the subject names wins, then the one the sender's name names; still several = not matched
    if (keys.length > 1) {
      const inS = s => { const x = ' ' + normName(s) + ' '; return keys.filter(k => names(k).some(v => v.length >= 3 && x.includes(' ' + v + ' '))); };
      const bySubj = inS(subject), byFrom = inS(fromName);
      if (bySubj.length === 1) keys = bySubj; else if (byFrom.length === 1) keys = byFrom;
    }
  }
  if (keys.length !== 1) return { ...base, type, why: keys.length ? 'more than one company named: ' + keys.join(', ') : 'company not matched' };
  const co = ctx.companies.get(keys[0]);
  const open = co.rows.filter(r => !isClosedStatus(r.get('Status')));
  // with more than one row at the company, the role the email names decides, closed rows
  // included: "Thanks for applying for the BI Analyst role" is about the BI Analyst row (already Rejected), not the other open row
  const tRole = ' ' + normName(`${subject} ${body}`) + ' ';
  const named = list => {
    if (!list.length) return [];
    const exact = list.filter(r => { const k = normName(r.get('Role')); return k && tRole.includes(' ' + k + ' '); });
    if (exact.length === 1) return exact;
    const words = r => normName(r.get('Role')).split(' ').filter(w => w.length > 2);
    const score = r => { const w = words(r); return w.length ? w.filter(x => tRole.includes(' ' + x + ' ')).length / w.length : 0; };
    const best = (exact.length > 1 ? exact : list).map(r => ({ r, s: score(r) })).sort((a, b) => b.s - a.s);
    return best[0].s >= 0.6 && (best.length < 2 || best[1].s < best[0].s) ? [best[0].r] : [];
  };
  const pick = co.rows.length > 1 ? named(co.rows) : [];
  if (pick.length === 1 && isClosedStatus(pick[0].get('Status')))
    return { ...base, type, company: co.name, already: true, pid: clean(pick[0].get('ID')), why: `already recorded: Pipeline ${clean(pick[0].get('ID'))} (${clean(pick[0].get('Role'))}) is ${clean(pick[0].get('Status'))}` };
  // an email about a row that is already closed (JFrog's rejection, already Rejected) is "already recorded", not "not matched"
  if (!open.length) { const last = co.rows[co.rows.length - 1];
    return co.rows.length ? { ...base, type, company: co.name, already: true, pid: clean(last.get('ID')), why: `already recorded: Pipeline ${clean(last.get('ID'))} is ${clean(last.get('Status'))}` }
      : { ...base, type, company: co.name, why: 'no open Pipeline row' }; }
  let rows = pick.length === 1 ? pick : open.length > 1 ? named(open) : open;
  if (open.length > 1 && rows.length !== 1) return { ...base, type, company: co.name, why: `${open.length} open roles at ${co.name}, role not named clearly` };
  // a rejection or interview email at a company with several rows must name the role; one that names none is not proposed
  if (pick.length !== 1 && co.rows.length > 1 && (type === 'rejection' || type === 'interview'))
    return { ...base, type, company: co.name, why: `${co.rows.length} rows at ${co.name}, the email names none of their roles: not proposed` };
  return { ...base, type, company: co.name, row: rows[0], pid: clean(rows[0].get('ID')) };
};
// Every change, as cell writes { sheet, address, values, what } plus a readable line each. Changes are worked out on
// copies of the cells, so the inbox changes and the Outreach sync of one run add up without writing a cell twice.
const mailKey = id => { let h = 5381; for (const c of String(id || '')) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return h.toString(16).padStart(8, '0'); };   // a short, stable key for an email's message ID
const inboxPlan = (matches, pipe, outr, targ, today, opts) => {
  const P = IB(), cells = new Map(), lines = [], proposals = [];
  const curOf = (t, r, name) => { const a = t.cell(r, name); return a && cells.has(t.sheet + '!' + a) ? cells.get(t.sheet + '!' + a).values[0][0] : r.get(name); };
  const set = (t, r, name, value, what) => {
    const a = t.cell(r, name); if (!a) return false;
    if (String(curOf(t, r, name) == null ? '' : curOf(t, r, name)) === String(value)) return false;
    cells.set(t.sheet + '!' + a, { sheet: t.sheet, address: a, values: [[value]], what }); return true;
  };
  const addNote = (t, r, line) => { const old = String(curOf(t, r, 'Notes') == null ? '' : curOf(t, r, 'Notes')); if (old.includes(line)) return; set(t, r, 'Notes', clean(old) ? old + '\n' + line : line, 'note'); };
  const forward = (r, to, why) => {   // Pipeline Status, forward only, never on a closed row
    const cur = clean(curOf(pipe, r, 'Status'));
    if (isClosedStatus(cur) || statusRank(to) <= statusRank(cur)) return false;
    if (set(pipe, r, 'Status', to, 'status')) { lines.push(`Pipeline ${r.get('ID')} ${r.get('Company')} (${r.get('Role')}): Status ${cur || '(empty)'} -> ${to} (${why})`); return true; }
    return false;
  };
  const xl = iso => xlDate(iso);
  const byId = new Map(pipe.rows.map(r => [String(clean(r.get('ID'))), r]));
  const mark = opts && Array.isArray(opts.markSent) ? opts.markSent : null;   // the Mark Sent link: [{ pid, name }]
  const only = !!(opts && opts.confirmOnly) || !!mark;   // the Refresh Notes link: confirmations and the Applied Date fill only, no sync or unpark
  // a company that asks applicants not to contact staff: every Outreach row of it gets the "Not sending" line once
  // (no follow-up draft, not counted in Drafts to send; the pack task marks its notes SKIP)
  if (!only) for (const m of matches.filter(x => x.no_contact && x.company)) {
    const k = normName(coName(m.company)), rows = outr.rows.filter(o => normName(coName(o.get('Company'))) === k || (k.length >= 5 && dupCoKey(o.get('Company')) === dupCoKey(m.company)));
    let n = 0;
    for (const o of rows) if (!String(curOf(outr, o, 'Notes') || '').includes(NO_CONTACT_NOTE)) { addNote(outr, o, `${NO_CONTACT_NOTE} (email ${m.date})`); n++; }
    lines.push(`Do not contact: ${m.company} asks applicants not to contact staff (email ${m.date}); ${n} Outreach row${n === 1 ? '' : 's'} marked Not sending`);
  }
  for (const m of matches.filter(x => !x.why && (!only || x.type === 'confirmation'))) {
    const tag = only ? `Applied: confirmation email ${m.date}` : `Inbox ${m.date}: ${m.type}, set by agent`;
    // one email, one Notes line. The Refresh Notes link and the morning run write different words for the same
    // confirmation; either one already there means the email was logged, so the other is not added
    const sameEmail = m.type === 'confirmation' ? [`Applied: confirmation email ${m.date}`, `Inbox ${m.date}: confirmation, set by agent`] : [tag];
    // "<Name> accepted your invitation" -> one Outreach Notes line (followups-due then shows "connected")
    if ((m.also || []).length) lines.push(`LinkedIn ${m.name}: on ${m.also.length + 1} Outreach rows; matched to the latest Date Sent (${m.company}), left alone: ` +
      m.also.map(a => `row ${a.n} ${a.company}${a.pid ? ' (Pipeline ' + a.pid + ')' : ''}`).join(', '));
    if (m.type === 'li_accepted') {
      for (const o of m.out) if (!/LinkedIn accepted \d{4}-\d{2}-\d{2}/.test(String(curOf(outr, o, 'Notes') || ''))) {
        addNote(outr, o, `LinkedIn accepted ${m.date}`); lines.push(`Outreach ${o.get('Name')} (${o.get('Company')}): LinkedIn accepted ${m.date}`);
      }
      continue;
    }
    if (m.type === 'reply') {
      for (const o of m.out) {
        if (lc(clean(curOf(outr, o, 'Replied?'))) !== 'yes') { set(outr, o, 'Replied?', 'Yes', 'replied'); lines.push(`Outreach ${o.get('Name')} (${o.get('Company')}): Replied? Yes`); }
        if (!clean(curOf(outr, o, 'Reply Date'))) { set(outr, o, 'Reply Date', xl(m.date), 'reply date'); lines.push(`Outreach ${o.get('Name')}: Reply Date ${m.date}`); }
        addNote(outr, o, m.linkedin ? `LinkedIn message ${m.date}, set by agent` : tag);
      }
      continue;
    }
    const r = m.row;
    if (m.type === 'offer') { lines.push(`Offer email from ${m.company} (${r.get('Role')}), ${m.date}: listed only, nothing set`); continue; }
    // Rejected (with the company park) and Interview are proposed, never written by the run. The proposal
    // goes to inbox_<date>.json and the (inbox proposals) Holds row with the email's subject, sender and matched row; the planner
    // confirms at 09:30 and the write goes through the set-status link. Each email once: its short ID in a Notes line on the row.
    if (P.propose_status !== false && (m.type === 'rejection' || m.type === 'interview')) {
      const cur = clean(curOf(pipe, r, 'Status')), to = m.type === 'rejection' ? 'Rejected' : 'Interview 1';
      if (isClosedStatus(cur) || (to !== 'Rejected' && statusRank(to) <= statusRank(cur))) continue;
      const key = 'email ' + mailKey(m.id), notes = String(curOf(pipe, r, 'Notes') == null ? '' : curOf(pipe, r, 'Notes'));
      if (notes.includes(key)) continue;   // this email was proposed on an earlier run
      if (pipe.rows.some(x => String(x.get('Notes') || '').includes(key))) continue;   // already proposed or applied to another row
      proposals.push({ pipeline_id: clean(r.get('ID')), company: m.company, role: clean(r.get('Role')), status_now: cur, proposed: to, park: to === 'Rejected',
        date: m.date, subject: m.subject, from: m.from, email_key: mailKey(m.id) });
      addNote(pipe, r, `Proposed ${to} ${m.date} (inbox, ${key}): waiting for the planner`);
      lines.push(`Proposed: Pipeline ${r.get('ID')} ${m.company} (${r.get('Role')}): ${cur} -> ${to} ("${m.subject}", from ${m.from}, ${m.date}); the planner confirms`);
      continue;
    }
    if (m.type === 'rejection') {
      const cur = clean(curOf(pipe, r, 'Status'));
      if (isClosedStatus(cur)) continue;
      set(pipe, r, 'Status', 'Rejected', 'status'); lines.push(`Pipeline ${r.get('ID')} ${m.company} (${r.get('Role')}): Status ${cur} -> Rejected`);
      set(pipe, r, 'Next Action', `Rejection email ${m.date}`, 'next action'); addNote(pipe, r, tag);
      const back = new Date(Date.parse(today + 'T00:00:00Z') + Number(P.park_days || 90) * 864e5).toISOString().slice(0, 10);
      const t = targ.rows.find(x => normName(x.get('Company')) === normName(m.company));
      if (t && !['parked'].includes(lc(clean(curOf(targ, t, 'Status'))))) {
        set(targ, t, 'Status', 'Parked', 'park');
        addNote(targ, t, `Parked by agent after rejection (${clean(r.get('Role'))}, ${m.date}); back to To research on ${back}`);
        lines.push(`Target Companies ${m.company}: Status -> Parked until ${back}`);
      }
      continue;
    }
    if (m.type === 'confirmation') {
      if (!clean(curOf(pipe, r, 'Applied Date'))) { set(pipe, r, 'Applied Date', xl(m.date), 'applied date'); lines.push(`Pipeline ${r.get('ID')} ${m.company}: Applied Date ${m.date}`); }
      forward(r, 'Applied', 'confirmation email');
    } else if (m.type === 'interview') forward(r, 'Interview 1', 'interview invite');
    else if (m.type === 'assessment') forward(r, 'Case / Task', 'assessment');
    if (!sameEmail.some(x => String(curOf(pipe, r, 'Notes') == null ? '' : curOf(pipe, r, 'Notes')).includes(x))) addNote(pipe, r, tag);
  }
  // Applied Date when you set Status by hand. A row at Applied or later (fill_applied_statuses) with no
  // Applied Date gets fillDate (the previous run's date on a morning run, else today) and a Notes line. A date you typed, or one a
  // confirmation email gave above, is never overwritten. score-v33: the Refresh Notes link fills too (today, its own Notes words).
  if (opts && opts.fillDate) for (const r of pipe.rows) {
    const st = clean(curOf(pipe, r, 'Status'));
    if (!(P.fill_applied_statuses || []).map(lc).includes(lc(st)) || clean(curOf(pipe, r, 'Applied Date'))) continue;
    set(pipe, r, 'Applied Date', xl(opts.fillDate), 'applied date');
    addNote(pipe, r, only ? `Applied Date filled by refresh ${today}: check` : `Applied Date filled by agent ${today}: check (Status ${st}, no date)`);
    lines.push(`Pipeline ${r.get('ID')} ${r.get('Company')}: Applied Date ${opts.fillDate} (filled; Status ${st})`);
  }
  // Outreach sync (4c): Date Sent -> Outreach Date and Outreach Sent; Replied? Yes -> Replied; Outcome "Call booked" -> Screening
  // the Mark Sent link. For each Pipeline ID the user sent a LinkedIn note for: the Outreach row with that
  // Linked Pipeline ID (the contact named in notes.md first, else the one row with a LinkedIn Note (draft) and no Date Sent) gets
  // Date Sent = the date given, only when empty (a typed date is kept), and a Notes line. Unknown IDs are listed, nothing changed.
  // The Outreach sync below then moves only those Pipeline rows (Applied -> Outreach Sent).
  const marks = [];
  if (mark) for (const { pid, name } of mark) {
    const os = outr.rows.filter(o => String(clean(o.get('Linked Pipeline ID'))) === String(pid));
    if (!os.length) { marks.push({ id: String(pid), result: 'unknown ID: no Outreach row' }); continue; }
    const named = name ? os.filter(o => normName(o.get('Name')) === normName(name)) : [];
    const open = os.filter(o => clean(o.get('LinkedIn Note (draft)')) && !(Number(curOf(outr, o, 'Date Sent')) > 20000));
    const o = named.length === 1 ? named[0] : (open.length === 1 ? open[0] : (os.length === 1 ? os[0] : null));
    if (!o) { marks.push({ id: String(pid), result: `unclear: ${os.length} Outreach rows, none clearly this note; nothing changed` }); continue; }
    const who = clean(o.get('Name')) || '(no name)', had = curOf(outr, o, 'Date Sent');
    if (clean(had)) { marks.push({ id: String(pid), name: who, result: `already sent ${Number(had) > 20000 ? xlToIso(Number(had)) : clean(had)}; kept` }); continue; }
    set(outr, o, 'Date Sent', xl(opts.sentDate || today), 'date sent');
    addNote(outr, o, `Sent ${opts.sentDate || today} (marked by the Mark Sent link)`);
    lines.push(`Outreach ${who} (${o.get('Company')}): Date Sent ${opts.sentDate || today}`);
    marks.push({ id: String(pid), name: who, result: `Date Sent ${opts.sentDate || today}` });
  }
  const markIds = mark ? new Set(mark.map(m => String(m.pid))) : null;
  if ((!only || mark) && (CFG.outreach_sync || {}).enabled !== false) {
    const byPid = new Map();
    // a referral ask (Type Alumni...) keeps the Pipeline Status, so it never moves it to Outreach Sent
    for (const o of outr.rows) { const pid = clean(o.get('Linked Pipeline ID')); if (pid && !/^alumni/i.test(clean(o.get('Type')))) { if (!byPid.has(pid)) byPid.set(pid, []); byPid.get(pid).push(o); } }
    for (const [pid, os] of byPid) {
      if (markIds && !markIds.has(String(pid))) continue;
      const r = byId.get(pid); if (!r) continue;
      const sent = os.map(o => Number(curOf(outr, o, 'Date Sent'))).filter(n => n > 20000).sort((a, b) => a - b);
      const st = clean(curOf(pipe, r, 'Status'));
      if (isClosedStatus(st)) {   // 18 Nov pm: a closed row keeps its Status; Outreach Date is still filled, Outreach rows get a note
        if (sent.length && !clean(curOf(pipe, r, 'Outreach Date'))) { set(pipe, r, 'Outreach Date', sent[0], 'outreach date'); lines.push(`Pipeline ${pid} ${r.get('Company')}: Outreach Date ${xlToIso(sent[0])} (from Outreach; row ${st})`); }
        for (const o of os) {
          const notes = String(curOf(outr, o, 'Notes') || '');
          if (!(Number(curOf(outr, o, 'Date Sent')) > 20000)) {
            if (/not sending|don't send/i.test(notes)) continue;
            addNote(outr, o, `Not sending (role ${st} ${today})`); lines.push(`Outreach ${o.get('Name') || '(no name)'} (${o.get('Company')}): Not sending (role ${st})`);
          } else if (!clean(curOf(outr, o, 'Outcome')) && !new RegExp(`^Role ${st} `, 'm').test(notes)) {
            addNote(outr, o, `Role ${st} ${today}`); lines.push(`Outreach ${o.get('Name')} (${o.get('Company')}): note Role ${st}`);
          }
        }
        continue;
      }
      if (sent.length) {
        if (!clean(curOf(pipe, r, 'Outreach Date'))) { set(pipe, r, 'Outreach Date', sent[0], 'outreach date'); lines.push(`Pipeline ${pid} ${r.get('Company')}: Outreach Date ${xlToIso(sent[0])} (from Outreach)`); }
        forward(r, 'Outreach Sent', 'Date Sent in Outreach');
      }
      if (os.some(o => lc(clean(curOf(outr, o, 'Replied?'))) === 'yes')) forward(r, 'Replied', 'Replied? Yes in Outreach');
      for (const o of os) {
        const oc = clean(curOf(outr, o, 'Outcome'));
        if (lc(oc) === 'call booked') forward(r, 'Screening', 'Outcome Call booked');
        if (oc) addNote(pipe, r, `Outreach: ${oc} from ${clean(o.get('Name'))}, set by agent`);
      }
    }
  }
  // Parked by the agent after a rejection: back to To research once the date has passed (unless you changed it)
  if (!only) for (const t of targ.rows) {
    const st = lc(clean(t.get('Status'))), m = String(t.get('Notes') || '').match(/Parked by agent after rejection \([^)]*\); back to To research on (\d{4}-\d{2}-\d{2})/);
    if (st === 'parked' && m && m[1] <= today && !String(t.get('Notes')).includes(`Back to To research ${m[1]}`)) {
      set(targ, t, 'Status', 'To research', 'unpark'); addNote(targ, t, `Back to To research ${m[1]}, set by agent`);
      lines.push(`Target Companies ${t.get('Company')}: Parked -> To research (90 days passed)`);
    }
  }
  return { cells: [...cells.values()], lines, marks, proposals };
};
// the "When:" line of a notes.md entry, from its Pipeline row's Status. Closed (Expired, Not accepting
// applications, Withdrawn, Rejected, Ghosted) = SKIP; Applied or later = READY; anything before Applied = WAIT.
const NOTE_SKIP = ['expired', 'not accepting applications', 'withdrawn', 'rejected'];
const noteVerdict = st => {
  const s = clean(st);
  if (NOTE_SKIP.includes(lc(s)) || isClosedStatus(s)) return `SKIP (${s})`;
  return s && statusRank(s) >= statusRank('Applied') ? 'READY (Applied)' : 'WAIT (not applied yet)';
};
// ---- morning summary email (Batch E5): the one place the agent sends anything ----
// The hard check: the message must have exactly one recipient, no Cc, Bcc or Reply-To, and that recipient must equal both
// summary_email.to and the signed-in mailbox's own address. Returns '' when it may be sent, or the reason it may not.
const summaryBlock = (msg, to, me) => {
  const want = lc(clean(to)), mine = [me && me.mail, me && me.userPrincipalName].map(x => lc(clean(x))).filter(Boolean);
  const rec = ((msg || {}).toRecipients || []).map(r => lc(clean(((r || {}).emailAddress || {}).address)));
  if (!(CFG.summary_email || {}).enabled) return 'summary email is off';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(want)) return 'no own address set (summary_email.to)';
  if (rec.length !== 1) return `${rec.length} recipients (exactly 1 allowed)`;
  if (['ccRecipients', 'bccRecipients', 'replyTo'].some(k => ((msg || {})[k] || []).length)) return 'Cc, Bcc or Reply-To set';
  if (rec[0] !== want) return 'recipient is not your own address';
  if (!mine.length) return 'could not read the signed-in mailbox address';
  if (!mine.includes(want)) return 'your own address is not the signed-in mailbox';
  return '';
};
// the Mark Applied link (http://localhost:5681/mark-applied?date=...&ids=...). For each Pipeline ID: a
// Shortlisted row with no Applied Date -> Applied Date = date, Status Applied; a row already at Applied or later (open) keeps its
// Status and gets the Applied Date only when empty. Either way one Notes line "Applied <date>" and its APPLY
// TODAY / PICK mark removed. A typed Applied Date is never changed; closed rows and unknown IDs change nothing.
const markAppliedPlan = (pipe, ids, date, noteLine) => {   // noteLine: the Set status link's own line (item 23)
  const cells = new Map(), results = [];
  const set = (r, name, value, what) => { const a = pipe.cell(r, name); if (!a || String(r.get(name) ?? '') === String(value)) return; cells.set(a, { sheet: pipe.sheet, address: a, values: [[value]], what, id: String(clean(r.get('ID'))) }); };
  const LATER = ['Applied', 'Outreach Sent', 'Replied', ...((IB().fill_applied_statuses) || [])].map(lc);
  for (const id of ids.map(String)) {
    const r = pipe.rows.find(x => String(clean(x.get('ID'))) === id);
    if (!r) { results.push({ id, result: 'not a Pipeline row; nothing changed' }); continue; }
    const co = clean(r.get('Company')), role = clean(r.get('Role')), st = clean(r.get('Status')), had = r.get('Applied Date');
    const who = `${co} - ${role}`;
    if (!isActiveStatus(st)) { results.push({ id, name: who, result: `Status ${st}: closed row, nothing changed` }); continue; }
    const shortlisted = lc(st) === 'shortlisted', later = LATER.includes(lc(st));
    if (!shortlisted && !later) { results.push({ id, name: who, result: `Status ${st || '(empty)'}: not Shortlisted or later, nothing changed` }); continue; }
    const mark = pickRankOf(r.get('Next Action'));
    if (clean(had)) {
      if (mark) set(r, 'Next Action', pickBase(r.get('Next Action')), 'mark');
      results.push({ id, name: who, result: `already has Applied Date ${Number(had) > 20000 ? xlToIso(Number(had)) : clean(had)}; kept (Status ${st})${mark ? ', pick mark removed' : ''}` }); continue;
    }
    set(r, 'Applied Date', xlDate(date), 'applied date');
    if (shortlisted) set(r, 'Status', 'Applied', 'status');
    const line = noteLine || `Applied ${date}`, old = String(r.get('Notes') ?? '');
    if (!old.includes(line)) set(r, 'Notes', clean(old) ? old + '\n' + line : line, 'note');
    if (mark) set(r, 'Next Action', pickBase(r.get('Next Action')), 'mark');
    results.push({ id, name: who, result: shortlisted ? `Applied ${date}: Status Shortlisted -> Applied${mark ? ', pick mark removed' : ''}` : `Applied Date ${date} added; Status ${st} kept${mark ? ', pick mark removed' : ''}` });
  }
  return { cells: [...cells.values()], results };
};
// ---- 6 Dec 2026 (item 23): the Set status link (http://localhost:5681/set-status?date=&ids=&status=&by=&note=[&park=1][&force=1]) ----
// One status for one or more Pipeline rows, from the user, the chat or the planner (the planner confirms the inbox's proposals this way).
// status must be on the workbook's own Status drop-down (allowed); every change adds "<Status> <date> (set by <by>: <note>)" to Notes.
// Applied = the Mark Applied plan; Interview 1, Interview 2+ and Case / Task fill an empty Interview Date; Expired and Not accepting
// applications remove the pick mark and give the role's unsent Outreach rows "Not sending (role <status> <date>)"; Screening,
// Interview 1, Interview 2+, Case / Task and Offer set Next Action "<status>: <Interview Date>" (or "date to confirm"); Rejected sets Next
// Action "Rejected <date>" and parks the company only with park; Withdrawn and Ghosted write Status and the Notes line only. A typed
// date is never changed. A closed row, or a move back in the Status order, needs force.
const SET_STATUS_BY = ['you', 'chat', 'planner'];
const setStatusPlan = (pipe, outr, targ, ids, status, o = {}) => {
  const allowed = (o.allowed || []).map(clean).filter(Boolean);
  const want = allowed.find(s => lc(s) === lc(clean(status)));
  if (!want) return { error: `status must be one of: ${allowed.join(', ')}` };
  const by = SET_STATUS_BY.find(b => lc(b) === lc(clean(o.by)));
  if (!by) return { error: `by must be one of: ${SET_STATUS_BY.join(', ')}` };
  const date = o.date, note = clean(o.note).slice(0, 200);
  const line = `${want} ${date} (set by ${by}${note ? ': ' + note : ''})`;
  if (lc(want) === 'applied') {   // what Mark applied does, with this link's Notes line; a move back or a closed row still needs force
    const blocked = [], go = [];
    for (const id of ids.map(String)) {
      const r = pipe.rows.find(x => String(clean(x.get('ID'))) === id), st = r ? clean(r.get('Status')) : '';
      const closed = r && isClosedStatus(st), back = r && !closed && statusRank(st) >= 0 && statusRank(st) > statusRank('Applied');
      if ((closed || back) && !o.force) blocked.push({ id, name: `${clean(r.get('Company'))} - ${clean(r.get('Role'))}`, result: `Status ${st} -> Applied ${closed ? 'reopens a closed row' : 'moves back in the Status order'}: add force=1 to do it; nothing changed` });
      else go.push(id);
    }
    const p = go.length ? markAppliedPlan(pipe, go, date, line) : { cells: [], results: [] };
    const order = ids.map(String), all = [...(p.results || []), ...blocked].sort((a, b) => order.indexOf(String(a.id)) - order.indexOf(String(b.id)));
    return { ...p, results: all, status: want, line };
  }
  const cells = new Map(), results = [], cur = new Map();
  const val = (t, r, name) => { const a = t.cell(r, name); return a && cur.has(a) ? cur.get(a) : r.get(name); };
  const set = (t, r, name, value, what, id) => { const a = t.cell(r, name); if (!a || String(val(t, r, name) ?? '') === String(value)) return false;
    cur.set(a, value); cells.set(a, { sheet: t.sheet, address: a, values: [[value]], what, id: String(id) }); return true; };
  const addNote = (t, r, text, id) => { const old = String(val(t, r, 'Notes') ?? ''); if (old.includes(text)) return false; return set(t, r, 'Notes', clean(old) ? old + '\n' + text : text, 'note', id); };
  const rankOf = s => statusRank(s);
  for (const id of ids.map(String)) {
    const r = pipe.rows.find(x => String(clean(x.get('ID'))) === id);
    if (!r) { results.push({ id, result: 'not a Pipeline row; nothing changed' }); continue; }
    const co = clean(r.get('Company')), role = clean(r.get('Role')), st = clean(r.get('Status')), who = `${co} - ${role}`;
    if (lc(st) === lc(want)) { results.push({ id, name: who, result: `already ${want}; nothing changed` }); continue; }
    const closed = isClosedStatus(st), back = !closed && rankOf(st) >= 0 && rankOf(want) >= 0 && rankOf(want) < rankOf(st);
    if ((closed || back) && !o.force) { results.push({ id, name: who, result: `Status ${st} -> ${want} ${closed ? 'reopens a closed row' : 'moves back in the Status order'}: add force=1 to do it; nothing changed` }); continue; }
    const did = [`Status ${st || '(empty)'} -> ${want}`];
    set(pipe, r, 'Status', want, 'status', id);
    addNote(pipe, r, line, id);
    const w = lc(want);
    const ivBefore = clean(r.get('Interview Date'));
    if (['interview 1', 'interview 2+', 'case / task'].includes(w)) {
      if (!clean(r.get('Interview Date'))) { set(pipe, r, 'Interview Date', xlDate(date), 'interview date', id); did.push(`Interview Date ${date}`); }
      else did.push('Interview Date kept');
    }
    // Screening, Interview 1, Interview 2+, Case / Task and Offer also write Next Action, "<status>: <Interview Date>" (the
    // date the row already held) or "<status>: date to confirm", so the row never keeps "Apply with a tailored CV" after an interview.
    // A Next Action that already starts with the new status (the planner's own wording) is kept.
    if (['screening', 'interview 1', 'interview 2+', 'case / task', 'offer'].includes(w)) {
      const na = clean(val(pipe, r, 'Next Action'));
      if (lc(na).startsWith(lc(want) + ':')) did.push('Next Action kept');
      else {
        const ms = ivBefore ? toMs(ivBefore) : null;
        const when = Number.isFinite(ms) && ms ? new Date(ms).toISOString().slice(0, 10) : 'date to confirm';
        if (set(pipe, r, 'Next Action', `${want}: ${when}`, 'next action', id)) did.push(`Next Action "${want}: ${when}"`);
      }
    }
    if (['expired', 'not accepting applications', 'withdrawn'].includes(w)) {   // Withdrawn too (the UK job code re-check)
      if (pickRankOf(r.get('Next Action'))) { set(pipe, r, 'Next Action', pickBase(r.get('Next Action')), 'mark', id); did.push('pick mark removed'); }
      let n = 0;
      for (const x of outr.rows) {
        if (String(clean(x.get('Linked Pipeline ID'))) !== id || clean(x.get('Date Sent'))) continue;
        if (/not sending|don't send/i.test(String(x.get('Notes') || ''))) continue;
        if (addNote(outr, x, `Not sending (role ${want} ${date})`, id)) n++;
      }
      if (n) did.push(`${n} unsent Outreach row(s): Not sending`);
    }
    if (w === 'rejected') {
      set(pipe, r, 'Next Action', `Rejected ${date}`, 'next action', id);
      if (o.park) {
        const t = targ.rows.find(x => normName(x.get('Company')) === normName(co));
        const backOn = new Date(Date.parse(date + 'T00:00:00Z') + Number(IB().park_days || 90) * 864e5).toISOString().slice(0, 10);
        if (!t) did.push('company not in Target Companies, not parked');
        else if (lc(clean(t.get('Status'))) === 'parked') did.push('company already Parked');
        else { set(targ, t, 'Status', 'Parked', 'park', id); addNote(targ, t, `Parked by agent after rejection (${role}, ${date}); back to To research on ${backOn}`, id); did.push(`company Parked until ${backOn}`); }
      }
    }
    results.push({ id, name: who, result: did.join('; ') + (o.force && (closed || back) ? ' (forced)' : '') });
  }
  return { cells: [...cells.values()], results, status: want, line };
};
// ---- 3 Dec 2026 eve (the user, 17:31-18:11): follow-ups due, the Log outreach link and LinkedIn accept/reply emails ----
// A cell that holds a date: an Excel day number, or 'YYYY-MM-DD' text -> Excel day number, else 0
const dayNum = v => { const n = Number(v); if (Number.isFinite(n) && n > 20000) return Math.floor(n); const s = clean(v); return /^\d{4}-\d{2}-\d{2}/.test(s) ? xlDate(s.slice(0, 10)) : 0; };
// a LinkedIn profile link as a key: no scheme, no country subdomain, no query or trailing slash ("ie.linkedin.com/in/x/" = "linkedin.com/in/x")
const liKey = u => { const m = lc(clean(u)).match(/linkedin\.com\/in\/([^/?#\s]+)/); return m ? 'in/' + decodeURIComponent(m[1]) : ''; };
const FU = () => CFG.followups || {};
const sender = () => clean(CFG.sender_first_name) || '';
const firstOf = name => nameCase(clean(name).split(/\s+/)[0] || '');
// connected: Notes say LinkedIn accepted; pending: sent as an invitation (a LinkedIn note, or Notes "invitation") and not accepted
const liState = o => {
  const notes = String(o.get('Notes') || '');
  if (/LinkedIn accepted \d{4}-\d{2}-\d{2}/.test(notes)) return 'connected';
  if (/\binvitation\b/i.test(notes) || (lc(clean(o.get('Channel'))) === 'linkedin' && clean(o.get('LinkedIn Note (draft)')))) return 'pending';
  return 'unknown';
};
// A short follow-up from the original note: no new facts, only the role, the company and a second ask
// the role title in a follow-up or first-contact note. The full title first; when the note would be
// too long, the title cut at " (" or " | " only ("Business Analyst - phi.ai & Internal Operations (Hatfield)" -> "Business Analyst -
// phi.ai & Internal Operations"); shortRole (which cuts at a "." inside a word) only as the last step.
// 3 Dec 2026 night 2: also cut at a posting code, a "." straight after a word and before a capital or digit ("Analyst.CXC",
// "Practice.41."); "phi.ai" (lower case after the dot) and acronyms such as "V.I.E." stay whole
const noCodes = role => clean(clean(role).split(/(?<=[a-z]{2})\.(?=[A-Z0-9])/)[0]);   // always: a code is not part of the title
const noteCut = role => clean(noCodes(role).split(/\s\(|\s\|\s/)[0]);
const noteRoles = role => { const full = noCodes(role); return [...new Set([full, noteCut(full), shortRole(clean(role))].filter(Boolean))]; };
// a Pipeline row whose Notes say "No outreach (<who>, <date>): ..." gets no first-contact notes on the follow-ups page
const NO_OUTREACH_RE = /(?:^|\n)No outreach \(/i;
// the referral ask (template 6) for an "Alumni referral" row's follow-up
const alumReferral = (o, r) => { const t = (CFG.alumni || {}).referral_template; if (!t) return '';
  return clean(String(t).replace('[Name]', firstOf(o.get('Name')) || 'there').replace('[Role]', clean(r.get('Role')) || 'open').replace('[Company]', coName(clean(o.get('Company')) || r.get('Company')))); };
const followText = (name, role, company) => {
  const f = firstOf(name), c = coName(company), ask = FU().follow_ask || 'I would still welcome a short chat if you have time.';
  let t = '';
  for (const r of noteRoles(role)) { t = `Hi ${f || 'there'}, following up on my note about the ${r} role${c ? ' at ' + c : ''}. ${ask}`; if (t.length <= 280) break; }
  if (!t || t.length > 280) t = `Hi ${f || 'there'}, following up on my earlier note. ${ask}`;
  return t;   // no sign-off in a follow-up
};
// A first-contact note for an applied role with no outreach yet (7 Dec 2026, D7: outreach_templates.md). kind 'hm' is template 1
// (the hiring manager or the job's poster), 'team' template 2 (one person in the role's own team), 'recruiter' template 3. The
// opening is a [ ] slot the user fills with something about this person or this role (rule 11); one proof point, the kind's
// closing question, "Best, <name>". 8 Dec 2026: the proof point is never dropped. Over note_max the note tries, in order: the
// title cut at " (" or " | " with the chosen proof, then with another proof point that fits (never the one the other note
// uses), then a shorter opening slot for the hiring manager; shortRole only after all of these; last, the shortest version.
const FIRST_OPEN = { hm: '[one detail from their post or this posting]', team: '', recruiter: '' };
const FIRST_ASK = { hm: 'What matters most to you in this hire?', team: 'What does the team value most in the role?', recruiter: 'Is there anything else you\'d like from me at this stage?' };
const firstNote = (role, company, track, kind = 'hm', proof = '') => {
  const c = coName(company), ask = kind === 'team' ? (FU().first_ask || FIRST_ASK.team) : FIRST_ASK[kind] || FIRST_ASK.hm;
  const sign = signLine() ? '\n' + signLine() : '';   // "Best, <name>" in a first message
  const max = Number(FU().note_max || 300), rs = noteRoles(role), pr0 = proof || proofFor(track);
  const other = kind === 'team' ? proofFor(track) : otherProof(track);   // the proof point the other note at this company uses
  const alts = Object.values(CFG.fallback_proof || {}).map(clean).filter(v => v && v !== pr0 && v !== other);
  const body = (r, pr, open = FIRST_OPEN.hm) => kind === 'team' ? `Hi [Name], I've applied for the ${r} role at ${c} and saw you're [their title] there. ${pr} ${ask}`
    : kind === 'recruiter' ? `Hi [Name], I've applied for the ${r} role at ${c}. ${pr} ${ask}`
    : `Hi [Name], ${open} caught my eye, so I've applied for the ${r} role at ${c}. ${pr} ${ask}`;
  const fit = t => (t + sign).length <= max;
  const kept = [...new Set([noCodes(role), noteCut(role)].filter(Boolean))], last = rs.filter(r => !kept.includes(r));   // shortRole only after the rest
  const prs = [pr0, ...alts].filter(Boolean), opens = kind === 'hm' ? [FIRST_OPEN.hm, '[one detail]'] : [FIRST_OPEN.hm], all = [];
  for (const titles of [kept, last]) for (const open of opens) for (const pr of prs) for (const r of titles) all.push(body(r, pr, open).replace(/\s{2,}/g, ' '));
  if (!all.length) all.push(...rs.map(r => body(r, '').replace(/\s{2,}/g, ' ')));   // no proof point configured at all
  const t = all.find(fit) || all.reduce((a, b) => (b.length < a.length ? b : a));
  return t + sign;
};
// the second person at a company never gets the same proof sentence (rule 7): the next track's proof point, by track priority
const otherProof = track => { const first = proofFor(track), pp = CFG.fallback_proof || {};
  return [...(CFG.track_priority || []), ...Object.keys(pp)].map(k => clean(pp[k] || '')).find(v => v && v !== first) || ''; };
// the notes for section B, in the contact order (outreach_templates "Who gets the note"; contact_order)
const firstNotes = (role, company, track, market) => {
  const recFirst = (((CFG.contact_order || {}).recruiter_first_markets) || []).includes(clean(market));
  return { order: recFirst ? 'hiring manager or poster first; one person in the team too; a recruiter for this market is fine as first choice'
      : 'hiring manager or poster first; one person in the team too (both when both pass); a recruiter only when neither passes',
    notes: [{ kind: 'hm', who: 'Hiring manager or the job\'s poster', text: firstNote(role, company, track, 'hm') },
      { kind: 'team', who: 'One person in the role\'s own team', text: firstNote(role, company, track, 'team', otherProof(track)) },
      { kind: 'recruiter', who: recFirst ? 'Recruiter for this market' : 'Recruiter (only when neither above passes)', text: firstNote(role, company, track, 'recruiter') }] };
};
// "Find the contact" opens the company's own People tab (people who work there now), with the track's
// team words and the role's city: linkedin.com/company/<slug>/people/?keywords=<team words> <city>. The slug comes from a
// linkedin.com/company link in the Pipeline row, else company_li.json (li.companies, written by live runs from Apify's LinkedIn
// results and the LinkedIn job pages read). With no slug: the plain people search, marked "(no company page known)".
const teamWords = track => { const v = (FU().find_team || {})[clean(track)]; return [].concat(v || []).map(clean).filter(Boolean); };
const NOT_CITY = /\b(fixed|term|contract|temporary|temp|maternity|cover|remote|hybrid|on-?site|part|full|time|months?|years?|\d|am|pm|ftc|perm|permanent|graduate|junior|senior|level|grade|band|ii?i?|iv)\b/i;
const MARKET_NAMES = () => Object.entries(CFG.markets || {}).flatMap(([k, m]) => [lc(k), lc(m.search_name || '')]).filter(Boolean);
const cityOf = (r, li) => {
  if (/^(remote|other)$/i.test(clean(r.get('Market')))) return '';
  const skip = new Set([...MARKET_NAMES(), 'united kingdom', 'uk', 'england', 'scotland', 'wales', 'gb', 'ie', 'nl', 'ae', 'sa', 'qa', 'om', 'pk', 'remote', 'emea', 'mena', 'gcc', 'europe', 'middle east']);
  const jobs = (li && li.jobs) || {};
  for (const k of ['Job Link', 'LinkedIn URL', 'Apply Link']) {
    const u = clean(r.get(k)); if (!u) continue;
    const j = jobs[canonUrl(u)]; if (!j || !j.loc) continue;
    const city = clean(String(j.loc).split(/[,;·|]/)[0]).replace(/\s+(area|metropolitan area|region)$/i, '');
    if (city && !skip.has(lc(city)) && !/remote|hybrid/i.test(city)) return city;
  }
  const br = [...clean(r.get('Role')).matchAll(/\(([^()]{2,40})\)/g)].map(m => clean(m[1]));
  for (const b of br.reverse()) {
    const w = b.split(/[,/]/)[0].trim();
    if (/^[A-Z][A-Za-z'.-]+(?:\s[A-Z][A-Za-z'.-]+){0,2}$/.test(w) && !NOT_CITY.test(w) && !skip.has(lc(w))) return w;
  }
  return '';
};
const companySlug = (r, li) => {
  for (const v of r.v || []) { const s = liCompanySlug(String(v || '')); if (s) return s; }
  const c = ((li && li.companies) || {})[normName(coName(r.get('Company')))];
  return c && c.slug ? c.slug : '';
};
const peopleSearch = (r, li) => {
  const company = r.get('Company'), track = r.get('Track'), slug = companySlug(r, li), city = cityOf(r, li);
  const teams = teamWords(track).length ? teamWords(track) : [''];
  const links = slug
    ? teams.map(t => `https://www.linkedin.com/company/${encodeURIComponent(slug)}/people/?keywords=` + encodeURIComponent(clean(`${t} ${city}`)))
    : teams.map(t => 'https://www.linkedin.com/search/results/people/?keywords=' + encodeURIComponent(clean(`${coName(company)} ${t}`)));
  return { search: links[0], searches: links, company_page: !!slug, slug, city, search_note: slug ? '' : '(no company page known)' };
};
// GET /followups-due?date=: read only. A) Outreach rows whose one follow-up is due by the date: Date Sent filled, Replied? not
// Yes, no Outcome, not "Not sending", no Follow-up Sent yet (one follow-up per row, ever), Pipeline row Applied or Outreach Sent,
// and the contact connected (Notes "LinkedIn accepted <date>", a message sent to a connection, or an email). 5 Dec 2026:
// due follow_up.after_days (7) after the later of Date Sent and the acceptance; an alum who accepted, alumni_after_days (3) working
// days after the acceptance; a due day on a weekend (Saturday and Sunday; Friday and Saturday for Gulf roles) moves to the next
// working day. A LinkedIn invitation not accepted yet goes to the pending list with its days pending (21+ = withdraw).
// B) Pipeline rows with Status Applied and an Applied Date but no Outreach row with a Date Sent.
const GULF_WEEKEND = ['UAE', 'Saudi Arabia', 'Qatar', 'Oman'];
const weekendOf = market => GULF_WEEKEND.includes(clean(market)) ? [5, 6] : [6, 0];   // getUTCDay: 0 Sunday ... 6 Saturday
const xlWeekday = n => new Date(XL_EPOCH + n * 864e5).getUTCDay();
const workdayOn = (n, market) => { const w = weekendOf(market); let d = n; while (w.includes(xlWeekday(d))) d++; return d; };
const addWorkdays = (n, k, market) => { const w = weekendOf(market); let d = n, left = k; while (left > 0) { d++; if (!w.includes(xlWeekday(d))) left--; } return d; };
const acceptedOn = o => { const m = String(o.get('Notes') || '').match(/LinkedIn accepted (\d{4}-\d{2}-\d{2})/); return m ? xlDate(m[1]) : 0; };
const fuConnected = o => acceptedOn(o) ? 'connected' : lc(clean(o.get('Channel'))) === 'email' ? 'email'
  : /,\s*message\b|\(message\)|sent as a message|LinkedIn message/i.test(String(o.get('Notes') || '')) ? 'message' : '';
const followupsPlan = (pipe, outr, date, li = {}) => {
  const today = xlDate(date), byId = new Map(pipe.rows.map(r => [String(clean(r.get('ID'))), r]));
  const OPEN = (FU().open_statuses || ['Applied', 'Outreach Sent']).map(lc), after = Number((CFG.follow_up || {}).after_days || 7);
  const alumAfter = Number(FU().alumni_after_days || 3), withdrawDays = Number(FU().withdraw_days || 21);
  const due = [], none = [], pending = [];
  for (const o of outr.rows) {
    const sent = dayNum(o.get('Date Sent')); if (!sent) continue;
    if (lc(clean(o.get('Replied?'))) === 'yes' || clean(o.get('Outcome')) || /not sending|don't send|invitation withdrawn/i.test(String(o.get('Notes') || ''))) continue;
    const pid = String(clean(o.get('Linked Pipeline ID'))), r = byId.get(pid);
    if (!r || !OPEN.includes(lc(clean(r.get('Status')))) || NO_OUTREACH_RE.test(String(r.get('Notes') || ''))) continue;
    const fuSent = dayNum(o.get('Follow-up Sent'));
    if (fuSent) continue;   // one follow-up per Outreach row, ever
    const market = clean(r.get('Market')), conn = fuConnected(o), acc = acceptedOn(o);
    const base = { row: o.n, pid, company: clean(o.get('Company')) || clean(r.get('Company')), role: clean(r.get('Role')), name: clean(o.get('Name')), title: clean(o.get('Their Role')),
      type: clean(o.get('Type')), profile: clean(o.get('LinkedIn Profile')), sent: xlToIso(sent) };
    if (!conn) {
      const days = today - sent;
      pending.push({ ...base, state: liState(o), days_pending: days, withdraw: days >= withdrawDays });
      continue;
    }
    const alum = /^alumni/i.test(clean(o.get('Type')));
    const when = alum && acc ? addWorkdays(acc, alumAfter, market) : workdayOn(Math.max(sent, acc) + after, market);
    if (when > today) continue;
    due.push({ ...base, state: conn === 'email' ? 'email' : 'connected', accepted: acc ? xlToIso(acc) : '', due: xlToIso(when), followed: '',
      // an alum's follow-up is the referral ask (template 6, alumni.referral_template), not the chat follow-up;
      // a Follow-up (draft) cell that already asks for a referral is kept
      draft: alum && alumReferral(o, r) ? (/\brefer/i.test(String(o.get('Follow-up (draft)') || '')) ? String(o.get('Follow-up (draft)')).trim() : alumReferral(o, r))
        : clean(o.get('Follow-up (draft)')) ? String(o.get('Follow-up (draft)')).trim() : followText(o.get('Name'), r.get('Role'), clean(o.get('Company')) || r.get('Company')),
      own_draft: !!clean(o.get('Follow-up (draft)')), referral: !!(alum && alumReferral(o, r)) });
  }
  const sentPids = new Set(outr.rows.filter(o => dayNum(o.get('Date Sent'))).map(o => String(clean(o.get('Linked Pipeline ID')))));
  for (const r of pipe.rows) {
    if (lc(clean(r.get('Status'))) !== 'applied' || !dayNum(r.get('Applied Date'))) continue;
    if (NO_OUTREACH_RE.test(String(r.get('Notes') || ''))) continue;   // "No outreach (...)" in Notes: no first-contact notes
    const pid = String(clean(r.get('ID'))); if (sentPids.has(pid)) continue;
    none.push({ pid, company: clean(r.get('Company')), role: clean(r.get('Role')), market: clean(r.get('Market')), track: clean(r.get('Track')), applied: xlToIso(dayNum(r.get('Applied Date'))),
      ...peopleSearch(r, li), note: firstNote(r.get('Role'), r.get('Company'), r.get('Track')),
      ...firstNotes(r.get('Role'), r.get('Company'), r.get('Track'), r.get('Market')) });
  }
  due.sort((a, b) => a.due.localeCompare(b.due) || Number(a.pid) - Number(b.pid));
  none.sort((a, b) => a.applied.localeCompare(b.applied) || Number(a.pid) - Number(b.pid));
  pending.sort((a, b) => b.days_pending - a.days_pending || Number(a.pid) - Number(b.pid));
  return { due, none, pending };
};
// GET /log-outreach: one LinkedIn contact the user reached by hand. q = { date, pid, type (Note | Alumni referral | Follow-up), name,
// title, profile, sent_as (invitation | message), row, note }. With row= (an Outreach sheet row), or an existing row with the same
// profile and Linked Pipeline ID, a follow-up is recorded on that row: Follow-up Sent (only when empty), Next Follow-up a week
// on, a Notes line. Otherwise a new Outreach row (Date Sent = date). An Alumni referral keeps the Pipeline Status and adds a
// Pipeline Notes line; a Note or a first-contact Follow-up on an Applied row fills Outreach Date and moves it to Outreach Sent.
const LOG_TYPES = ['Note', 'Alumni referral', 'Follow-up'];
const logOutreachPlan = (pipe, outr, q) => {
  const cells = new Map(), results = [];
  const set = (t, r, name, value, what) => { const a = t.cell(r, name); if (!a) return false; if (String(r.get(name) ?? '') === String(value)) return false; cells.set(t.sheet + '!' + a, { sheet: t.sheet, address: a, values: [[value]], what }); return true; };
  const addNote = (t, r, line) => { const old = String(r.get('Notes') ?? ''); if (old.includes(line)) return false; return set(t, r, 'Notes', clean(old) ? old + '\n' + line : line, 'note'); };
  const date = q.date, day = xlDate(date);
  let type = LOG_TYPES.find(x => lc(x) === lc(clean(q.type))) || '';
  const sentAs = ['invitation', 'message'].includes(lc(q.sent_as)) ? lc(q.sent_as) : '';
  if (!type) return { error: 'type must be Note, Alumni referral or Follow-up' };
  if (!sentAs) return { error: 'sent_as must be invitation or message' };
  const pr = pipe.rows.find(x => String(clean(x.get('ID'))) === String(q.pid));
  if (!pr) return { error: `Pipeline ${q.pid}: not a Pipeline row; nothing changed` };
  const pid = String(q.pid), name = nameCase(clean(q.name)), key = liKey(q.profile), extra = clean(q.note);
  let row = null, followup = false;
  if (clean(q.row)) {
    row = outr.rows.find(o => String(o.n) === String(clean(q.row)));
    if (!row) return { error: `Outreach row ${q.row} not found; nothing changed` };
    if (String(clean(row.get('Linked Pipeline ID'))) !== pid) return { error: `Outreach row ${q.row} is linked to Pipeline ${clean(row.get('Linked Pipeline ID')) || '(none)'}, not ${pid}; nothing changed` };
  } else if (key) row = outr.rows.find(o => String(clean(o.get('Linked Pipeline ID'))) === pid && liKey(o.get('LinkedIn Profile')) === key) || null;
  // type=Follow-up with no row id and no earlier contact with this person is a first contact: Type Note
  let asNote = '';
  if (type === 'Follow-up' && !clean(q.row) && (!row || !dayNum(row.get('Date Sent')))) { type = 'Note'; asNote = 'type=Follow-up with no row id: logged as Note'; }
  if (row && !dayNum(row.get('Date Sent'))) {   // the agent's own draft row for this person, not sent yet: this is the first contact
    set(outr, row, 'Date Sent', day, 'date sent');
    addNote(outr, row, `${type}, ${date}, ${sentAs}` + (extra ? ` (${extra})` : ''));
    if (name && !clean(row.get('Name'))) set(outr, row, 'Name', name, 'name');
    results.push(`Outreach row ${row.n} (${clean(row.get('Name')) || name}): Date Sent ${date} (${sentAs})`);
  } else if (row) {
    // a row already sent is followed up only by type=Follow-up, sent as a message, on a later day.
    // A second call for the same first contact (a Note, an Alumni referral, an invitation, or the same day) changes nothing:
    // on 4 Dec each invitation was logged twice and the second call wrote Follow-up Sent on 12 rows.
    const sentDay = dayNum(row.get('Date Sent')), who = clean(row.get('Name')) || name;
    const same = why => ({ cells: [], append: null, results: [...(asNote ? [asNote] : []), `already logged: Outreach row ${row.n} (${who}) was sent ${xlToIso(sentDay)}; ${why}; nothing changed`], pid, type });
    if (type !== 'Follow-up') return same(`${type === 'Note' ? 'a Note' : 'an ' + type} to someone already contacted for this role is not a follow-up`);
    if (day <= sentDay) return same('a follow-up needs a later day than the first contact');
    if (sentAs !== 'message') return same('a follow-up goes as a message to a connection; an invitation is the first contact');
    if (dayNum(row.get('Follow-up Sent')) === day) return same(`its follow-up of ${date} is already logged`);
    const acc = acceptedOn(row), mkt = clean(pr.get('Market')), alumRow = /^alumni/i.test(clean(row.get('Type')));
    const dueDay = alumRow && acc ? addWorkdays(acc, Number(FU().alumni_after_days || 3), mkt) : workdayOn(Math.max(sentDay, acc) + Number((CFG.follow_up || {}).after_days || 7), mkt);
    if (day < dueDay) results.push(`early: the follow-up queue has it due ${xlToIso(dueDay)} (${acc ? 'accepted ' + xlToIso(acc) : 'no acceptance logged'})`);
    const fuSent = dayNum(row.get('Follow-up Sent')), fuDue = dayNum(row.get('Follow-up Due')) || dayNum(row.get('Date Sent')) + Number((CFG.follow_up || {}).after_days || 7);
    const nextDays = Number(FU().next_days || 7); followup = true;
    if (!fuSent) set(outr, row, 'Follow-up Sent', day, 'follow-up sent');
    const next = Math.max(fuDue + nextDays, day + nextDays);
    set(outr, row, 'Next Follow-up', next, 'next follow-up');
    addNote(outr, row, `Follow-up sent ${date} (${sentAs})` + (extra ? ` (${extra})` : ''));
    results.push(`Outreach row ${row.n} (${clean(row.get('Name'))}): follow-up sent ${date}${fuSent ? ' (Follow-up Sent kept: ' + xlToIso(fuSent) + ')' : ''}, next follow-up ${xlToIso(next)}`);
  } else {
    const dup = outr.rows.find(o => String(clean(o.get('Linked Pipeline ID'))) === pid && normName(o.get('Name')) === normName(name) && name
      && lc(clean(o.get('Type'))) === lc(type) && dayNum(o.get('Date Sent')) === day);
    if (dup) return { cells: [], append: null, results: [...(asNote ? [asNote] : []), `already logged: Outreach row ${dup.n} (${clean(dup.get('Name'))}, ${type}, ${date}); nothing changed`], pid, type };
    if (!name) return { error: 'name is needed for a new Outreach row' };
    results.push(`new Outreach row: ${name} (${clean(q.title) || 'no title'}), ${type}, Date Sent ${date} (${sentAs})`);
  }
  const append = row ? null : {
    'Name': name, 'Company': clean(pr.get('Company')), 'Their Role': clean(q.title), 'Type': type, 'Market': clean(pr.get('Market')), 'Channel': 'LinkedIn',
    'Date Sent': day, 'Replied?': '', 'Reply Date': '', 'Follow-up Due': OUT_FOLLOW_F, 'Linked Pipeline ID': Number(pid) || pid, 'Outcome': '',
    'Notes': `${type}, ${date}, ${sentAs}` + (extra ? ` (${extra})` : ''), 'LinkedIn Profile': clean(q.profile), 'Contact Source': 'Logged by the Log outreach link',
    'Contact Check': '', 'Run ID': 'manual-' + date.replace(/-/g, '') };
  // Pipeline: a referral ask keeps its Status (a Notes line); a note or a first-contact follow-up moves Applied -> Outreach Sent
  const firstContact = !row || !dayNum(row.get('Date Sent'));
  const st = clean(pr.get('Status'));
  if (type === 'Alumni referral') {
    if (addNote(pipe, pr, `Referral ask sent to ${name || clean(row && row.get('Name'))} ${date}`)) results.push(`Pipeline ${pid}: Notes "Referral ask sent to ${name || clean(row && row.get('Name'))} ${date}" (Status ${st} kept)`);
  } else if (firstContact && isActiveStatus(st)) {
    if (!dayNum(pr.get('Outreach Date'))) { set(pipe, pr, 'Outreach Date', day, 'outreach date'); results.push(`Pipeline ${pid}: Outreach Date ${date}`); }
    if (lc(st) === 'applied') { set(pipe, pr, 'Status', 'Outreach Sent', 'status'); results.push(`Pipeline ${pid}: Status Applied -> Outreach Sent`); }
  }
  if (asNote) results.unshift(asNote);
  return { cells: [...cells.values()], append, results, pid, followup, type };
};
// LinkedIn notification emails (every folder): "<Name> accepted your invitation", "<Name> sent you a new message",
// "<Name> replied to your message". -> { kind: 'accepted' | 'message', name, company } or {}
const liSocial = msg => {
  const S = IB().linkedin_social || {}, addr = lc(((msg.from || {}).emailAddress || {}).address || '');
  if (!(S.senders || []).map(lc).includes(addr)) return {};
  const subj = clean(msg.subject).replace(/^(re|fw|fwd):\s*/i, '');
  for (const [kind, list] of [['accepted', S.accepted || []], ['message', S.message || []]]) for (const p of list) {
    const i = lc(subj).indexOf(lc(p)); if (i < 0) continue;
    let name = clean(subj.slice(0, i)).replace(/[,:\-–]+$/, '').trim();
    if (!name && /^new message from/i.test(p)) name = clean(subj.slice(i + p.length)).replace(/^[:\s]+/, '');
    name = name.replace(/^(you have a |new )/i, '').trim();
    // the sender's name "<Full Name> via LinkedIn" gives the full name when the subject has only the first name
    const via = (clean(((msg.from || {}).emailAddress || {}).name || '').match(/^(.+?)\s+via\s+LinkedIn$/i) || [])[1] || '';
    if (via && (!name || normName(via).split(' ').includes(normName(name).split(' ')[0]))) name = clean(via);
    const co = (String(((msg.body || {}).content) || msg.bodyPreview || '').match(/\bat ([A-Z][\w&.' -]{1,40}?)(?:[.,\n<]|$)/) || [])[1] || '';
    if (name && name.split(/\s+/).length <= 5) return { kind, name, company: clean(co) };
  }
  return {};
};
// One LinkedIn notification -> the one Outreach row it is about (name, then company to break a tie), or why not
const liSocialMatch = (msg, outr) => {
  const s = liSocial(msg), date = String(msg.receivedDateTime || '').slice(0, 10);
  const base = { id: msg.id, date, from: lc(((msg.from || {}).emailAddress || {}).address || ''), subject: clean(msg.subject).slice(0, 120) };
  if (!s.kind) return { ...base, why: 'not a LinkedIn accept or message email' };
  let rows = outr.rows.filter(o => normName(o.get('Name')) && normName(o.get('Name')) === normName(s.name));
  // full name first; then every word of it in the row's name ("Kim Tran" in "Mai Lan (Kim) Tran");
  // a first name alone only when one Outreach row has it
  const words = normName(s.name).split(' ').filter(Boolean);
  if (!rows.length && words.length >= 2) rows = outr.rows.filter(o => { const w = normName(o.get('Name')).split(' '); return words.every(x => w.includes(x)); });
  if (!rows.length && words.length === 1) { const f = outr.rows.filter(o => normName(o.get('Name')).split(' ')[0] === words[0]); if (new Set(f.map(o => normName(o.get('Name')))).size === 1) rows = f; }
  if (rows.length > 1 && s.company) { const c = rows.filter(o => normName(coName(o.get('Company'))) === normName(coName(s.company))); if (c.length) rows = c; }
  if (rows.length > 1) { const sent = rows.filter(o => dayNum(o.get('Date Sent'))); if (sent.length === 1) rows = sent; }
  // 5 Dec 2026 (one contact: 3 LinkedIn emails not matched): one person on several Outreach rows (the same name, or the same LinkedIn
  // profile) -> the row with the latest Date Sent; the others are named in the plan's line and left alone
  let also = [];
  if (rows.length > 1) {
    const prof = o => (lc(clean(o.get('LinkedIn Profile'))).match(/\/in\/([^/?#]+)/) || [])[1] || '';
    const onePerson = new Set(rows.map(o => normName(o.get('Name')))).size === 1 || (rows.every(o => prof(o)) && new Set(rows.map(prof)).size === 1);
    if (onePerson) {
      const sorted = rows.slice().sort((a, b) => (dayNum(b.get('Date Sent')) || 0) - (dayNum(a.get('Date Sent')) || 0) || (b.n || 0) - (a.n || 0));
      also = sorted.slice(1); rows = [sorted[0]];
    }
  }
  const type = s.kind === 'accepted' ? 'li_accepted' : 'reply';
  if (rows.length !== 1) return { ...base, type, name: s.name, why: rows.length ? `LinkedIn: ${rows.length} Outreach rows named ${s.name}` : `LinkedIn: ${s.name} not in Outreach` };
  return { ...base, type, name: s.name, company: clean(rows[0].get('Company')), out: rows, pid: clean(rows[0].get('Linked Pipeline ID')), linkedin: true,
    also: also.map(o => ({ n: o.n, company: clean(o.get('Company')), pid: clean(o.get('Linked Pipeline ID')) })) };
};
