# research-swarm

A multi-agent research protocol for ML, AI, math or any research project. It runs across **Claude Code, Codex and Antigravity CLI**, managed with [Herdr](https://herdr.dev).

## What it sets up

- **Roles:** a Project Head, an information collector, N scientist–verifier pairs (on different model families), and optional coding and testing factories.
- **Work management:** task files with time-limited claims, a partial-access wiki (`verified/`, `failures/`, `topics/`, `sources/`) and a shared `decisions.tsv` log.
- **Research loop:** an improved version of Karpathy's autoresearch. Hypotheses are pre-registered, screened on a local GPU, confirmed on an L4 with several seeds, ablated, doubt-checked, then attacked by the verifier on held-out data.
- **Literature collection:** arXiv, Semantic Scholar, OpenAlex, Crossref, IEEE Xplore and OpenReview APIs. Google Scholar is left to the human.
- **Human review:** an HTML dashboard, an Excalidraw claim map and a short summary, never raw logs.
- **Compute policy:** RTX 4060 for screening, Colab L4 by default, T4 as backup, never A100 or H100.

## Triggers

Setting up, starting or resuming a multi-agent research project, or acting as its Project Head.

## What it ships

- `SKILL.md`: how to start a new project or resume one.
- `assets/RESEARCH_SWARM.md`: the full protocol, copied into each project.
- `assets/KICKOFF.md`: the prompt to paste into the Head agent.
- `scripts/setup_project.sh`: sets up a project. It installs only the 21 skills the protocol uses, pinned, from [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) (10) and [pstack](https://github.com/michael-denyer/pstack-claude) (11), into `.agents/skills/` with a `.claude/skills` link. It also writes `AGENTS.md` and `CLAUDE.md`.

## Install

```bash
npx skills add https://github.com/alanfrancis442/agent-skills --skill research-swarm
```

## Use

In a new project folder:

```bash
git init
bash <research-swarm skill folder>/scripts/setup_project.sh .
```

Or ask the agent: "Use the research-swarm skill to set up this project". Then start the Head in Herdr with `assets/KICKOFF.md`.

To check the setup, `ls .agents/skills` should list 21 folders, `/skills` shows them in Codex, and `agy inspect` shows them in Antigravity.

## License

MIT. The third-party skills that `setup_project.sh` installs keep their own MIT license files.
