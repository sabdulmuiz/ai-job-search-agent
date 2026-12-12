// UK job code re-check of rows already in the tracker (12 Dec 2026, request v3 section 4). Pure functions, no personal data:
// private/uk_recheck.mjs reads the tracker, runs the two model checks and writes; test/check_uk_job_code.mjs tests these.
// the helpers (ukTitleClass, ukGate, ukCode, ukCodeTitle, ukTslCode, ukMinPay, ukGBP, pickBase, pickMark, ukArrange, clean).

const OPEN_FOR_CHECK = new Set(['Shortlisted']);

// the rows the re-check reads: UK, Status Shortlisted (never Applied or later, never another market)
export function rowsToCheck(rows, ukMarket) {
  return rows.filter(r => ukMarket(r.Market) && OPEN_FOR_CHECK.has(String(r.Status || '').trim()));
}

// a row the user added by hand: from a Job Link of their own, or typed in (no Run ID)
export const ownRow = r => /your job link/i.test(String(r['Found By'] || '') + ' ' + String(r['Found Via'] || '')) || !String(r['Run ID'] || '').trim();

const lvl = (H, c) => (H.ukCode(c) || {}).level || '';

// one row's decision. l2, l3: the two checks' raw answers (null = not run). Returns
// { action: 'withdraw' | 'borderline' | 'keep' | 'ask' | 'unchecked', uk, reason, note }
export function recheckDecision(H, { title, company = '', text, salary, location, own = false, l2 = null, l3 = null, hasText = true }) {
  const p = { title, company, description: text || '', salary: salary || '', location: location || '' };
  const tc = H.ukTitleClass(title);
  const withdrawNote = (code, why) => why === 'pay'
    ? `UK job code, SOC ${code} ${H.ukCodeTitle(code)}: stated base pay under the minimum for a new applicant (not sponsorable)`
    : `UK job code, likely SOC ${code} ${H.ukCodeTitle(code)}, RQF 3-5: not sponsorable for a new applicant`;
  const out = (action, uk, reason, note = '') => ({ action: own && action === 'withdraw' ? 'ask' : action, uk, reason, note: own && action === 'withdraw' ? '' : note });
  if (tc.cls === 'hard_hold') {
    const g = H.ukGate(p, {}, 90, null);
    return out('withdraw', g.uk, `title (${tc.rule}): SOC ${tc.codes[0]}`, withdrawNote(tc.codes[0]));
  }
  if (!hasText) {
    // no role is judged without its text: pending, never withdrawn or picked on its title (hard_hold aside)
    const g = H.ukGate(p, null, 90, null);
    g.uk.label = 'unchecked'; g.uk.why = H.UK_TEXT_PENDING || 'posting text pending'; g.uk.not_pick = true; g.uk.text_pending = true;
    return out('unchecked', g.uk, 'not checked yet (posting text pending)');
  }
  const g = H.ukGate(p, l2 || {}, 90, l3 || { skipped: 'the second check gave no answer' });
  const uk = g.uk;
  if (uk.label === 'unchecked') return out('unchecked', uk, uk.why);
  if (uk.label === 'rqf3_5') {
    // withdraw only when both layers give an RQF 3-5 or ineligible code outside the shortage list lane
    const a3 = uk.l3;
    if (!a3 || !a3.valid) { uk.label = 'unchecked'; uk.why = `second check could not run (${a3 ? a3.why : 'no answer'})`; uk.not_pick = true; return out('unchecked', uk, uk.why); }
    if (lvl(H, a3.code) === 'rqf6' || H.ukTslCode(a3.code)) {
      uk.label = 'borderline'; uk.codes = [...new Set([uk.code, a3.code])]; uk.why = `the two checks disagree on the level (${uk.code} and ${a3.code})`;
      return out('borderline', uk, uk.why);
    }
    return out('withdraw', uk, `both checks RQF 3-5 (${uk.code} / ${a3.code})`, withdrawNote(uk.code));
  }
  if (uk.label === 'borderline' || uk.label === 'pending') { if (uk.label === 'pending') uk.label = 'borderline'; return out('borderline', uk, uk.why); }
  // likely RQF 6 or the shortage list lane: the pay rule (top of the stated base under £33,400 or under the code's minimum)
  if (uk.pay && (uk.pay.top < (H.CFG_PAY_FLOOR || 33400) || (uk.min_pay && uk.pay.top < uk.min_pay)))
    return out('withdraw', uk, `stated base pay ${H.ukGBP(uk.pay.top)} under ${uk.pay.top < 33400 ? 'the £33,400 floor' : 'the minimum ' + H.ukGBP(uk.min_pay)} for SOC ${uk.code}`, withdrawNote(uk.code, 'pay'));
  // placed at a client: kept in Pipeline, never a pick, with the "Not a pick" line
  if (uk.placement) { uk.not_pick = true; return out('keep', uk, `placed at a client ('${uk.placement}')`); }
  return out('keep', uk, uk.why);
}

// the backup entry for one row: every cell the re-check may change, with its old value
export const PIPE_CELLS = ['Status', 'Next Action', 'Notes', 'UK Job Code', 'UK Skill Level', 'UK Lane', 'UK Min Base Pay', 'UK Code Check'];
export const OUT_CELLS = ['Notes', 'Follow-up (draft)'];
export function backupEntry(row, outreachRows) {
  return { id: String(row.ID), company: row.Company, role: row.Role, old_status: row.Status,
    pipeline: Object.fromEntries(PIPE_CELLS.map(c => [c, row[c] === undefined ? '' : row[c]])),
    outreach: outreachRows.map(o => ({ row: o.__row, name: o.Name || o['Contact Name'] || '', cells: Object.fromEntries(OUT_CELLS.map(c => [c, o[c] === undefined ? '' : o[c]])) })) };
}
// the writes that put a row back as it was (from the backup file)
export function restoreWrites(entry) {
  return [...Object.entries(entry.pipeline).map(([col, value]) => ({ sheet: 'Pipeline', id: entry.id, col, value })),
    ...entry.outreach.flatMap(o => Object.entries(o.cells).map(([col, value]) => ({ sheet: 'Outreach', row: o.row, col, value })))];
}

// the apply marks after the re-check: marked rows in mark order; UK rows that are no longer a pick lose the mark; UK rows that stay
// are reordered by lane with the caps (H.ukArrange); everything is renumbered 1..n. rows: { id, market, next_action, uk_lane,
// uk_check, uk_level }; drop: ids that lose the mark (withdrawn, borderline, unchecked). Returns [{ id, old, now, removed }].
export function renumberMarks(H, rows, drop) {
  const re = /^\s*(APPLY TODAY|PICK)\s*\((\d+)\)/i;
  const marked = rows.map(r => ({ r, m: String(r.next_action || '').match(re) })).filter(x => x.m).sort((a, b) => Number(a.m[2]) - Number(b.m[2]));
  const kept = marked.filter(x => !drop.has(String(x.r.id))).map(x => ({ ...x.r, _prov: /^pick$/i.test(x.m[1]) }));
  const arranged = H.ukArrange(kept);
  const out = [];
  for (const x of marked) if (!arranged.some(a => String(a.id) === String(x.r.id))) out.push({ id: x.r.id, old: x.r.next_action, now: H.pickBase(x.r.next_action), removed: true });
  arranged.forEach((r, i) => { const now = H.pickMark(i + 1, H.pickBase(r.next_action), r._prov); if (now !== r.next_action) out.push({ id: r.id, old: r.next_action, now, removed: false }); });
  return out;
}

// the groups at the top of today.md (section 4)
export const TODAY_GROUPS = ['Apply: core lane', 'Apply: likely RQF 6', 'Temporary Shortage List lane', 'Sales (3556)', 'Borderline: your call (not counted)', 'Withdrawn: likely medium-skilled'];
export function groupOf(d) {
  if (d.action === 'withdraw') return TODAY_GROUPS[5];
  if (d.action === 'borderline') return TODAY_GROUPS[4];
  const lane = d.uk && d.uk.lane;
  if (lane === 'Core') return TODAY_GROUPS[0];
  if (lane === 'Shortage list') return TODAY_GROUPS[2];
  if (lane === 'Sales') return TODAY_GROUPS[3];
  return TODAY_GROUPS[1];
}
