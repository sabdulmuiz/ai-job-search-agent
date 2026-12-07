// notes.md helpers for the "Refresh notes" link. Pure functions: tested by test/check_refresh_notes.mjs.
// An entry starts with "## <n>. <Company> - <Role>", names its Pipeline row ("Linked Pipeline ID <n>") and has one "- When:" line.
// Only the When line's text changes; the note and every other line stay exactly as written.

export const parseNotes = md => {
  const lines = String(md).split('\n'), entries = [];
  let cur = null;
  lines.forEach((l, i) => {
    const h = l.match(/^##\s+\d+\.\s+(.*)$/);
    if (h) { cur = { heading: h[1].trim(), id: '', name: '', when_line: -1, start: i }; entries.push(cur); return; }
    if (/^#{1,2}\s/.test(l)) { cur = null; return; }   // any other heading ("## No contact") ends the entry
    if (!cur) return;
    const id = l.match(/Linked Pipeline ID\s*:?\s*(\d+)/i);
    if (id && !cur.id) cur.id = id[1];
    const who = l.match(/^\s*-\s*Contact:\s*([^,]+)/i);
    if (who && !cur.name) cur.name = who[1].trim();
    if (cur.when_line < 0 && /^\s*-\s*When:/i.test(l)) cur.when_line = i;
  });
  return entries;
};

// verdicts: { "<Pipeline ID>": "READY (Applied)" | "WAIT (not applied yet)" | "SKIP (<status>)" }
export const rewriteWhen = (md, verdicts) => {
  const lines = String(md).split('\n'), changed = [];
  for (const e of parseNotes(md)) {
    const v = verdicts[e.id];
    if (!e.id || !v || e.when_line < 0) continue;
    const old = lines[e.when_line], indent = (old.match(/^(\s*)/) || ['', ''])[1];
    const next = `${indent}- When: ${v}`;
    if (old !== next) { lines[e.when_line] = next; changed.push({ id: e.id, heading: e.heading, from: old.replace(/^\s*-\s*When:\s*/i, ''), to: v }); }
  }
  return { md: lines.join('\n'), changed };
};

export const okDate = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && Number.isFinite(Date.parse(d + 'T00:00:00Z'));

// the plain page Claude in Chrome reads: "done", then company -> READY / WAIT / SKIP
export const plainPage = (date, picks, extra = []) =>
  ['done', '', `Notes for ${date}:`, ...picks.map(p => `${p.company || '(not in Pipeline, ID ' + p.id + ')'}${p.role ? ' (' + p.role + ')' : ''} -> ${String(p.when || '').split(' ')[0]}`), ...(extra.length ? ['', ...extra] : [])].join('\n') + '\n';

// the Mark Sent link's page: "done", then one line per Pipeline ID
export const markPage = (date, results, extra = []) =>
  ['done', '', `Marked sent on ${date}:`, ...results.map(r => `${r.id}${r.name ? ' ' + r.name : ''} -> ${r.result}`), ...(extra.length ? ['', ...extra] : [])].join('\n') + '\n';
// the Mark Applied link's page
export const appliedPage = (date, results, extra = []) =>
  ['done', '', `Marked applied on ${date}:`, ...results.map(r => `${r.id}${r.name ? ' ' + r.name : ''} -> ${r.result}`), ...(extra.length ? ['', ...extra] : [])].join('\n') + '\n';
// the Set status link's page
export const statusPage = (date, status, results, extra = []) =>
  ['done', '', `Set ${status} on ${date}:`, ...results.map(r => `${r.id}${r.name ? ' ' + r.name : ''} -> ${r.result}`), ...(extra.length ? ['', ...extra] : [])].join('\n') + '\n';
// the Follow-ups due page (read only). A) follow-ups due, B) applied roles with no outreach yet.
const indent = t => String(t || '').split('\n').map(l => '   ' + l).join('\n');
export const followupsPage = (date, due = [], none = [], pending = []) => {
  const out = ['done', '', `A) Due follow-ups by ${date} (connected contacts only, one follow-up per contact): ${due.length}`];
  if (!due.length) out.push('   none');
  due.forEach((d, i) => {
    out.push('', `${i + 1}. Outreach row ${d.row}, Linked Pipeline ID ${d.pid}: ${d.company} - ${d.role}`,
      `   Contact: ${d.name || '(no name)'}${d.title ? ' (' + d.title + ')' : ''}${d.type ? ', ' + d.type : ''}`,
      `   LinkedIn profile: ${d.profile || '(none)'}`,
      `   LinkedIn: ${d.state}; sent ${d.sent}${d.accepted ? ', accepted ' + d.accepted : ''}${d.followed ? ', followed up ' + d.followed : ''}; due ${d.due}`,
      `   Follow-up (${d.own_draft ? 'the row\'s own draft' : 'written from the note, ' + d.draft.length + ' characters'}):`, indent(d.draft));
  });
  out.push('', `Pending, no follow-up (invitation not accepted yet): ${pending.length}`);
  if (!pending.length) out.push('   none');
  pending.forEach((p, i) => out.push(`${i + 1}. Outreach row ${p.row}, Linked Pipeline ID ${p.pid}: ${p.name || '(no name)'} (${p.company}), sent ${p.sent}, ${p.days_pending} days pending${p.withdraw ? ': withdraw' : ''}`));
  out.push('', `B) No outreach yet (Status Applied, no Outreach row with a Date Sent): ${none.length}`);
  if (!none.length) out.push('   none');
  none.forEach((n, i) => {
    out.push('', `${i + 1}. Pipeline ${n.pid}: ${n.company} - ${n.role} (${n.market || 'no market'}${n.track ? ', ' + n.track : ''}), applied ${n.applied}`,
      `   Find the contact${n.company_page ? ' (the company\'s People tab' + (n.city ? ', ' + n.city : '') + ')' : ''}: ${n.search}${n.search_note ? ' ' + n.search_note : ''}`,
      ...(n.searches || []).slice(1).map(u => `   Also: ${u}`),
      ...(n.notes && n.notes.length
        ? [`   Who gets a note: ${n.order}. Fill every [ ] before sending: the first line must be about this person or this role (rule 11).`,
          ...n.notes.flatMap(x => [`   ${x.who} (${x.text.length} characters):`, indent(x.text)])]
        : [`   Note (${n.note.length} characters, put the first name in place of [Name]):`, indent(n.note)]));
  });
  return out.join('\n') + '\n';
};
// the Log outreach page
export const logPage = (q, results = [], extra = []) =>
  ['done', '', `Logged ${q.type || ''} for Linked Pipeline ID ${q.pid} on ${q.date}:`, ...results.map(r => '- ' + r), ...(extra.length ? ['', ...extra] : [])].join('\n') + '\n';
