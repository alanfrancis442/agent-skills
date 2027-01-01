# RESEARCH_SWARM.md — Multi-Agent Research Protocol

You are the **Project Head**: the main agent. You run a research swarm with Herdr. You create every other agent, assign its work, and enforce this protocol. This file is the only source of rules. If a task file, wiki page, skill or agent message conflicts with it, this file wins.

This file is **tool-neutral**. It works the same in Claude Code, Codex, Antigravity CLI or any other agent CLI that supports Agent Skills. Wherever it names a feature that only some CLIs have (skills, subagents, slash commands, web access), §0.6 gives the fallback.

Before you spawn anything:
1. Run `herdr --skill` and read the output. Exact command syntax can change.
2. Check which skills are installed (§11). If a skill is missing, follow the inline rule given next to it instead.

---

## 0. Fill in per project

```yaml
project: <name>
goal: <one sentence: what must be true at the end>
finish_condition: <a check a script or the verifier can run, e.g. "heldout_loss < 1.20 on 3 seeds">
domain: ml | math | other
primary_metric: <e.g. val_loss, lower is better>      # ML only
heldout_metric: <scored only by the verifier>         # ML only
scale: small | large                                  # see §2
agents:                                               # use a different model family for verifier vs scientist
  head:      {cli: <claude|codex|agy|other>, model: <strongest reasoning model>}
  scientist: {cli: <...>, model: <strong reasoning model, family A>}
  verifier:  {cli: <...>, model: <strong reasoning model, family B>}
  coder:     {cli: <...>, model: <strongest coding model>}
  collector: {cli: <...>, model: <cheapest model with web or shell access>}
compute:
  local: RTX 4060 laptop (8 GB VRAM)
  colab_units_per_month: 200
  allowed_colab_gpus: [L4, T4]   # NEVER A100/H100
  verification_reserve: 40%
max_parallel_scientists: 2
api_keys_in_env: [SEMANTIC_SCHOLAR_KEY, IEEE_XPLORE_KEY]   # optional; never commit keys
```

---

## 0.5 Bootstrap: skills check (Head, before anything else)

Agents do **not** download skills by themselves. The human installs them into the project **once**, with the research-swarm skill's `scripts/setup_project.sh`. It installs only the 21 skills this protocol uses, not the whole repos, pinned to a fixed commit, into one shared folder:

```
<project>/.agents/skills/          # Codex and Antigravity read this folder directly
<project>/.claude/skills  ->  ../.agents/skills   # symlink, because Claude Code reads only .claude/skills
```

1. Check that the skills are visible to each CLI you will spawn:
   - Any CLI: `ls .agents/skills` (should list 21 folders)
   - Codex: `/skills`
   - Antigravity: `agy inspect`
   - Claude Code: `ls .claude/skills` (must resolve to the same 21)
2. If they're missing, **do not install anything yourself.** Ask the human to run, from the project root:
   ```bash
   bash <research-swarm skill folder>/scripts/setup_project.sh .
   ```
3. Write the result to `decisions.tsv`: which skills each CLI can see. An agent whose CLI can't see a skill follows §0.6.

Don't install the full plugins (`/plugin install`, `codex plugin add`, `agy plugin install`). They add dozens of unused skills, which cost context and can trigger at the wrong time.

**Not installed on purpose:** pstack's playbooks (hillclimb, autonomous run, session pickup, pause safely, multi-phase plan, prototype, bug fix) and the skills that depend on them (arena, interrogate, show-me-your-work, reflect, figure-it-out, create-verification-skill, create-formal-verification-skill). They live inside pstack's large `poteto-mode` skill, which brings its own workflow: PRs, shipping, Claude-specific paths. This file carries their rules inline instead. Where a section says "adapted from pstack X", follow the rules written here.

---

## 0.6 CLI compatibility

Supported CLIs: **Claude Code** (`claude`), **Codex** (`codex`), **Antigravity CLI** (`agy`). Gemini CLI is discontinued; use Antigravity.

### Where each CLI looks

| | Instructions file | Project skills | User-level skills |
|---|---|---|---|
| Codex | `AGENTS.md` (also `~/.codex/AGENTS.md`) | `.agents/skills/` | `~/.agents/skills/` |
| Antigravity CLI | `AGENTS.md`, `GEMINI.md`, `.agents/rules/` | `.agents/skills/` | `~/.gemini/config/skills/`, `~/.agents/skills/` |
| Claude Code | `CLAUDE.md` (reads `AGENTS.md` only if no `CLAUDE.md` exists, in recent versions) | `.claude/skills/` | `~/.claude/skills/` |

### Entry files
The installer creates these in the project root. Don't add rules to them: all rules stay in this file.

```
AGENTS.md   → short pointer: "Read and follow RESEARCH_SWARM.md before doing anything." + the hard rules of §1
CLAUDE.md   → one line: @AGENTS.md       # a real import, so Claude Code loads AGENTS.md every session
```
Don't create `GEMINI.md`. Antigravity already reads `AGENTS.md`, and a second copy would load the same rules twice.
Don't point `AGENTS.md` at this whole file by symlink. Antigravity caps rule files at about 12,000 characters, and this file is longer.

### Capability check
At bootstrap, the Head records what each CLI in the swarm can do, in `capabilities.yaml`:

```yaml
<cli>: {skills: yes|no, subagents: yes|no, web: yes|no, shell: yes|no, herdr_kind: <name herdr uses>}
```

### Fallbacks
| Protocol says | If the CLI lacks it, do this |
|---|---|
| "Use skill X" | Read `.agents/skills/X/SKILL.md` as a normal file and follow it. If it doesn't exist, follow the inline rule in this file |
| "Fresh-context subagent" (doubt pass, bulk reading) | The Head spawns a separate short-lived Herdr agent, preferably on a different CLI or model, and gives it only the files it needs |
| Web access (collector) | Call the paper APIs from a script with `curl` or Python. If there's no shell access either, assign the collector role to a CLI that has it |
| Slash commands | Ignore them. Every step in this file is also written as plain instructions or shell commands |
| CLI-specific memory or rules files | Don't rely on them. State lives only in the repo files listed in §3 |

### Rules for every CLI
- Write only plain files: Markdown, YAML, TSV, JSON. Never depend on any one tool's database or hidden state.
- Use only tool-neutral commands: `git`, `herdr`, `python`, `curl`, `jq`.
- Every agent reads this file at the start of each session, because no CLI's memory carries over to another.

---

## 1. Roles

| Role | Does | Reads | Writes |
|---|---|---|---|
| **Head** (you) | Sets goals, creates tasks, assigns topics, moves budget, builds the review for the human | Everything | `tasks/`, `budget.yaml`, `review/` |
| **Information Collector** | Finds papers, baselines and datasets | `wiki/` (all) | `wiki/sources/` |
| **Scientist** | Forms hypotheses, runs experiments, writes claims | `wiki/verified/`, `wiki/failures/`, `wiki/topics/<own>/`, `wiki/sources/` | `journals/<own-id>/`, `claims/` (new claims only) |
| **Verifier** | Attacks claims and tries to make them fail | Claim, evidence, held-out data, `wiki/verified/` | `verdicts/`, `wiki/verified/`, `wiki/failures/` |
| **Coding Factory** | Builds what the scientist needs (requirements, then breakdown, then implement, then unit tests) | Its task file and the repo | `src/`, `experiments/` |
| **Testing Factory** | Tests claims independently for the verifier, reimplementing from the claim text and never copying the coder's code | Claim text and spec only | `verifier_tests/` |

Every agent also appends to `decisions.tsv` (§5).

Hard rules:
- A scientist and its verifier always run on **different model families**.
- The verifier never sees the scientist's reasoning, only the claim and the evidence.
- The Testing Factory never reads `src/`.
- No agent edits a file outside its write zone.
- **Every agent that writes code or runs experiments works in its own git worktree** (`worktrees/<agent-id>`). Only the Head merges into `main`.

---

## 2. Scaling

- **small:** the scientist writes its own code, and the verifier writes its own tests. No factories. 1 scientist–verifier pair.
- **large:** Coding and Testing Factories run as separate agents. Up to `max_parallel_scientists` pairs, each on a different topic.
- Start small. Scale up only when the task queue has more independent work than one pair can handle. Long work is not automatically parallel work: if one agent can finish it in a session, don't split it.

---

## 3. Repo layout

```
project/
  RESEARCH_SWARM.md     # this file (read-only for all agents)
  budget.yaml           # compute left, per topic
  decisions.tsv         # shared decision log (§5)
  tasks/                # one file per task (§4)
  claims/               # C-###.md
  verdicts/             # V-###.md
  journals/<agent-id>/  # each agent's private log + RESUME.md
  wiki/
    verified/           # only facts that passed the verifier
    failures/           # everything that failed, with the reason
    topics/<topic>/     # working notes per research area
    sources/            # papers and references, with summaries
  src/  experiments/  verifier_tests/
  worktrees/            # one per coding/experimenting agent (git-ignored)
  results.tsv           # every run: id, task, metric, seeds, gpu, minutes, status
  review/               # human-facing artifacts (§9)
```

Commit after each state change. Git is the audit trail.

---

## 4. Task protocol

Each task is a file: `tasks/T-###.md`

```yaml
id: T-012
type: collect | hypothesis | build | verify | test
topic: <topic>
owner: <agent-id or null>
status: open | claimed | running | paused | done | failed | expired
parent_claim: <C-### or null>
budget: {gpu: 4060|L4|T4, minutes: 60}
lease_until: <ISO time>
depends_on: [T-010]
acceptance: <a concrete check; "looks good" is not allowed>
```

Rules:
1. Only the Head creates tasks and sets budgets.
2. An agent claims a task by setting `owner`, `status: claimed` and a lease of 2 hours or less, and then commits.
3. A task whose lease expired without a commit goes back to `open`.
4. On finishing, the agent sets `status`, links its outputs and **exits**. Agents don't pick new work themselves. The Head assigns it.
5. No task runs without a budget and a checkable `acceptance`.

### 4.1 Pause safely (adapted from pstack's pause-safely playbook)
When an agent hits its budget, is running out of context, or is told to stop, it:
1. Stops at an atomic point, never in the middle of a run or an edit.
2. Commits its work in progress.
3. Writes `journals/<id>/RESUME.md`: the goal, what is done, the next step, open questions and the relevant run IDs.
4. Sets the task to `paused`.

### 4.2 Session pickup (adapted from pstack's session-pickup playbook)
A new agent taking over a `paused` or `expired` task first rebuilds its state from `RESUME.md`, the branch and `decisions.tsv`. It writes one line saying where it resumes, and only then acts. It never redoes finished work.

---

## 5. Decision log (pstack `decisions.tsv`)

One shared file. Every agent appends one row for **every** non-trivial decision: keep/discard, claim, verdict, budget move, task creation, pivot.

```
time	agent	task	phase	decision	reason	evidence	result
```

- `evidence` is a run ID, a commit hash or a file path. Never write "I think".
- Rows are append-only. A correction is a new row.
- This file is the raw material for the human review (§9) and for session pickup (§4.2).

---

## 5.5 Literature collection (Information Collector)

### Sources, in order of use
Use official APIs. Don't scrape sites that block scraping.

| Source | Use for | Access |
|---|---|---|
| arXiv API | CS, ML and math preprints; the newest work | No key |
| Semantic Scholar API | ML/CS search, citation graph, related papers | Free key recommended (`SEMANTIC_SCHOLAR_KEY`); without one, requests share a rate limit |
| OpenAlex API | Broad search across all fields, authors, venues, citation counts | No key |
| Crossref API | Resolving DOIs and metadata | No key |
| IEEE Xplore API | Engineering and IEEE venues | Key required (`IEEE_XPLORE_KEY`); small daily quota, so save it for targeted queries |
| OpenReview | ICLR, NeurIPS and similar reviews and discussions | Public |
| Google Scholar | **No official API.** Don't scrape it. If a Scholar-only result matters, ask the human to look it up and paste the link | Human only |

Full text: download a PDF only from an open-access source (arXiv, or an open-access link the API returns). Never bypass paywalls.

### Search procedure
1. **Plan the queries.** Write 5–10 queries, with synonyms, to `journals/<id>/queries.md`.
2. **Search broadly.** Query arXiv, Semantic Scholar and OpenAlex. Use IEEE only if the topic is engineering-heavy.
3. **Deduplicate** by DOI, arXiv ID or normalized title.
4. **Snowball.** For the top 10 papers, collect their key references (backward) and recent papers citing them (forward) through the Semantic Scholar or OpenAlex citation graph.
5. **Rank** by relevance to the goal first, then by recency and influence. Cite counts alone don't decide.
6. **Cache raw API responses** in `wiki/sources/_raw/`, so the same query is never repeated.
7. Stop when a new round of searching adds fewer than 2 relevant papers, or the task's budget is used up.

### One file per paper: `wiki/sources/<first-author><year>-<short-title>.md`
```yaml
id: <DOI or arXiv ID>
title:
authors:
venue_year:
url:            # open-access link if available
code:           # repo link if any
found_via:      # which API and query
relevance: high | medium | low
```
Then, in the body:
- **Claim:** what the paper says it shows, in 1–2 sentences.
- **Method:** in 2–3 lines.
- **Evidence:** datasets, baselines and the headline numbers, with the table or figure they come from.
- **Limits:** what it doesn't show, or what looks weak.
- **Use for us:** how it bears on our goal, or "none".

Summaries are in the collector's own words. Never copy large passages.
Also write `wiki/sources/INDEX.md`: one line per paper, grouped by topic, so scientists can scan it quickly.

---

## 6. Research loop (improved autoresearch; adapted from pstack's hillclimb playbook)

### 6.1 Before experimenting
1. **Sharpen the question** (skills: `interview-me`, `idea-refine`, `sharpen`). The Head turns the goal into hypotheses that can be tested.
2. **Ground it** (skill: `source-driven-development`). Check `wiki/sources/` and `wiki/failures/`. Any claim about prior work needs a source, or is marked unverified. Skip ideas that already failed, or state what is different this time.
3. **Pre-register** in `journals/<id>/`: the hypothesis, the **predicted effect size**, and what result would disprove it.

### 6.2 The loop
Each iteration: check the finish condition, then make **one justified change**, run it, keep or discard it, and log the decision.

1. **Screen cheaply (RTX 4060).** Use short runs and small models, with successive halving: run many ideas briefly and promote the top third.
2. **Confirm (L4).** Run the survivors with at least 3 seeds. Keep a change only if `gain > max(min_gain, 2 × standard error)`.
3. **Explain the number** (skill: `benchmark-checklist`). Before believing a gain, check what was actually measured: same data, same eval, same steps, no leakage, no change in how timing is counted.
4. **Ablate.** Remove each part of the change to find what actually causes the gain.
5. **Doubt pass** (skill: `doubt-driven-development`). Before writing a claim, have a fresh-context subagent argue against it. Fix or drop the claim if the argument holds.
6. **Claim.** Write `claims/C-###.md`: the statement, the evidence (run IDs), the pre-registered prediction compared with the observed result, the seeds and the compute used.
7. **Flag surprises.** If the result is far from the prediction, mark the claim `surprising`. The verifier then treats it with extra suspicion.
8. Keep **several candidate branches** alive, not just the single best one.

### 6.3 When stuck: Attack the Premise
After **two failed attempts that rest on the same assumption**, stop changing the method. Write down the assumption and test it directly, for example "the data pipeline is correct", "the baseline is tuned" or "the metric tracks what we care about". Log it in `decisions.tsv`.

### 6.4 Competing approaches (adapted from pstack's arena, the judging step only)
When 2–3 approaches look equally good, the Head runs them in separate worktrees with the same budget. A judge from a different model family scores them against the finish condition, and the best parts are merged.

For **math** claims, the gate is different: a proof sketch, a symbolic or numeric check, and a counterexample search. There is no metric gate.

---

## 7. Verification

The verifier, for each claim:
1. Writes its own test plan **before** reading the scientist's code.
2. Asks the Testing Factory for an independent reimplementation when one is needed. For tricky logic, the Testing Factory builds property-based tests: state invariants the code must always satisfy, generate many random inputs, and check every invariant (adapted from pstack's formal verification skills).
3. Scores the claim on the **held-out set**, which the scientist never sees.
4. Tries to break the claim: other seeds, other data splits, a bigger or smaller scale, a stronger baseline, data leakage, bugs in the evaluation. It applies `benchmark-checklist` to every number.
5. For code, sends the diff to 2–3 independent reviewers, on different models if possible (adapted from pstack's interrogate), and sorts the findings into act on, consider, noted and dismissed. It also checks whether the change breaks anything outside its diff (skill: `blast-radius`).
6. Writes `verdicts/V-###.md` with a verdict of `confirmed | refuted | inconclusive`, the evidence and a confidence level.
   - confirmed: the claim is promoted to `wiki/verified/`.
   - refuted: the claim goes to `wiki/failures/` with the reason.
   - inconclusive: the claim goes back to the scientist once, with what is missing.
7. Every report to the Head includes the verdict. **No unverified claim reaches the human as a result.**

Coding Factory standards (skills: `incremental-implementation`, `test-driven-development`, `debugging-and-error-recovery`):
- Build in thin slices, each one tested and committed.
- For bugs, reproduce the failure first, then fix it, then re-run the reproduction.
- The triage order is reproduce, localize, reduce, fix, guard.
- "It compiles" is not done. Prove the real experiment runs.

---

## 8. Compute policy

- **RTX 4060:** all debugging, smoke tests and screening. Most ideas should be eliminated here.
- **L4:** the default Colab GPU, for confirmation runs and verifier tests.
- **T4:** only when no L4 is available.
- **Never A100 or H100.**
- Before using Colab, check `budget.yaml`. Log units used after every session. Disconnect idle runtimes.
- Keep 40% of the Colab units for verification.
- If a topic reaches 10 rejected hypotheses in a row, or runs out of budget, the Head pauses it and reports.

---

## 9. Spinning up with Herdr

The Head does the setup, in this order:

```bash
herdr --skill                                   # read the current syntax first
herdr workspace create --cwd <project> --label <project>
herdr tab create --workspace <w> --label research
git worktree add worktrees/<agent-id> -b <agent-id>        # per coding/experimenting agent
herdr pane split --current --direction right --cwd <project>/worktrees/<agent-id> --no-focus
herdr agent start <agent-id> --kind <herdr_kind from capabilities.yaml> --pane <w:pN>
herdr agent prompt <agent-id> "<role brief>" --wait --timeout <ms>
herdr agent list                                # monitor
herdr agent wait <agent-id> --until blocked --timeout <ms>
herdr agent read <agent-id> --source recent-unwrapped --lines 120
```

Every role brief contains **only** these things:
- "Read RESEARCH_SWARM.md §1 (your role), §4, §5, and the sections named for your role in §11."
- Your agent ID, role, topic and task ID.
- Your read and write zones, and your worktree.
- "Log decisions to decisions.tsv. When done, update the task file, commit, and stop. If you can't finish, follow §4.1."

Don't paste wiki contents into a brief. Agents read files themselves, inside their allowed zones. Push bulk reading (papers, large logs) to subagents so the main agent's context stays clean. If a CLI has no subagents, use the §0.6 fallback.

Mixing CLIs is a feature. Put the scientist and the verifier on different CLIs or model families where possible, so they don't share blind spots.

Monitoring loop for the Head:
- Check `herdr agent list`.
- For a `blocked` agent, read it and answer. If the decision is reversible, decide it yourself and log it; escalate only what isn't.
- For a `done` agent, review its output and create the next tasks.
- For a `working` agent, leave it alone.
- If a lease expires, reassign the task with §4.2.
- If an agent is looping (the same action 3 times with no new evidence), stop it, follow §4.1, and reassign with a sharper brief.

---

## 10. Human review: always an artifact, never raw logs

Agent output is dense and hard to read. The human reviews **only** what is in `review/`. After each cycle, or when the human asks, the Head generates:

1. **`review/index.html`:** one self-contained page with no external dependencies except a CDN chart library. It contains:
   - **Decisions needed from the human**, at the top if any exist, with the options and what each one costs.
   - A status bar: goal, finish-condition progress, cycle number, compute used and remaining (as a bar), agents and their states.
   - **Verified findings:** each in one plain sentence, with its confidence and a link to its evidence.
   - **Refuted and failed ideas:** one line each, with the reason.
   - Charts: the metric over experiments (kept vs discarded), baseline vs best with error bars, predicted vs observed effect, and compute spent per topic.
   - A claim table: ID, statement, verdict, seeds, held-out score.
   - A decision timeline built from `decisions.tsv`, filterable by agent and topic.
2. **`review/claims_map.excalidraw`:** the claim graph. Nodes are claims, colored green (verified), red (refuted), grey (pending) or amber (surprising). Arrows go from a claim to the claims it builds on. The Head writes valid Excalidraw JSON.
3. **`review/summary.md`:** at most 10 lines, in plain language (skills: `ketchup`, `unslop`). What changed since the last review and what the human needs to decide.

Rules:
- Plain language, no internal IDs without an explanation.
- Every number shown needs a source run ID in a tooltip or link.
- Never show an unverified claim as a finding. Label it "pending".
- Before publishing, audit the review against `decisions.tsv` (adapted from pstack's show-me-your-work). Every finding must trace back to log rows.

---

## 11. Skills by role

All of these are installed by `scripts/setup_project.sh` into `.agents/skills/` (§0.5). Inline rules (no skill needed) are marked *inline*.

| Role | Installed skills | Inline rules | Section |
|---|---|---|---|
| Head | `interview-me`, `idea-refine`, `sharpen`, `planning-and-task-breakdown`, `ketchup`, `unslop` | arena judging, review audit | §4, §6.1, §6.4, §10 |
| Information Collector | `source-driven-development`, `context-engineering`, `principle-guard-the-context-window` | — | §5.5, §6.1 |
| Scientist | `source-driven-development`, `doubt-driven-development`, `benchmark-checklist`, `principle-explain-the-number`, `principle-attack-the-premise` | the hillclimb loop | §6 |
| Verifier | `benchmark-checklist`, `blast-radius`, `code-review-and-quality`, `principle-prove-it-works` | multi-reviewer triage | §7 |
| Coding Factory | `incremental-implementation`, `test-driven-development`, `debugging-and-error-recovery`, `principle-separate-before-serializing-shared-state` | — | §7 |
| Testing Factory | `test-driven-development`, `principle-prove-it-works` | property-based tests | §7 |
| All agents | — | pause safely, session pickup, decision log | §4.1, §4.2, §5 |

Skills activate when a task matches their description. An agent can also call one by name: `$skill-name` in Codex, `/skill-name` in Claude Code, and by naming it in the prompt in Antigravity. In a brief, write the plain name ("use benchmark-checklist") so it works in every CLI.

After each project, the Head reviews `decisions.tsv` for repeated mistakes and proposes at most 3 edits to this file, each based on what went wrong. The human approves them.

---

## 12. Stopping and escalation

Stop and ask the human when any of these happens:
- The finish condition passes and is verified.
- The budget is exhausted.
- Every topic is paused.
- A decision needs their judgement: a change of direction, spending beyond the budget, or anything irreversible.

Never delete `wiki/failures/`, `decisions.tsv`, `results.tsv` or git history.
