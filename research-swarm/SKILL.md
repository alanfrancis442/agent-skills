---
name: research-swarm
description: >
  Use when the user wants to set up, start, resume or run a multi-agent research project
  (ML, AI, math or any research) with a Project Head, scientist/verifier pairs, an
  information collector, coding and testing factories, a partial-access LLM wiki, and
  Herdr-managed agents across Claude Code, Codex and Antigravity CLI. Trigger on:
  "research swarm", "RESEARCH_SWARM.md", "start a research project with agents",
  "set up scientists and verifiers", "multi-agent research", "autoresearch-style loop",
  "spin up the swarm", or a request to act as the Project Head.
---

# Research swarm

This skill ships a complete research protocol (`assets/RESEARCH_SWARM.md`) and a setup script (`scripts/setup_project.sh`). The protocol is the source of truth: this file only says how to start it.

## 1. New project

1. Confirm the project folder with the user. If it isn't a git repo, run `git init` there.
2. Run the setup script from the project root:
   ```bash
   bash <this skill's folder>/scripts/setup_project.sh .
   ```
   It copies `RESEARCH_SWARM.md` into the project and installs only the 21 skills the protocol uses (pinned) into `.agents/skills/`, linked into `.claude/skills/`. It also writes `AGENTS.md` and `CLAUDE.md` (`@AGENTS.md`). It never overwrites existing files. It needs network access to GitHub. If that fails, tell the user to run it on their own machine.
3. Read the project's `RESEARCH_SWARM.md` in full. From here on it governs everything.
4. Act as the Project Head:
   - Interview the user one question at a time until §0 is complete, especially a `finish_condition` a script can check.
   - Write §0 into the file and get the user's approval.
   - Propose the first 3–5 tasks and the compute split, and wait for the user's OK.
   - Start small: 1 collector, 1 scientist, 1 verifier.

## 2. Existing project

If `RESEARCH_SWARM.md` is already in the project, don't run setup again. Read it, then follow its §4.2 (session pickup) using `decisions.tsv`, `tasks/` and any `journals/*/RESUME.md`.

## 3. Updating the protocol

To change the protocol for all future projects, edit `assets/RESEARCH_SWARM.md` in this skill's repo. To change it for one project, edit that project's copy. Only the Head proposes edits, and the user approves them.

## Kickoff prompt the user can paste

See `assets/KICKOFF.md`.
