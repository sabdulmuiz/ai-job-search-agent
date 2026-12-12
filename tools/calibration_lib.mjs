// Fit-score calibration (10 Dec 2026): turns your own decisions into a labelled set, measures how well the scoring
// prompt agrees with it, and picks at most 8 one-line "learned examples" for the prompt. No personal data here: the
// private runner (private/calibrate.mjs) passes in the planner reviews, Pipeline rows, posting texts and ATS ceilings.
//
// Labels come only from decisions (planner APPLY / SKIP reasons, roles applied to or left, outcomes, overrides you
// wrote) and from ATS ceilings. Posting text is only ever the thing being scored: no label, reason or example is
// taken from it, so instructions hidden in a posting cannot reach the examples.

// A SKIP counts as a fit judgement only when its reason is about the work or the level; closed, applied, duplicate,
// company-limit, sponsor, agency or "picks were full" skips say nothing about fit and are left out.
export const FIT_SKIP_RE = /\b(not a (?:good )?fit|weak fit|poor fit|off[- ]track|wrong track|admin(?:istration|istrative)?\b|mostly|too senior|senior (?:title|level|role)|years|level|quota|engineer(?:ing)?|not \w+ (?:work|area|field)|no match|gap|light on|thin on|unrelated|support role|data entry|cold calling|call cent(?:re|er))/i;
export const NON_FIT_SKIP_RE = /\b(closed|expired|no longer|not accepting|applied|duplicate|company limit|2 in 30|sponsor|agency|already|picks? (?:were|was) full|over the target|not open|could not (?:check|open)|older posting|reposted|gulf[- ]only|outside the gulf|sales outside|not sponsored|sponsorship)/i;
const APPLIED_STATUSES = ['Applied', 'Outreach Sent', 'Replied', 'Screening', 'Interview 1', 'Interview 2+', 'Case / Task', 'Offer', 'Rejected', 'Ghosted', 'Withdrawn'];
const STRONG_STATUSES = ['Screening', 'Interview 1', 'Interview 2+', 'Case / Task', 'Offer'];

const num = v => { const n = Number(v); return Number.isFinite(n) && String(v).trim() !== '' ? n : null; };
// a reason line safe to show a model: one line, no quotes or tags, no words addressed to a model, at most 110 characters
export function safeReason(text, company = '') {
  let t = String(text || '').replace(/[\r\n]+/g, ' ').replace(/[<>{}`"]/g, '').replace(/\s+/g, ' ').trim();
  if (company) t = t.split(company).join('the company');
  t = t.replace(/\b(ignore|disregard)\b[^.]*\.?/gi, '').replace(/\b(system|assistant)\s*:/gi, '').trim();
  const first = t.split(/(?<=[.;])\s+/).filter(s => !/\b(pack|ATS|ceiling|open\b|applied|not yet|rank|new today|planner pick|fit \d+)/i.test(s)).slice(0, 2).join(' ');
  return (first || t).slice(0, 110).replace(/[\s,;:-]+$/, '');
}

// reviews: [{ date, items: [{ id, company, title, verdict, reason }] }]; pipeline: [{ id, company, role, market, track, status, fit, tier }]
// texts: { id: posting text }; ats: { id: { score, ceiling } }; overrides: { id: { tier, fit, reason, pin } }
export function buildSet({ reviews = [], pipeline = [], texts = {}, ats = {}, overrides = {}, minChars = 300 }) {
  const byId = new Map(pipeline.map(r => [String(r.id), r]));
  const latest = new Map();
  for (const rv of [...reviews].sort((a, b) => String(a.date).localeCompare(String(b.date))))
    for (const it of rv.items || []) latest.set(String(it.id), { ...it, date: rv.date });
  const out = [];
  const add = (id, label) => {
    const row = byId.get(id) || {}, text = String(texts[id] || '');
    if (text.length < minChars) return;
    out.push({ id, company: row.company || label.company || '', title: row.role || label.title || '', market: row.market || '', track: row.track || '',
      model_fit_then: num(row.fit), text, ...label });
  };
  const seen = new Set();
  for (const [id, o] of Object.entries(overrides)) {
    seen.add(String(id));
    add(String(id), { expected_tier: o.tier, expected_fit: num(o.fit), label_source: 'override', reason: safeReason(o.reason), pin: !!o.pin });
  }
  for (const [id, it] of latest) {
    if (seen.has(id)) continue;
    const row = byId.get(id) || {}, fit = num(row.fit), ceil = (ats[id] || {}).ceiling;
    const reason = safeReason(it.reason, it.company || row.company);
    if (it.verdict === 'APPLY') {
      // an APPLY is a Tier A judgement; a low ATS ceiling (under 70) keeps the expected fit at the bottom of Tier A
      const f = num(ceil) != null && ceil < 70 ? 85 : Math.max(85, fit || 85);
      add(id, { expected_tier: 'A', expected_fit: f, label_source: `planner APPLY ${it.date}${num(ceil) != null ? `, ATS ceiling ${ceil}` : ''}`, reason });
      seen.add(id);
    } else if (it.verdict === 'SKIP' && FIT_SKIP_RE.test(it.reason || '') && !NON_FIT_SKIP_RE.test(it.reason || '')) {
      add(id, { expected_tier: 'B', expected_fit: Math.min(75, fit != null ? fit - 10 : 75), label_source: `planner SKIP ${it.date}`, reason });
      seen.add(id);
    }
  }
  for (const row of pipeline) {
    const id = String(row.id);
    if (seen.has(id) || !APPLIED_STATUSES.includes(row.status)) continue;
    const fit = num(row.fit), strong = STRONG_STATUSES.includes(row.status);
    add(id, { expected_tier: 'A', expected_fit: Math.max(strong ? 88 : 85, fit || 0), label_source: strong ? `outcome ${row.status}` : `applied (${row.status})`, reason: '' });
    seen.add(id);
  }
  return out.sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || Number(a.id) - Number(b.id));
}

// The calibration set in the synthetic set's format (calibration/README.md), one company per role, plus expected_fit.
export function toFiles(set) {
  const inputs = set.map(e => ({ example_id: 'role-' + e.id, company_evidence: { company: e.company, domain: '', market: e.market, track: e.track, startup: false },
    postings: [{ job_id: 'r' + e.id, title: e.title, location: e.market, job_market: e.market, posted_date: '', date_source: 'calibration', description: e.text }], search_results: [] }));
  const expected = set.map(e => ({ example_id: 'role-' + e.id, job_id: 'r' + e.id, expected_tier: e.expected_tier, expected_disqualified: false, expected_contact: null,
    expected_fit: e.expected_fit, label_source: e.label_source, reason: e.reason }));
  return { inputs, expected };
}

// got: { id: { tier: 'A'|'B'|'Skip', fit } }. Tier match counts a held role (Skip) as B; fit within +-10 of the expected fit.
export function agreement(set, got) {
  let roles = 0, tier = 0, fit = 0, fitN = 0;
  const rows = [];
  for (const e of set) {
    const g = got[e.id]; if (!g) continue;
    roles++;
    const t = g.tier === 'Skip' ? 'B' : g.tier;
    const tm = t === e.expected_tier; if (tm) tier++;
    let fm = null;
    if (e.expected_fit != null && g.fit != null) { fitN++; fm = Math.abs(g.fit - e.expected_fit) <= 10; if (fm) fit++; }
    rows.push({ id: e.id, title: e.title, expected: `${e.expected_tier} ${e.expected_fit ?? ''}`.trim(), got: `${g.tier} ${g.fit ?? ''}`.trim(), tier_ok: tm, fit_ok: fm });
  }
  const pct = (a, b) => b ? Math.round(1000 * a / b) / 10 : 0;
  return { roles, tier_match: tier, fit_within: fit, fit_roles: fitN, tier_pct: pct(tier, roles), fit_pct: pct(fit, fitN), rows };
}
// better: more tier matches, or as many tier matches and more fits within 10
export const improved = (before, after) => after.roles > 0 && (after.tier_pct > before.tier_pct || (after.tier_pct === before.tier_pct && after.fit_pct > before.fit_pct));

export function exampleLine(e) {
  const what = e.expected_tier === 'A' ? `a good fit, about ${e.expected_fit ?? 85}` : `about ${e.expected_fit ?? 70} or below (Tier B)`;
  return `"${String(e.title).replace(/"/g, '')}" (${e.track || 'any track'}): ${what}${e.reason ? ` - ${e.reason}` : ''}`;
}
// Pinned examples first, then the roles the model got most wrong (tier miss first, then the widest fit gap), at most max.
export function chooseExamples(set, got, { max = 8 } = {}) {
  const pinned = set.filter(e => e.pin);
  const miss = set.filter(e => !e.pin && got[e.id]).map(e => {
    const g = got[e.id], t = g.tier === 'Skip' ? 'B' : g.tier;
    return { e, tierMiss: t !== e.expected_tier, gap: e.expected_fit != null && g.fit != null ? Math.abs(g.fit - e.expected_fit) : 0 };
  }).filter(x => x.tierMiss || x.gap > 10).sort((a, b) => (b.tierMiss - a.tierMiss) || b.gap - a.gap);
  // keep both directions in the block: not only "lower" examples
  const lines = [...pinned.map(exampleLine)];
  for (const x of miss) { if (lines.length >= max) break; const l = exampleLine(x.e); if (!lines.includes(l)) lines.push(l); }
  return lines.slice(0, max);
}
export const nextVersion = v => { const m = String(v || '').match(/cal-(\d+)/); return 'cal-' + (m ? Number(m[1]) + 1 : 1); };

// ---- 11 Dec 2026: calibration between Sundays ----
// Fit disagreements since the last calibration: a role the model scored 90 or more that the planner skipped for fit, or a role
// scored under 75 that you applied to. No model calls. since: 'YYYY-MM-DD' (the last calibration's date; decisions after it count).
export function fitDisagreements({ reviews = [], pipeline = [], since = '' }) {
  const byId = new Map(pipeline.map(r => [String(r.id), r]));
  const out = [], seen = new Set();
  for (const rv of [...reviews].sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
    if (since && !(String(rv.date) > since)) continue;
    for (const it of rv.items || []) {
      const id = String(it.id), row = byId.get(id) || {}, fit = num(row.fit);
      if (it.verdict !== 'SKIP' || fit == null || fit < 90 || seen.has(id)) continue;
      if (!FIT_SKIP_RE.test(it.reason || '') || NON_FIT_SKIP_RE.test(it.reason || '')) continue;
      seen.add(id); out.push({ id, kind: 'skipped_high', fit, date: rv.date, company: row.company || it.company || '', role: row.role || it.title || '' });
    }
  }
  for (const r of pipeline) {
    const id = String(r.id), fit = num(r.fit), applied = String(r.applied || '').slice(0, 10);
    if (seen.has(id) || fit == null || fit >= 75 || !APPLIED_STATUSES.includes(r.status) || !/^\d{4}-\d\d-\d\d$/.test(applied)) continue;
    if (since && !(applied > since)) continue;
    seen.add(id); out.push({ id, kind: 'applied_low', fit, date: applied, company: r.company || '', role: r.role || '' });
  }
  return out;
}
export function disagreementLine(list, since) {
  const from = since ? ` since the last calibration (${since})` : '';
  if (!list.length) return `Fit disagreements: none${from}.`;
  const what = d => d.kind === 'skipped_high' ? `fit ${d.fit}, planner skipped for fit` : `fit ${d.fit}, you applied`;
  return `Fit disagreements: ${list.length}${from}: ` + list.map(d => `${d.id} ${d.company} (${what(d)})`).join('; ') + '.';
}
// The evening early trigger: run the calibration tonight only when all of these hold. Groq's day is the UTC day; the next morning
// run starts on a new UTC day, so tonight's calls never take its tokens, but they share today's allowance with this morning's runs.
// s: { count, min, hm (local HHMM), after_hm, running, on_mains, groq_used_today, allowance, reserve, need }
export function triggerDecision(s) {
  const min = s.min ?? 5, after = s.after_hm ?? 2030;
  if ((s.count || 0) < min) return { go: false, why: `${s.count || 0} fit disagreements since the last calibration (needs ${min})` };
  if ((s.hm ?? 0) < after) return { go: false, why: `before ${String(after).padStart(4, '0').replace(/(\d\d)$/, ':$1')}` };
  if (s.running) return { go: false, why: 'an n8n run is going' };
  if (!s.on_mains) return { go: false, why: 'the Mac is on battery' };
  const left = Number(s.allowance || 0) - Number(s.groq_used_today || 0) - Number(s.reserve || 0);
  if (!Number.isFinite(left) || left < Number(s.need || 0)) return { go: false, why: `Groq: ${Math.max(0, Math.round(left))} tokens left today after the reserve, about ${s.need} needed` };
  return { go: true, why: `${s.count} fit disagreements`, budget: Math.max(0, Math.floor(left)) };
}
