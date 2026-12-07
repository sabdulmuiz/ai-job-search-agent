# Contributing

Welcome:
- bug reports with the failing node and its error;
- new careers-site readers (with a saved page in `test/fixtures/careers/` and a check);
- adaptations for other countries ([docs/ADAPTING.md](docs/ADAPTING.md));
- clearer docs.

## Before you open a pull request

1. Edit the sources in `src/nodes/`, never the workflow JSON, and rebuild with `node src/build.mjs`.
2. Add or update a check in `test/` for the change.
3. Run the tests (Node.js 24 and n8n installed):

   ```bash
   node test/mock_server.mjs &
   N8N_BIN=$(dirname $(which n8n))/../lib/node_modules/n8n/bin/n8n bash test/run_e2e.sh live
   N8N_BIN=... bash test/run_e2e.sh dry
   N8N_BIN=... bash test/run_e2e.sh empty
   node tools/lint_skills.mjs
   node test/check_readme_assets.mjs
   node tools/scan_personal.mjs
   ```

4. Keep personal data out: no real names, contacts, companies you applied to, e-mail addresses or keys, in code, tests or docs. Use made-up names in fixtures.
5. If the change alters how the agent decides, update `CLAUDE.md` and `docs/RULES.md` in the same pull request.

Keep the style of the docs: plain words, short sentences, each rule stated once.
