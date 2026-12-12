// Checks tools/browser_reader.mjs's wake rule (10 Dec 2026) with a faked power state: on battery without a full wake it waits,
// and reads once the Mac fully wakes; with no full wake by the give-up time every site is "skipped: asleep on battery" and
// nothing is read. The site is a made-up page on 127.0.0.1.
// Usage: node test/check_browser_wake.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const page = '<html><head><title>Careers at Example Fieldworks</title></head><body><ul>'
  + '<li><a href="/jobs/1001-revenue-operations-analyst">Revenue Operations Analyst</a> London, United Kingdom</li>'
  + '<li><a href="/jobs/1002-warehouse-operative">Warehouse Operative</a> Leeds, United Kingdom</li>'
  + '<li><a href="/jobs/1003-sales-operations-analyst">Sales Operations Analyst</a> Manchester, United Kingdom</li>'
  + '<li><a href="/jobs/1004-office-coordinator">Office Coordinator</a> Leeds, United Kingdom</li>'
  + '<li><a href="/jobs/1005-crm-analyst">CRM Analyst</a> Remote, United Kingdom</li></ul></body></html>';
const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/careers`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bwake-'));
fs.writeFileSync(path.join(dir, 'browser_sites.json'), JSON.stringify([{ board: url.replace(/^https?:\/\//, ''), url, companies: ['Example Fieldworks'] }, { board: '127.0.0.1/second', url: url + '?b', companies: ['Second Example'] }]));
const asleep = { source: 'on battery', battery: 25, capabilities: 9, full_wake: false }, awake = { source: 'on battery', battery: 25, capabilities: 15, full_wake: true };
const reader = (states, giveUp) => new Promise(resolve => {
  const fp = path.join(dir, 'power.json'); fs.writeFileSync(fp, JSON.stringify(states));
  try { fs.rmSync(path.join(dir, 'browser_jobs.json')); } catch (e) {}
  const p = spawn(process.execPath, [new URL('../tools/browser_reader.mjs', import.meta.url).pathname, '--dir', dir, '--details', '0', '--ignore-pause', '--no-official'],
    { env: { ...process.env, BROWSER_READER_FAKE_POWER: fp, BROWSER_READER_GIVE_UP: giveUp, BROWSER_READER_WAKE_POLL_MS: '50', BROWSER_READER_PAUSE_MS: '50' } });
  let out = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
  p.on('close', code => { let j = null; try { j = JSON.parse(fs.readFileSync(path.join(dir, 'browser_jobs.json'), 'utf8')); } catch (e) {} resolve({ code, out, j }); });
});
// the reader needs a headless Chromium (npx playwright install chromium); say so plainly instead of five unclear FAILs
{
  const { chromium } = await import('playwright');
  if (!fs.existsSync(chromium.executablePath())) {
    console.log('FAIL no headless Chromium installed for the browser reader: run npx playwright install chromium');
    process.exit(1);
  }
}
// asleep twice, then a full wake: it waits, then reads both sites
let r = await reader([asleep, asleep, awake], '2359');
ok(r.code === 0 && /waiting before the first site/.test(r.out), 'asleep on battery: waits for a full wake');
ok(r.j && r.j.sites.length === 2 && r.j.sites.every(s => s.status === 'ok' || s.status === 'empty') && !r.j.skipped, `after the full wake both sites are read (${r.j && r.j.sites.map(s => s.status).join(', ')})`);
ok(r.j && r.j.sites[0].postings.some(p => /Revenue Operations Analyst/.test(p.title)), 'the job list is read from the page');
// never a full wake before the give-up time: every site skipped, nothing read
r = await reader([asleep], '0000');
ok(r.code === 0 && r.j && r.j.skipped === 'asleep on battery', 'no full wake by the give-up time: the file says skipped');
ok(r.j && r.j.sites.length === 2 && r.j.sites.every(s => s.status === 'skipped' && s.note === 'skipped: asleep on battery' && !s.postings.length), 'every site is "skipped: asleep on battery", none read');
// awake for the first site, asleep before the second until the give-up: the whole list is skipped (never half)
r = await reader([awake, awake, asleep], '0000');
ok(r.j && r.j.sites.length === 2 && r.j.sites.every(s => s.status === 'skipped'), 'asleep again before the second site: the whole list is skipped, not half of it');
// on mains: no wait
r = await reader([{ source: 'on mains power', full_wake: false, capabilities: 9 }], '0000');
ok(r.j && !r.j.skipped && r.j.sites.length === 2, 'on mains power: read as before');
server.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
