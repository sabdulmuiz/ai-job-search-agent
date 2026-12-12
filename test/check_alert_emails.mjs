// every job card of every alert email becomes its own candidate, with its own link, and only the card's
// own text is kept (never the email's footer). Each fixture in test/fixtures/alerts/ is a real alert email made anonymous by
// private/alert_fixture.mjs (companies, IDs, links and the account holder replaced); the card counts are the originals'.
// Usage: node test/check_alert_emails.mjs
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../src/nodes/' + f, import.meta.url), 'utf8');
const fx = f => fs.readFileSync(new URL('./fixtures/alerts/' + f, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-12T07:45:00Z');
const one = j => ({ first: () => ({ json: j }), all: () => [{ json: j }] });
const $now = { toFormat: () => '2026-12-12', toMillis: () => NOW, toISO: () => new Date(NOW).toISOString() };
const C = new Function('$input', '$execution', '$now', '$', 'Date', read('config.js'))(one({ mode: 'live' }), { mode: 'production' }, $now, () => one({}), Date)[0].json;
C.started_ms = NOW; C.today = '2026-12-12';
const H = new Function('$', read('_helpers.js') + '\n' + read('_careers.js') + '\n' + read('_sources.js') +
  '\nreturn { alertCards, srcCleanLink, srcJobKey, srcConfirmation, srcQueueKey };')(n => one(n === 'Config' ? C : {}));
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const sender = n => C.sources.alerts.senders.find(s => s.name === n);
const FOOTER_WORDS = /unsubscribe|manage (?:this |your )?(?:job )?alert|intended for|privacy policy|©|receiving|do not share this email|salaries estimated/i;

// source, fixture, cards in the original email, what a sponsored or special card looks like
const CASES = [
  ['LinkedIn', 'linkedin.html', 7],
  ['Indeed', 'indeed.html', 19],
  ['Naukrigulf', 'naukrigulf.html', 5],
  ['Bayt', 'bayt.html', 6],
  ['GulfTalent', 'gulftalent.html', 8],
  ['Glassdoor', 'glassdoor_setup.html', 5],
];
for (const [name, file, n] of CASES) {
  const s = sender(name), html = fx(file);
  const cards = H.alertCards(html, new RegExp(s.link, 'i'), { company_first: !!s.company_first });
  const links = cards.map(c => H.srcCleanLink(c.link)), keys = new Set(cards.map(c => H.srcJobKey(c.link)));
  ok(cards.length === n, `${name}: every job card in the email is a candidate (${cards.length} of ${n})`);
  ok(keys.size === cards.length && links.every(l => /^https:\/\//.test(l)), `${name}: each card keeps its own job link (${keys.size} distinct)`);
  ok(cards.every(c => c.title && c.company), `${name}: each card has a title and a company`);
  ok(cards.every(c => !FOOTER_WORDS.test(c.alert_text || '') && (c.alert_text || '').length < Number(C.sources.alert_full_chars || 600)),
    `${name}: no card takes the email's footer or another job as its text (longest ${Math.max(0, ...cards.map(c => (c.alert_text || '').length))} characters)`);
  ok(cards.every(c => H.srcQueueKey(H.srcCleanLink(c.link))), `${name}: every card too short to judge can join the posting-text queue (a queue key for each link)`);
}
// Indeed's sponsored jobs (pagead/clk with an ad ID and no job ID) were lost before 12 Dec
{
  const s = sender('Indeed'), cards = H.alertCards(fx('indeed.html'), new RegExp(s.link, 'i'));
  const ads = cards.filter(c => /\/pagead\/clk/.test(c.link) && !/[?&]jk=/.test(c.link));
  const clean = H.srcCleanLink(ads[0].link);
  ok(ads.length >= 15 && cards.length - ads.length >= 1, `Indeed: sponsored jobs (${ads.length}) and job-ID cards (${cards.length - ads.length}) both read`);
  ok(/^https:\/\/uk\.indeed\.com\/pagead\/clk\?mo=r&ad=-?[A-Za-z0-9_-]+&xkcb=x&jsa=1$/.test(clean) && !/alid|tmtk/.test(clean) && /^indeed:ad:/.test(H.srcJobKey(ads[0].link)),
    'Indeed: a sponsored job keeps its ad ID and click check, without the alert ID or tracking token');
}
// Glassdoor: the set-up email ("Your new <X> job alert is ready") is not an alert email, but its jobs are read
ok(H.srcConfirmation('Your new Gtm Engineer job alert is ready') && H.srcConfirmation('Your job alert for "GTM Engineer" is now active') && H.srcConfirmation('Welcome to GulfTalent')
  && !H.srcConfirmation('GTM Engineer: 5 new jobs') && !H.srcConfirmation('"Business Analyst": Systems Arabia - SEO Consultant and more') && !H.srcConfirmation('NADIA Global needs a Sales Manager'),
  'set-up emails are told apart from alerts by their subject');
const SP = read('sources_postings.js'), SD = read('sources_done.js');
ok(/const setup = !!srcConfirmation\(e\.subject\)/.test(SP) && /else \{ stats\.emails\+\+; emailCount\[s\.name\]\+\+; \}/.test(SP) && /alert_setup_roles/.test(SP) && /set-up emails .*not counted as alerts/.test(SD),
  'a set-up email is left out of the per-sender count, and its jobs are read and counted apart');
// the footer cut is the card parser's own (a made-up email: two cards, then a footer with a long legal text)
{
  const s = sender('Indeed');
  const mail = `<table>${['aaaa1111bbbb2222', 'cccc3333dddd4444'].map((jk, i) => `<tr><td><a href="https://uk.indeed.com/rc/clk?jk=${jk}">Revenue Analyst ${i}</a></td></tr><tr><td>Example Co ${i}</td></tr><tr><td>London</td></tr><tr><td>Short snippet of the role.</td></tr>`).join('')}
    <tr><td>Manage this job alert</td></tr><tr><td>${'Legal text about the alert and the company address. '.repeat(30)}</td></tr><tr><td><a href="https://example.test/u">Unsubscribe</a></td></tr></table>`;
  const cards = H.alertCards(mail, new RegExp(s.link, 'i'));
  ok(cards.length === 2 && cards[1].alert_text === 'Short snippet of the role.', 'the email\'s footer ends the last card (its legal text is never a description)');
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
