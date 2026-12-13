// SUMMARY EMAIL, step 1 (Batch E5): the morning summary (after a live run) or, when the Error Trigger started this execution,
// a short failure email. Content: today's picks with links and pack folders, yesterday's applications and replies, new
// Pipeline rows, warnings. No links that start runs and no tokens. Off (summary_email.enabled false), dry runs: no item.
//@helpers
const E = CFG.summary_email || {};
if (!E.enabled || !clean(E.to)) return [];
const hx = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const a = (href, text) => /^https?:\/\//i.test(String(href || '')) ? `<a href="${hx(href)}">${hx(text)}</a>` : hx(text);
const dayName = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
let err = null;
try { err = $('On Error').first().json; } catch (e) { err = null; }
const msg = (subject, html) => [{ json: { message: { subject, body: { contentType: 'HTML', content: `<div style="font-family:Arial,sans-serif;font-size:14px">${html}</div>` },
  toRecipients: [{ emailAddress: { address: clean(E.to) } }] }, me_url: `${CFG.endpoints.graph}/me?$select=mail,userPrincipalName` } }];
if (err) {
  const ex = err.execution || {}, x = ex.error || {};
  // the run guard stopped the run on purpose (Stop Notice): the Mac asleep on battery, or Graph too slow
  const sm = String(x.message || '').match(/^Stopped cleanly: (?:(battery \/ asleep|slow Graph): )?([\s\S]*)$/);
  if (sm) return msg(`Job agent, ${dayName(CFG.today)}: the run stopped (${sm[1] || 'stopped'})`, `<p>Today's run (execution ${hx(ex.id || '?')}) stopped before it began, on purpose: `
    + (sm[1] === 'battery / asleep' ? 'the Mac was asleep on battery, so the workbook could not be reached in time.' : sm[1] === 'slow Graph' ? 'the workbook (Microsoft Graph) answered too slowly.' : 'see below.')
    + `</p><p>${hx(sm[2].slice(0, 400))}</p><p>Nothing else ran and nothing else was sent. Plug the Mac in overnight; press Run on the Dashboard to run now.</p>`);
  return msg(`Job agent, ${dayName(CFG.today)}: the run failed`, `<p>Today's run (execution ${hx(ex.id || '?')}) stopped at <b>${hx(ex.lastNodeExecuted || (x.node && x.node.name) || 'an unknown step')}</b>.</p>`
    + `<p>Error: ${hx(String(x.message || 'no message').slice(0, 400))}</p><p>Nothing else was sent. The 08:45 review will look at it.</p>`);
}
if (CFG.dry_run || backlogRun()) return [];   // no summary for the evening backlog run
const B = $('Build Run Output').first().json || {};
const run = B.run_row || {}, picks = B.picks || [], newRows = B.pipeline_rows || [];
const yday = xlDate(CFG.today) - 1;
let inbox = {};
try { inbox = ($('Inbox Match').first().json || {}).summary || {}; } catch (e) { inbox = {}; }
const applied = readRows('Read Pipeline').filter(r => Math.floor(Number(cellOf(r, 'Applied Date'))) === yday);
const replies = readRows('Read Outreach').filter(r => Math.floor(Number(cellOf(r, 'Reply Date'))) === yday);
const P = (CFG.daily_picks || {}).picks || 5, maxRows = E.max_new_rows || 15;
const parts = [];
// Market focus line; "X roles ready to apply (target Y)"; the candidates the planner reviews at 09:30
const FOC = runFocus(), PS = B.pick_stats || {}, TGT = PS.target || appsTarget();
const ready = picks.filter(p => p.provisional).length;
// more than 2 UK rows whose job code check did not finish come first, in the subject too
const UKNF = B.uk_not_finished || { n: 0 }, ukBroken = Number(UKNF.n) > 2;
if (ukBroken) parts.push(`<p style="color:#b00"><b>UK job code check did not finish on ${UKNF.n} of ${UKNF.of} UK roles: they cannot be picks until it does.</b> ${(UKNF.rows || []).slice(0, 8).map(r => hx(r.company) + ' (' + hx(r.why) + ')').join('; ')}</p>`);
if (FOC) parts.push(`<p><b>Market focus is set to ${hx(FOC)} on the Dashboard; set it to All markets to go back.</b></p>`);
parts.push(`<h3>${ready} roles ready to apply (target ${TGT})</h3><p>Provisional until the planner's review (09:30); packs follow at 11:15 for the final list. ${picks.length} candidates in all${PS.filled_80_84 ? `, ${PS.filled_80_84} filled from 80-84` : ''}.`
  + (picks.length < (PS.need || 0) ? ` Short: only ${picks.length} of ${PS.need} candidates found${FOC ? ' in ' + hx(FOC) : ''}${Number(run.topup_rounds) ? ` after ${run.topup_rounds} top-up round(s)` : ''}.` : '') + '</p>');
parts.push(picks.length ? '<ol>' + picks.map(p => `<li>${p.provisional ? '' : '<i>Reserve</i>: '}<b>${hx(p.company)}</b>, ${hx(p.role)} (${hx(p.market)}, fit ${hx(p.fit)}${p.filled_80_84 ? ', filled from 80-84' : ''}${p.posted_days_ago != null ? `, posted ${p.posted_days_ago}d ago` : ''}): ${a(p.apply_link || p.job_link, 'job')}`
  + (p.linkedin_link ? ` | ${a(p.linkedin_link, 'LinkedIn')}` : '')
  + (p.contact && p.contact.name ? `<br>Contact: ${a(p.contact.linkedin, p.contact.name)}${p.contact.note_ready ? ', note ready in Outreach' : ''}` : '') + '</li>').join('') + '</ol>' : '<p>No picks today.</p>');
parts.push('<h3>Yesterday</h3><ul>'
  + `<li>Applications: ${applied.length ? applied.map(r => hx(cellOf(r, 'Company')) + ' (' + hx(cellOf(r, 'Role')) + ')').join('; ') : 'none recorded'}</li>`
  + `<li>Replies: ${replies.length ? replies.map(r => hx(cellOf(r, 'Name')) + ' at ' + hx(cellOf(r, 'Company'))).join('; ') : 'none recorded'}</li>`
  + ((inbox.matched || []).length ? `<li>Inbox: ${inbox.matched.map(m => hx(m.type) + ' from ' + hx(m.company)).join('; ')}${inbox.write ? '' : ' (preview only: nothing changed in the tracker)'}</li>` : '')
  + ((inbox.proposals || []).length ? `<li>Proposed from the inbox, for the planner to confirm: ${inbox.proposals.map(x => hx(x.company) + ' (Pipeline ' + hx(x.pipeline_id) + '): ' + hx(x.status_now) + ' to ' + hx(x.proposed) + ', "' + hx(x.subject) + '" from ' + hx(x.from)).join('; ')}</li>` : '')   // 6 Dec 2026 (item 14)
  + ((inbox.not_matched || []).length ? `<li>Inbox, not matched: ${inbox.not_matched.length} (see inbox_${hx(CFG.today)}.json)</li>` : '')
  // LinkedIn accepted / message emails whose name is not one Outreach row: listed by name, never guessed
  + ((inbox.not_matched || []).filter(m => /^LinkedIn: /.test(m.why || '')).length ? `<li>LinkedIn names not matched to Outreach: ${(inbox.not_matched || []).filter(m => /^LinkedIn: /.test(m.why || '')).map(m => hx(m.subject)).join('; ')}</li>` : '') + '</ul>');
parts.push(`<h3>New Pipeline rows (${newRows.length})</h3>` + (newRows.length ? '<ul>' + newRows.slice(0, maxRows).map(r => `<li>${hx(r.Company)}, ${hx(r.Role)} (${hx(r.Market)}, Tier ${hx(r.Tier)}, fit ${hx(r['Fit Score'])}): ${a(r['Apply Link'] || r['Job Link'], 'job')}</li>`).join('')
  + (newRows.length > maxRows ? `<li>and ${newRows.length - maxRows} more in Pipeline</li>` : '') + '</ul>' : '<p>None.</p>'));
const warn = [];
// the catch-up says it started on battery; a scheduled run goes by the browser reader's power check this morning
const bPower = (() => { try { const b = ($('Browser Jobs').first().json || {}).browser || {}; return String(b.written_at || '').slice(0, 10) === CFG.today ? (b.power || {}).source : ''; } catch (e) { return ''; } })();
if (CFG.power === 'battery' || (!CFG.power && bPower === 'on battery')) warn.unshift('Mac was on battery; plug it in overnight.');
const BG = (CFG.llm || {}).daily_budget || {};
if (Number(run.groq_limited) > 0) warn.push(`${run.groq_limited} role(s) left unscored at the Groq limit`);
if (Number(run.groq_tokens_day) >= (BG.allowance || 200000) * (BG.warn_share || 0.5)) warn.push(`Groq: ${Number(run.groq_tokens_day).toLocaleString('en-GB')} tokens used today`);
if (run.serper_credits_left !== '' && run.serper_credits_left != null && Number(run.serper_credits_left) < 300) warn.push(`Serper credits left: ${run.serper_credits_left}`);
if (run.hunter_credits_left !== '' && run.hunter_credits_left != null && Number(run.hunter_credits_left) < 10) warn.push(`Hunter credits left: ${run.hunter_credits_left}`);
if (Number(run.apify_usd_month) >= Number((((CFG.sources || {}).apify || {}).stop_usd) || 4.5) * 0.9) warn.push(`Apify this month: $${run.apify_usd_month}`);
if (clean(run.sources_broken)) warn.push(`Sources with nothing for a while: ${run.sources_broken}`);
// never-researched companies left for backlog_warn_days live runs in a row
{ const nd = Number(CFG.backlog_warn_days || 5), rows = readRows('Read Runs').filter(r => lc(cellOf(r, 'mode')) === 'live' && clean(cellOf(r, 'backlog_never')) !== '').slice(-(nd - 1));
  if (Number(run.backlog_never) > 0 && rows.length >= nd - 1 && rows.every(r => Number(cellOf(r, 'backlog_never')) > 0)) warn.push(`${run.backlog_never} Target Companies never researched, ${nd} runs in a row (${run.backlog_overdue} overdue rechecks)`); }
if (Number(run.deferred_by_budget) > 0) warn.push(`${run.deferred_by_budget} companies left for the next run by the Groq budget guard`);
// the daily official-data check's changes and alerts, and today's UK holds by kind
for (const x of [...(((B.uk_official || {}).changes) || []), ...(((B.uk_official || {}).alerts) || [])].slice(0, 6)) warn.push('Official UK data: ' + String(x).replace(/^Official UK data: /, ''));
if ((((B.picks_file || {}).uk_held) || []).length) warn.push('UK job code holds today: ' + B.picks_file.uk_held.map(h => `${h.n} ${{ borderline: 'Borderline (your call)', rqf3_5: 'likely medium-skilled', pay: 'base pay under the minimum' }[h.kind] || h.kind}`).join(', '));
if ((B.expired || []).length) warn.push(`${B.expired.length} Shortlisted row(s) marked Expired (no longer on their board)`);
// an Expired row you had your own note on
for (const e of (B.expired || []).filter(x => x.own_note)) warn.push(`${e.company} (ID ${e.id}, ${e.role || ''}) is now Expired. Check: you had a note on this row ("${e.own_note}")`);
parts.push('<h3>Warnings</h3>' + (warn.length ? '<ul>' + warn.map(w => `<li>${hx(w)}</li>`).join('') + '</ul>' : '<p>None.</p>'));
parts.push(`<p style="color:#666">Run ${hx(run.run_id || CFG.run_id)}: ${hx(run.companies_in)} companies, ${hx(run.roles_scored)} roles scored, ${hx(run.holds)} holds, ${hx(run.runtime_sec)} s.</p>`);
const drafts = (B.outreach_rows || []).length;
const n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
// the subject gives the backups too ("8 picks + 2 backups")
return msg(`Job agent, ${dayName(CFG.today)}${FOC ? ` [${FOC} focus]` : ''}: ${ukBroken ? `UK check not finished on ${UKNF.n} roles, ` : ''}${ready} roles ready to apply (target ${TGT}), ${n(newRows.length, 'new role')}, ${n(drafts, 'draft')}`, parts.join('\n'));
