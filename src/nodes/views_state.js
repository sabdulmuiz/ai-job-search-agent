// WORKBOOK VIEWS, last step: saves which Outreach rows this run filled (views_state_live.json for your tracker,
// views_state_test.json for the test copy), so the next run clears only its own fills. No files_dir = nothing saved.
//@helpers
const dir = clean((CFG.sponsor_check || {}).files_dir).replace(/\/+$/, '');
const W = $('Workbook Views').first().json || {};
if (!dir || !W.state) return [];
const name = 'views_state_' + (CFG.dry_run ? 'test' : 'live') + '.json';
return [{ json: { path: dir + '/' + name, ...W.summary },
  binary: { data: { data: Buffer.from(JSON.stringify(W.state)).toString('base64'), mimeType: 'application/json', fileName: name } } }];
