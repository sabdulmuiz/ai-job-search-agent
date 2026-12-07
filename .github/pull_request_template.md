## What this changes

## Checklist

- [ ] Sources edited in `src/nodes/`; workflow rebuilt with `node src/build.mjs` (no hand edits to `workflow/*.json`)
- [ ] A check in `test/` covers the change
- [ ] `bash test/run_e2e.sh live`, `dry` and `empty` pass
- [ ] `node tools/lint_skills.mjs`, `node test/check_readme_assets.mjs` and `node tools/scan_personal.mjs` pass
- [ ] No personal data: made-up names only in fixtures and docs
- [ ] `CLAUDE.md` and `docs/RULES.md` updated if the agent decides differently
