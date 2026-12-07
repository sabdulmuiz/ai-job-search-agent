// Sunday dashboard (6 Dec 2026, item 19): one self-contained HTML file from the Pipeline, Outreach and Runs tables' values
// (header row first). No outside scripts, fonts or images: inline SVG, CSS colours for light and dark, hover tooltips through SVG
// <title>, and a table under every chart. Read only; private/dashboard.mjs fetches the tables and writes the file.
import { outreachStats, kindOf, KINDS } from './outreach_stats_lib.mjs';

const XL_EPOCH = Date.UTC(1899, 11, 30);
const dayOf = v => { const n = Number(v); if (Number.isFinite(n) && n > 20000) return Math.floor(n);
  const m = String(v ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - XL_EPOCH) / 864e5) : 0; };
const iso = d => new Date(XL_EPOCH + d * 864e5).toISOString().slice(0, 10);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const table = values => { const head = (values[0] || []).map(h => String(h).trim().toLowerCase()); return { rows: values.slice(1), get: (r, n) => { const i = head.indexOf(n.toLowerCase()); return i < 0 ? '' : r[i]; }, has: n => head.includes(n.toLowerCase()) }; };

export const FUNNEL = ['Shortlisted', 'Applied', 'Outreach Sent', 'Replied', 'Screening', 'Interview 1', 'Interview 2+', 'Case / Task', 'Offer'];
export const CLOSED = ['Rejected', 'Ghosted', 'Withdrawn', 'Expired', 'Not accepting applications'];
export const SOURCES = [['src_li_alert', 'LinkedIn alerts'], ['src_indeed_alert', 'Indeed alerts'], ['src_gulftalent_alert', 'GulfTalent alerts'], ['src_naukrigulf_alert', 'Naukrigulf alerts'],
  ['src_bayt_alert', 'Bayt alerts'], ['src_apify_li', 'Apify LinkedIn'], ['src_apify_indeed', 'Apify Indeed'], ['src_jsearch', 'JSearch'], ['src_li_search', 'LinkedIn search']];

// ---- the numbers ----
// ---- rejections (7 Dec 2026, D10): read only. Every applied row split by market, track, CV type, ATS score band, posting age
// when applied, and with or without outreach; the days from Applied Date to the rejection; quick rejections (2 days or fewer)
// listed. Each figure carries the number of rows it rests on; a group under FEW applied rows is marked.
export const FEW = 5;
// the rejection email's own date first ("Rejection email <date>", "Rejected: email <date>", "Inbox <date>: rejection"), then the
// day the status was proposed or set
const REJ_DATES = [/Rejection email (\d{4}-\d{2}-\d{2})/, /Rejected: email (\d{4}-\d{2}-\d{2})/, /Inbox (\d{4}-\d{2}-\d{2}): rejection/i,
  /Proposed Rejected (\d{4}-\d{2}-\d{2})/, /Rejected (\d{4}-\d{2}-\d{2})/];
const rejDate = t => { for (const re of REJ_DATES) { const m = t.match(re); if (m) return m[1]; } return ''; };
const band = v => v == null ? 'no ATS score' : v < 60 ? 'under 60' : v < 75 ? '60-74' : v < 85 ? '75-84' : '85+';
const ageBand = d => d == null ? 'posting date unknown' : d <= 2 ? '0-2 days' : d <= 7 ? '3-7 days' : '8+ days';
const cvType = v => { const t = String(v || '').trim().toLowerCase(); return !t ? 'not recorded' : /light/.test(t) ? 'Light tailored' : /tailor/.test(t) ? 'Tailored' : 'Master / send copy'; };
export const rejectionData = (P, O, ats = {}) => {
  const sentFor = new Set(O.rows.filter(r => dayOf(O.get(r, 'Date Sent'))).map(r => String(O.get(r, 'Linked Pipeline ID')).trim()));
  const rows = P.rows.filter(r => dayOf(P.get(r, 'Applied Date'))).map(r => {
    const id = String(P.get(r, 'ID')).trim(), applied = dayOf(P.get(r, 'Applied Date')), posted = dayOf(P.get(r, 'Posted Date'));
    const rejected = String(P.get(r, 'Status')).trim() === 'Rejected';
    const rd = rejected ? rejDate(String(P.get(r, 'Notes')) + '\n' + String(P.get(r, 'Next Action'))) : '';
    const rej = rd ? dayOf(rd) : 0;
    return { id, company: String(P.get(r, 'Company')).trim(), role: String(P.get(r, 'Role')).trim(), rejected, days: rej && rej >= applied ? rej - applied : null,
      g: { Market: String(P.get(r, 'Market')).trim() || 'not recorded', Track: String(P.get(r, 'Track')).trim() || 'not recorded', 'CV type': cvType(P.get(r, 'CV Version')),
        'ATS score': band(ats[id] == null ? null : Number(ats[id])), 'Posting age when applied': ageBand(posted && applied >= posted ? applied - posted : null),
        Outreach: dayOf(P.get(r, 'Outreach Date')) || sentFor.has(id) ? 'with outreach' : 'without outreach' } };
  });
  const dims = ['Market', 'Track', 'CV type', 'ATS score', 'Posting age when applied', 'Outreach'].map(dim => {
    const m = new Map();
    for (const r of rows) { const k = r.g[dim], b = m.get(k) || { group: k, applied: 0, rejected: 0 }; b.applied++; if (r.rejected) b.rejected++; m.set(k, b); }
    return { dim, groups: [...m.values()].sort((a, b) => b.applied - a.applied || a.group.localeCompare(b.group)).map(b => ({ ...b, few: b.applied < FEW })) };
  });
  const timed = rows.filter(r => r.rejected && r.days != null), srt = timed.map(r => r.days).sort((a, b) => a - b);
  const median = srt.length ? (srt.length % 2 ? srt[(srt.length - 1) / 2] : (srt[srt.length / 2 - 1] + srt[srt.length / 2]) / 2) : null;
  return { applied: rows.length, rejected: rows.filter(r => r.rejected).length, timed: timed.length, no_date: rows.filter(r => r.rejected && r.days == null).length, median,
    quick: timed.filter(r => r.days <= 2).sort((a, b) => a.days - b.days || Number(a.id) - Number(b.id)).map(r => ({ id: r.id, company: r.company, role: r.role, days: r.days })), dims };
};

export const dashboardData = ({ pipeline, outreach, runs, ats }, today, { weeks = 12, runsN = 14, templateDate = '' } = {}) => {
  const P = table(pipeline || [[]]), O = table(outreach || [[]]), R = table(runs || [[]]), now = dayOf(today);
  // funnel: rows that reached each stage (a row at Interview 1 has also passed Applied); closed rows counted apart
  const rank = s => FUNNEL.indexOf(String(s || '').trim());
  const funnel = FUNNEL.map((s, i) => ({ stage: s, rows: P.rows.filter(r => rank(P.get(r, 'Status')) >= i || (i <= 1 && CLOSED.includes(String(P.get(r, 'Status')).trim()) && (i === 0 || dayOf(P.get(r, 'Applied Date'))))).length }));
  const closed = CLOSED.map(s => ({ status: s, rows: P.rows.filter(r => String(P.get(r, 'Status')).trim() === s).length }));
  // applications per week (Monday weeks, by Applied Date)
  const monday = d => d - ((new Date(XL_EPOCH + d * 864e5).getUTCDay() + 6) % 7);
  const thisWeek = monday(now), perWeek = [];
  for (let w = weeks - 1; w >= 0; w--) { const start = thisWeek - 7 * w; perWeek.push({ week: iso(start), apps: P.rows.filter(r => { const d = dayOf(P.get(r, 'Applied Date')); return d >= start && d < start + 7; }).length }); }
  // sources per run: the last runsN live runs (not stopped, not backlog, not light)
  const runRows = R.rows.filter(r => String(R.get(r, 'mode')).trim() === 'live' && !/-light$/.test(String(R.get(r, 'run_id')))).slice(-runsN);
  const sources = SOURCES.filter(([k]) => R.has(k)).map(([k, label]) => ({ key: k, label, runs: runRows.map(r => Number(R.get(r, k)) || 0) }));
  const runDates = runRows.map(r => { const d = Number(R.get(r, 'date')); return Number.isFinite(d) && d > 20000 ? iso(Math.floor(d)) : String(R.get(r, 'date')).slice(0, 10); });
  // replies by contact kind (30 days) and old against new templates (Date Sent before / on or after templateDate)
  const kinds = outreachStats(outreach || [[]], today, [30])[30];
  const cut = dayOf(templateDate);
  const tpl = { old: Object.fromEntries(KINDS.map(k => [k, { sent: 0, replied: 0 }])), new: Object.fromEntries(KINDS.map(k => [k, { sent: 0, replied: 0 }])) };
  if (cut) for (const r of O.rows) {
    const d = dayOf(O.get(r, 'Date Sent')); if (!d || String(O.get(r, 'Type')).trim().toLowerCase() === 'follow-up') continue;
    const b = tpl[d < cut ? 'old' : 'new'][kindOf(O.get(r, 'Type'), O.get(r, 'Their Role'))]; b.sent++;
    if (String(O.get(r, 'Replied?')).trim().toLowerCase() === 'yes') b.replied++;
  }
  return { today, funnel, closed, perWeek, sources, runDates, kinds, tpl, templateDate: cut ? templateDate : '', rejections: rejectionData(P, O, ats || {}) };
};

// ---- the page ----
const W = 640;
const hbars = (items, label, value) => {   // one series, horizontal bars, value labels at the bar end
  const max = Math.max(1, ...items.map(value)), h = 26, lw = 150, cw = W - lw - 60;
  return `<svg viewBox="0 0 ${W} ${items.length * h + 8}" role="img" aria-label="bar chart">` + items.map((it, i) => {
    const v = value(it), w = Math.max(v ? 3 : 0, Math.round(v / max * cw)), y = 4 + i * h;
    return `<g><title>${esc(label(it))}: ${v}</title><rect x="0" y="${y}" width="${W}" height="${h}" fill="transparent"/>`
      + `<text x="${lw - 8}" y="${y + 17}" text-anchor="end" class="lab">${esc(label(it))}</text>`
      + `<rect x="${lw}" y="${y + 5}" width="${w}" height="${h - 10}" rx="4" class="s1"/>`
      + `<text x="${lw + w + 6}" y="${y + 17}" class="val">${v}</text></g>`; }).join('') + '</svg>';
};
const vbars = (items, label, value) => {   // one series, vertical bars on a zero baseline
  const max = Math.max(1, ...items.map(value)), H = 180, pad = 24, bw = (W - 40) / items.length;
  const ticks = [0, Math.ceil(max / 2), max];
  return `<svg viewBox="0 0 ${W} ${H + 40}" role="img" aria-label="column chart">`
    + ticks.map(t => { const y = pad + H - t / max * H; return `<line x1="30" x2="${W}" y1="${y}" y2="${y}" class="grid"/><text x="24" y="${y + 4}" text-anchor="end" class="tick">${t}</text>`; }).join('')
    + items.map((it, i) => { const v = value(it), h = Math.round(v / max * H), x = 34 + i * bw;
      return `<g><title>Week of ${esc(label(it))}: ${v} applications</title><rect x="${x}" y="${pad}" width="${bw - 2}" height="${H}" fill="transparent"/>`
        + (h ? `<path d="M${x + 2},${pad + H} v${-(h - 4)} q0,-4 4,-4 h${bw - 14} q4,0 4,4 v${h - 4} z" class="s1"/>` : '')
        + (i % 2 === items.length % 2 ? '' : `<text x="${x + bw / 2}" y="${pad + H + 16}" text-anchor="middle" class="tick">${esc(label(it).slice(5))}</text>`) + '</g>'; }).join('')
    + '</svg>';
};
const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '-';
export const dashboardHtml = d => {
  const css = `:root{--surface:#ffffff;--page:#f9f9f9;--ink:#191919;--ink2:#666666;--grid:#e6e6e6;--s1:#257de0}
@media (prefers-color-scheme:dark){:root{--surface:#191919;--page:#0b0b0b;--ink:#efefef;--ink2:#9c9c9c;--grid:#333333;--s1:#338ced}}
body{margin:0;background:var(--page);color:var(--ink);font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
main{max-width:720px;margin:0 auto;padding:24px 16px}h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:0 0 2px}
.sub{color:var(--ink2);margin:0 0 12px}section{background:var(--surface);border-radius:10px;padding:16px 16px 8px;margin:16px 0}
svg{width:100%;height:auto;display:block}.s1{fill:var(--s1)}.lab,.val,.tick{font-size:12px;fill:var(--ink2)}.val{fill:var(--ink)}.grid{stroke:var(--grid);stroke-width:1}
table{border-collapse:collapse;width:100%;margin:10px 0 8px;font-size:13px}th,td{text-align:right;padding:4px 6px;border-bottom:1px solid var(--grid)}th:first-child,td:first-child{text-align:left}th{color:var(--ink2);font-weight:600}
details summary{color:var(--ink2);cursor:pointer;font-size:13px}.few{color:var(--ink2);font-size:12px}`;
  const funnelT = `<table><tr><th>Stage</th><th>Rows that reached it</th></tr>${d.funnel.map(f => `<tr><td>${esc(f.stage)}</td><td>${f.rows}</td></tr>`).join('')}</table>`
    + `<table><tr><th>Closed</th><th>Rows</th></tr>${d.closed.map(c => `<tr><td>${esc(c.status)}</td><td>${c.rows}</td></tr>`).join('')}</table>`;
  const weekT = `<table><tr><th>Week of</th><th>Applications</th></tr>${d.perWeek.map(w => `<tr><td>${w.week}</td><td>${w.apps}</td></tr>`).join('')}</table>`;
  const srcT = d.sources.length ? `<table><tr><th>Source</th>${d.runDates.map(x => `<th>${esc(x.slice(5))}</th>`).join('')}<th>Median</th></tr>`
    + d.sources.map(s => { const m = [...s.runs].sort((a, b) => a - b), med = m.length ? (m.length % 2 ? m[(m.length - 1) / 2] : (m[m.length / 2 - 1] + m[m.length / 2]) / 2) : 0;
      return `<tr><td>${esc(s.label)}</td>${s.runs.map(v => `<td>${v}</td>`).join('')}<td>${med}</td></tr>`; }).join('') + '</table>' : '<p class="sub">No Runs rows with source counts.</p>';
  const kindT = `<table><tr><th>Kind</th><th>Sent</th><th>Accepted</th><th>Replied</th><th>Reply rate</th></tr>${KINDS.map(k => { const b = d.kinds[k]; return `<tr><td>${k}</td><td>${b.sent}</td><td>${b.accepted}</td><td>${b.replied}</td><td>${b.reply_rate == null ? '-' : b.reply_rate + '%'}</td></tr>`; }).join('')}</table>`;
  const tplT = d.templateDate ? `<table><tr><th>Kind</th><th>Before ${esc(d.templateDate)}: sent</th><th>replied</th><th>From ${esc(d.templateDate)}: sent</th><th>replied</th></tr>`
    + KINDS.map(k => { const o = d.tpl.old[k], n = d.tpl.new[k]; return `<tr><td>${k}</td><td>${o.sent}</td><td>${pct(o.replied, o.sent)}</td><td>${n.sent}</td><td>${pct(n.replied, n.sent)}</td></tr>`; }).join('') + '</table>'
    : '<p class="sub">No template date given.</p>';
  const replyItems = KINDS.map(k => ({ k, v: d.kinds[k].reply_rate || 0 }));
  const R = d.rejections || { dims: [], quick: [], applied: 0, rejected: 0, timed: 0 };
  const rejT = R.dims.map(x => `<table><tr><th>${esc(x.dim)}</th><th>Applied</th><th>Rejected</th><th>Rate</th></tr>${x.groups.map(g => `<tr><td>${esc(g.group)}${g.few ? ' <span class="few">(few rows)</span>' : ''}</td><td>${g.applied}</td><td>${g.rejected}</td><td>${pct(g.rejected, g.applied)}</td></tr>`).join('')}</table>`).join('');
  const quickT = R.quick.length ? `<table><tr><th>Rejected within 2 days</th><th>Pipeline ID</th><th>Days</th></tr>${R.quick.map(q => `<tr><td>${esc(q.company)} - ${esc(q.role)}</td><td>${esc(q.id)}</td><td>${q.days}</td></tr>`).join('')}</table>` : '<p class="sub">No rejection within 2 days of applying.</p>';
  const rejSec = `<section><h2>Rejections</h2><p class="sub">${R.rejected} rejections of ${R.applied} applications. Days from Applied Date to the rejection: ${R.timed ? `median ${R.median}, from ${R.timed} rejections with a date` : 'no rejection date recorded yet'}${R.no_date ? ` (${R.no_date} without a date)` : ''}. Groups under ${FEW} applications are marked: a rate there rests on very few rows.</p>${quickT}<details><summary>By market, track, CV type, ATS score, posting age and outreach</summary>${rejT}</details></section>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Job search dashboard ${esc(d.today)}</title><style>${css}</style></head><body><main>
<h1>Job search dashboard</h1><p class="sub">${esc(d.today)}. Read from the tracker; hover a bar for its value.</p>
<section><h2>Funnel</h2><p class="sub">Pipeline rows that reached each stage</p>${hbars(d.funnel, f => f.stage, f => f.rows)}<details><summary>Table</summary>${funnelT}</details></section>
<section><h2>Applications per week</h2><p class="sub">By Applied Date, weeks starting Monday</p>${vbars(d.perWeek, w => w.week, w => w.apps)}<details><summary>Table</summary>${weekT}</details></section>
<section><h2>Sources per run</h2><p class="sub">Roles each source found in the last ${d.runDates.length} full runs</p>${srcT}</section>
<section><h2>Replies by contact kind</h2><p class="sub">LinkedIn first messages sent in the last 30 days: reply rate</p>${hbars(replyItems, x => x.k, x => x.v).replace(/(<text x="\d+" y="\d+" class="val">)(\d+)</g, '$1$2%<')}${kindT}</section>
<section><h2>Old against new templates</h2><p class="sub">First messages sent before and from the template change, by kind</p>${tplT}</section>
${rejSec}
</main></body></html>
`;
};
