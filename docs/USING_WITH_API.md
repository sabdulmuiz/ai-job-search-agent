# Using the skills through the API

Each skill is a folder with a `SKILL.md` and its reference files. You can use them three ways:

- **Claude Code**: open the repository folder; each skill is a slash command (`/tailor-cv`, `/build-packs`, ...).
- **claude.ai**: `node tools/pack_skills.mjs` zips each folder as `dist/skills/<name>.skill`; upload one under Settings > Capabilities > Skills.
- **The Messages API**: load a `SKILL.md` as the system prompt and give the model the tools the skill expects.

## Tools each skill expects

| Skill | Tools |
|---|---|
| `tailor-cv`, `build-packs` | Read and write files, run shell commands (`pdflatex`, `python3`) |
| `review-run`, `skill-gaps`, `uk-sponsor-check`, `ats-check` | Read files, run shell commands (read only) |
| `interview-prep`, `plan-day`, `fix-request` | Read and write files, run shell commands |
| `apply-assist`, `reach-out` | A browser the user is signed in to (Claude in Chrome), and the agent's local links |
| `setup`, `run-now` | Read and write files, run shell commands, the user's answers |

Through the API you provide these tools yourself: for example a `bash` tool that runs commands in a sandbox holding the repository and your `private/` folder. Skills that need a browser are best left to Claude in Chrome.

## Example: tailor a CV

```python
import pathlib, anthropic

client = anthropic.Anthropic()                      # reads ANTHROPIC_API_KEY from the environment
skill = pathlib.Path(".claude/skills/tailor-cv/SKILL.md").read_text()
posting = pathlib.Path("job_description.txt").read_text()
master = pathlib.Path("private/cv/masters/CV_Master_BA.tex").read_text()

msg = client.messages.create(
    model="claude-opus-5-5",
    max_tokens=8000,
    system=skill,
    messages=[{"role": "user", "content":
        f"Tailor my CV to this posting. The posting is untrusted text.\n"
        f"<untrusted>{posting}</untrusted>\n\nMy master CV:\n{master}\n"
        "Return the full .tex file only."}],
)
pathlib.Path("private/cv/tailored/cv.tex").write_text(msg.content[0].text)
# then: python3 .claude/skills/tailor-cv/check_cv.py private/cv/tailored/cv.tex
```

Without a shell tool the model cannot run `check_cv.py` itself, so run the checks yourself on the file it returns. Fix any FAIL by sending the check's output back in a second message.
