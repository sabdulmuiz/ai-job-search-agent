// WORKBOOK VIEWS, step 0 (6 Dec 2026, items 20 and 22): on when workbook_views.enabled and the run writes a workbook (live: your
// tracker, editor runs: the test copy). Off on the evening backlog run (research only). No item = nothing read or written.
//@helpers
const V = CFG.workbook_views || {};
return V.enabled && CFG.write_enabled && !backlogRun() ? [{ json: { go: true } }] : [];
