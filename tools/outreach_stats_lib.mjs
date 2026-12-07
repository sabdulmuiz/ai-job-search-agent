// Weekly outreach numbers by contact kind: invitations sent, accepted, replied and the rates,
// for the last 7 and 30 days. Read only; works on the Outreach table's values (header row first).
// Kinds: Hiring team (Type "Hiring manager", or a manager, head, lead or founder title), Team member (Type "Hiring team", or any
// other title), Recruiter (Type "Recruiter", or a recruiter or talent title), Alumni referral (Type starting "Alumni").
// Type "Follow-up" rows are later messages, not invitations, and are left out.
const XL_EPOCH = Date.UTC(1899, 11, 30);
const dayOf = v => { const n = Number(v); if (Number.isFinite(n) && n > 20000) return Math.floor(n);
  const m = String(v ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - XL_EPOCH) / 864e5) : 0; };
export const KINDS = ['Hiring team', 'Team member', 'Recruiter', 'Alumni referral'];
export const kindOf = (type, title) => {
  const t = String(type || '').trim().toLowerCase(), r = String(title || '').toLowerCase();
  if (t.startsWith('alumni')) return 'Alumni referral';
  if (t === 'recruiter' || /\b(recruit\w*|talent|sourc(er|ing))\b/.test(r)) return 'Recruiter';
  if (t === 'hiring manager' || /\b(manager|head|lead|director|founder|co-founder|ceo|vp)\b/.test(r)) return 'Hiring team';
  return 'Team member';
};
export const outreachStats = (values, today, windows = [7, 30]) => {
  const head = (values[0] || []).map(h => String(h).trim().toLowerCase());
  const col = n => head.indexOf(n.toLowerCase());
  const get = (row, n) => { const i = col(n); return i < 0 ? '' : row[i]; };
  const now = dayOf(today);
  const out = {};
  for (const w of windows) {
    const by = Object.fromEntries(KINDS.map(k => [k, { sent: 0, accepted: 0, replied: 0 }]));
    for (const row of values.slice(1)) {
      const sent = dayOf(get(row, 'Date Sent'));
      if (!sent || now - sent >= w || now < sent) continue;
      if (String(get(row, 'Type')).trim().toLowerCase() === 'follow-up') continue;
      if (String(get(row, 'Channel')).trim().toLowerCase() !== 'linkedin') continue;
      const k = kindOf(get(row, 'Type'), get(row, 'Their Role')), notes = String(get(row, 'Notes') || '');
      by[k].sent++;
      if (/LinkedIn accepted \d{4}-\d{2}-\d{2}|,\s*message\b/i.test(notes) || String(get(row, 'Replied?')).trim().toLowerCase() === 'yes') by[k].accepted++;
      if (String(get(row, 'Replied?')).trim().toLowerCase() === 'yes') by[k].replied++;
    }
    for (const k of KINDS) { const b = by[k]; b.accept_rate = b.sent ? Math.round(b.accepted / b.sent * 100) : null; b.reply_rate = b.sent ? Math.round(b.replied / b.sent * 100) : null; }
    out[w] = by;
  }
  return out;
};
export const statsMarkdown = (stats, today) => {
  const pct = v => v == null ? '-' : v + '%';
  const lines = [`# Outreach by contact kind (${today})`, '', 'LinkedIn invitations and first messages (Type Follow-up left out). Accepted counts "LinkedIn accepted" lines, messages to connections and replies.', ''];
  for (const w of Object.keys(stats)) {
    lines.push(`## Last ${w} days`, '', '| Kind | Sent | Accepted | Replied | Accept rate | Reply rate |', '|---|---|---|---|---|---|');
    for (const k of KINDS) { const b = stats[w][k]; lines.push(`| ${k} | ${b.sent} | ${b.accepted} | ${b.replied} | ${pct(b.accept_rate)} | ${pct(b.reply_rate)} |`); }
    lines.push('');
  }
  return lines.join('\n');
};
