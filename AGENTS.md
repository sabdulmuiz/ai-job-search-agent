# Agents

The skills in `.claude/skills/` are the source of truth for every task in this repository: one folder per skill, with `SKILL.md` and its reference files. Use them from any agent tool that can read files and run commands.

- Coding rules for this repository: `CLAUDE.md`.
- How the agent decides: `docs/RULES.md`. Every setting: `docs/CONFIG.md`.
- Before a change is done, the three end-to-end modes pass: `bash test/run_e2e.sh live`, `dry` and `empty` (see `CLAUDE.md`, Tests).
