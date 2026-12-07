// Checks tools/dashboard_lib.mjs (6 Dec 2026, item 19) on made-up tables: the numbers and a self-contained page.
import { dashboardData, dashboardHtml } from '../tools/dashboard_lib.mjs';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const XL = d => Math.round((Date.parse(d + 'T00:00:00Z') - Date.UTC(1899, 11, 30)) / 864e5);
const pipeline = [['ID', 'Company', 'Role', 'Status', 'Applied Date'],
  [1, 'Harbourline', 'Analyst', 'Shortlisted', ''],
  [2, 'Made Up Ltd', 'Analyst', 'Applied', XL('2026-12-01')],
  [3, 'Example Co', 'Analyst', 'Interview 1', XL('2026-11-24')],
  [4, 'Sample plc', 'Analyst', 'Rejected', XL('2026-11-25')],
  [5, 'Old Co', 'Analyst', 'Expired', '']];
const outreach = [['Name', 'Company', 'Their Role', 'Type', 'Market', 'Channel', 'Date Sent', 'Replied?', 'Reply Date', 'Linked Pipeline ID', 'Outcome', 'Notes'],
  ['A Person', 'Made Up Ltd', 'Head of Revenue Operations', 'Note', 'UK', 'LinkedIn', XL('2026-12-02'), 'Yes', XL('2026-12-03'), 2, '', ''],
  ['B Person', 'Example Co', 'Talent Partner', 'Note', 'UK', 'LinkedIn', XL('2026-11-30'), '', '', 3, '', ''],
  ['C Person', 'Example Co', 'Revenue Analyst', 'Note', 'UK', 'LinkedIn', XL('2026-12-05'), '', '', 3, '', '']];
const runs = [['run_id', 'date', 'mode', 'src_li_alert', 'src_jsearch'],
  ['r1', XL('2026-12-04') + 0.3, 'live', 10, 2], ['r2', XL('2026-12-05') + 0.3, 'live', 6, 0], ['r2-light', XL('2026-12-05') + 0.6, 'live', 1, 0], ['b1', XL('2026-12-05') + 0.8, 'backlog', 0, 0]];
const d = dashboardData({ pipeline, outreach, runs }, '2026-12-06', { templateDate: '2026-12-04' });
const f = Object.fromEntries(d.funnel.map(x => [x.stage, x.rows]));
ok(f.Shortlisted === 5 && f.Applied === 3 && f['Interview 1'] === 1 && f.Offer === 0, `funnel: a row counts at every stage it passed; every row was shortlisted once, closed ones included (${JSON.stringify(f)})`);
ok(d.closed.find(c => c.status === 'Rejected').rows === 1 && d.closed.find(c => c.status === 'Expired').rows === 1, 'closed rows are counted apart');
const wk = Object.fromEntries(d.perWeek.map(w => [w.week, w.apps]));
ok(wk['2026-11-30'] === 1 && wk['2026-11-23'] === 2 && d.perWeek.length === 12, `applications per Monday week, 12 weeks (${JSON.stringify(wk)})`);
ok(d.runDates.length === 2 && d.sources.find(s => s.key === 'src_li_alert').runs.join() === '10,6', 'sources per run: full live runs only (light and backlog left out)');
ok(d.tpl.old['Recruiter'].sent === 1 && d.tpl.old['Hiring team'].sent === 1 && d.tpl.old['Hiring team'].replied === 1 && d.tpl.new['Hiring team'].sent === 0 && d.tpl.new['Team member'].sent === 1, 'old against new templates split at the template date, by contact kind');
const html = dashboardHtml(d);
ok(html.startsWith('<!DOCTYPE html>') && /<svg/.test(html) && /<title>[^<]+: \d+<\/title>/.test(html), 'one HTML page with inline SVG charts and hover titles');
ok(!/<script|<link|src=|https?:\/\//i.test(html), 'self-contained: no scripts, links, outside images or URLs');
ok(/prefers-color-scheme:dark/.test(html) && (html.match(/<table>/g) || []).length >= 5, 'light and dark colours, and a table for every chart');
ok(!/A Person|B Person/.test(html), 'no contact names on the page');
// the Rejections block, read only
{
  const P2 = [['ID', 'Company', 'Role', 'Track', 'Market', 'Posted Date', 'CV Version', 'Applied Date', 'Status', 'Outreach Date', 'Next Action', 'Notes'],
    [11, 'Quickfold Ltd', 'Revenue Analyst', 'GTM', 'UK', XL('2026-11-20'), 'Tailored', XL('2026-11-21'), 'Rejected', '', 'Rejected 2026-11-22', 'Rejected 2026-11-22 (set by planner: email ab12)'],
    [12, 'Slowpine plc', 'Business Analyst', 'BA', 'UK', XL('2026-11-01'), 'Master', XL('2026-11-20'), 'Rejected', XL('2026-11-20'), '', 'Proposed Rejected 2026-12-01 (inbox, email cd34): waiting for the planner'],
    [13, 'Dunmere Co', 'Data Analyst', 'BA', 'UAE', '', 'Light tailored', XL('2026-11-25'), 'Applied', '', '', ''],
    [14, 'Nodate Ltd', 'Analyst', 'BA', 'UK', '', 'Tailored', XL('2026-11-26'), 'Rejected', '', '', ''],
    [15, 'Oldmail Ltd', 'Analyst', 'BA', 'UK', '', 'Tailored', XL('2026-11-10'), 'Rejected', '', 'Rejection email 2026-11-14', 'Rejected: email 2026-11-14 (inbox catch-up 2026-11-27, set by agent)']];
  const d2 = dashboardData({ pipeline: P2, outreach, runs, ats: { 11: 88, 12: 55 } }, '2026-12-06');
  const R = d2.rejections, dim = n => Object.fromEntries(R.dims.find(x => x.dim === n).groups.map(g => [g.group, g]));
  ok(R.applied === 5 && R.rejected === 4 && R.timed === 3 && R.no_date === 1 && R.median === 4, `rejections: counts, days from Applied Date to the rejection, median (${R.median})`);
  ok(R.quick.length === 1 && R.quick[0].id === '11' && R.quick[0].days === 1, 'rejected within 2 days: flagged and listed');
  ok(dim('Market').UK.applied === 4 && dim('Market').UK.rejected === 4 && dim('Market').UAE.few, 'split by market; a group under 5 applications is marked as few rows');
  ok(dim('ATS score')['85+'].rejected === 1 && dim('ATS score')['under 60'].rejected === 1 && dim('ATS score')['no ATS score'].applied === 3, 'split by ATS score band');
  ok(dim('Posting age when applied')['0-2 days'].applied === 1 && dim('Posting age when applied')['8+ days'].applied === 1 && dim('Posting age when applied')['posting date unknown'].applied === 3, 'split by posting age when applied');
  ok(dim('Outreach')['with outreach'].applied === 1 && dim('CV type')['Light tailored'].applied === 1 && dim('Track').GTM.rejected === 1, 'split by outreach, CV type and track');
  const h2 = dashboardHtml(d2);
  ok(/<h2>Rejections<\/h2>/.test(h2) && /Quickfold Ltd - Revenue Analyst/.test(h2) && /\(few rows\)/.test(h2) && /rests on very few rows/.test(h2), 'the page shows the block, the quick rejections and how few rows each figure rests on');
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
