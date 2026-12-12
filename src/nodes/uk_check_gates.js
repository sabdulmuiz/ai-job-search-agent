// applies the second check's answers to the UK roles waiting for it (Score & Gates' output,
// carried through the model step). A role the two checks do not agree on is held (Borderline, or RQF 3-5); one the second model
// could not answer stays, unchecked and never a pick. Same output as Score & Gates.
//@helpers
const s = $input.first().json;
const ans = new Map();
if (s.llm_ok) {
  let j = null; try { const txt = String((((s.llm_response || {}).choices || [])[0] || {}).message?.content || ''); const mm = txt.replace(/```json|```/g, '').match(/\{[\s\S]*\}/); j = JSON.parse(mm ? mm[0] : txt); } catch (e) { j = null; }
  for (const c of (j && Array.isArray(j.checks) ? j.checks : [])) if (c && c.id) ans.set(String(c.id), c);
}
const byLink = new Map((s.uk_check_ids || []).map(x => [x.link, x.id]));
const skipped = s.llm_ok ? '' : `the second model did not answer (${clean(s.llm_error || 'no reply').slice(0, 80)})`;
const holds = [...(s.holds || [])], held = new Set(), newUk = new Map();
let tierA = Number(s.tier_a) || 0, tierB = Number(s.tier_b) || 0, found = Number(s.contact_found) || 0;
for (const r of s.roles_out || []) {
  if (!r.uk || r.uk.label !== 'pending') continue;
  const a = ans.get(byLink.get(r.job_link));
  const l2 = r.uk.l2 || {};
  const m = { soc_code: l2.code, soc_second: l2.second, soc_confidence: l2.conf, soc_evidence: l2.quote, soc_share: l2.share, soc_subgroup: l2.subgroup };
  const g = ukGate({ title: r.role, company: s.company, description: r.jd_text || r.description, salary: r.salary, location: r.location, pinned: r.pinned }, m, r.fit_score,
    a || { skipped: skipped || 'the second model left this role out' });
  newUk.set(r.job_link, g.uk);
  if (g.hold) {
    held.add(r.job_link);
    holds.push({ ...holdRow(s.company, r.role, 'uk job code', `${g.hold} Tier ${r.tier}, fit ${r.fit_score}. ${r.job_link}`, s.domain, r.job_link), uk_fit: r.fit_score, uk: g.uk });
    if (r.tier === 'A') tierA--; else tierB--;
    if (r.contact_name) found--;
  }
}
const fix = list => (list || []).filter(r => !held.has(r.job_link)).map(r => newUk.has(r.job_link) ? { ...r, uk: newUk.get(r.job_link) } : r);
const roles_out = fix(s.roles_out), candidates_out = fix(s.candidates_out), contact_needed = fix(s.contact_needed);
const rf_need_search = !!s.role_first && (roles_out.some(r => r.tier === 'A' && !r.contact_name) || rfNeedsSecond({ roles_out, candidates_out }).length > 0);
const out = {};
for (const [k, v] of Object.entries(s)) if (!/^llm_|^uk_check_ids$|^uk_postings_saved$|^uk_llm_saved$/.test(k)) out[k] = v;
Object.assign(out, s.uk_llm_saved || {});   // the scoring step's own model fields, as Score & Gates passed them on
const st0 = out.stats || {};   // the second check's model calls count with the company's, like Score & Gates' own
out.stats = { ...st0, llm_calls: (st0.llm_calls || 0) + (s.llm_attempts || 1), llm_fallbacks: (st0.llm_fallbacks || 0) + (s.llm_fallback_count || 0) };
return [{ json: { ...out, postings: s.uk_postings_saved || s.postings, holds, roles_out, candidates_out, contact_needed, tier_a: tierA, tier_b: tierB, contact_found: found, rf_need_search,
  uk_l3: { asked: (s.uk_check_ids || []).length, answered: ans.size, held: held.size, model: s.llm_model_used || '', error: skipped } } }];
