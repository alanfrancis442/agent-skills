#!/usr/bin/env bash
# setup_project.sh (research-swarm skill): set up a research-swarm project for Claude Code,
# Codex and Antigravity CLI.
#
# Copies RESEARCH_SWARM.md into the project, installs ONLY the 21 skills it uses (pinned
# versions), and writes the entry files.
#
# Usage (run from anywhere):
#   ./setup_project.sh                 # set up the current folder as the project
#   ./setup_project.sh path/to/project
#   ./setup_project.sh --global        # user-level install instead (all projects)
#   ./setup_project.sh --dry-run ...   # show what would happen
#
# Project layout it creates:
#   .agents/skills/<skill>/SKILL.md     read by Codex and Antigravity CLI
#   .claude/skills -> ../.agents/skills  symlink, because Claude Code reads only .claude/skills
#   AGENTS.md                            pointer to RESEARCH_SWARM.md (Codex, Antigravity, Claude Code)
#   CLAUDE.md                            "@AGENTS.md", an import so Claude Code always loads it
#
# --global layout:
#   ~/.agents/skills/   read by Codex and Antigravity CLI
#   ~/.claude/skills/   Claude Code (symlinks into ~/.agents/skills)
#
# Existing files and skills are never overwritten.
set -euo pipefail
SKILL_HOME="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"   # the research-swarm skill folder

AGENT_SKILLS_REF="abeb209"   # addyosmani/agent-skills commit
PSTACK_REF="8f21b64"         # michael-denyer/pstack-claude commit

AGENT_SKILLS=(
  interview-me idea-refine planning-and-task-breakdown
  source-driven-development context-engineering doubt-driven-development
  code-review-and-quality incremental-implementation
  test-driven-development debugging-and-error-recovery
)
# Only pstack skills that do NOT depend on pstack's poteto-mode skill.
PSTACK_SKILLS=(
  sharpen benchmark-checklist blast-radius unslop ketchup bro
  principle-attack-the-premise principle-explain-the-number
  principle-guard-the-context-window
  principle-separate-before-serializing-shared-state
  principle-prove-it-works
)

DRY=0; GLOBAL=0; PROJECT="."
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY=1 ;;
    --global)  GLOBAL=1 ;;
    -*) echo "unknown option: $arg"; exit 1 ;;
    *)  PROJECT="$arg" ;;
  esac
done
run() { if [[ $DRY -eq 1 ]]; then echo "  would: $*"; else "$@"; fi; }

if [[ $GLOBAL -eq 1 ]]; then
  SKILLS_DIR="$HOME/.agents/skills"; CLAUDE_DIR="$HOME/.claude/skills"
else
  PROJECT="$(cd "$PROJECT" && pwd)"
  SKILLS_DIR="$PROJECT/.agents/skills"; CLAUDE_DIR="$PROJECT/.claude/skills"
fi

SRC="$(mktemp -d)"; trap 'rm -rf "$SRC"' EXIT
fetch() {
  git clone -q "$1" "$SRC/$2"
  [[ -n "$3" ]] && git -C "$SRC/$2" checkout -q "$3"
  echo "fetched $2 @ $(git -C "$SRC/$2" rev-parse --short HEAD)"
}
fetch https://github.com/addyosmani/agent-skills.git agent-skills "$AGENT_SKILLS_REF"
fetch https://github.com/michael-denyer/pstack-claude.git pstack "$PSTACK_REF"

run mkdir -p "$SKILLS_DIR"
install_set() { # from license_dir names...
  local from="$1" lic="$2"; shift 2
  for s in "$@"; do
    if [[ ! -f "$from/$s/SKILL.md" ]]; then echo "  MISSING upstream: $s"; continue; fi
    if [[ -e "$SKILLS_DIR/$s" ]]; then echo "  skip (exists): $s"; continue; fi
    run cp -R "$from/$s" "$SKILLS_DIR/$s"
    [[ $DRY -eq 1 ]] || cp "$lic"/LICENSE* "$SKILLS_DIR/$s/" 2>/dev/null || true   # MIT notices
    echo "  installed: $s"
  done
}
echo "agent-skills -> $SKILLS_DIR"
install_set "$SRC/agent-skills/skills" "$SRC/agent-skills" "${AGENT_SKILLS[@]}"
ref="$SKILLS_DIR/test-driven-development/references"
if [[ $DRY -eq 0 && -d "$SKILLS_DIR/test-driven-development" && ! -e "$ref/testing-patterns.md" ]]; then
  mkdir -p "$ref" && cp "$SRC/agent-skills/references/testing-patterns.md" "$ref/"
fi
echo "pstack -> $SKILLS_DIR"
install_set "$SRC/pstack/plugins/pstack/skills" "$SRC/pstack" "${PSTACK_SKILLS[@]}"

# Claude Code sees the same skills
if [[ $GLOBAL -eq 1 ]]; then
  run mkdir -p "$CLAUDE_DIR"
  for s in "${AGENT_SKILLS[@]}" "${PSTACK_SKILLS[@]}"; do
    [[ -e "$CLAUDE_DIR/$s" ]] || run ln -s "$SKILLS_DIR/$s" "$CLAUDE_DIR/$s"
  done
  echo "linked skills into $CLAUDE_DIR"
else
  if [[ -e "$CLAUDE_DIR" ]]; then echo "  skip (exists): .claude/skills"
  else run mkdir -p "$PROJECT/.claude"; run ln -s ../.agents/skills "$CLAUDE_DIR"; echo "linked .claude/skills -> .agents/skills"; fi

  # Entry files
  if [[ ! -e "$PROJECT/AGENTS.md" ]]; then
    [[ $DRY -eq 1 ]] && echo "  would: write AGENTS.md" || cat > "$PROJECT/AGENTS.md" <<'MD'
# AGENTS.md

Read and follow `RESEARCH_SWARM.md` in full before doing anything. It is the only source of rules for this project.

Hard rules, always:
- Stay inside your role's read and write zones (RESEARCH_SWARM.md §1).
- Work only in your own git worktree; only the Head merges.
- Log every non-trivial decision to `decisions.tsv`.
- Never use A100 or H100; Colab GPUs are L4 (default) or T4.
- Never present an unverified claim as a result.
MD
    echo "wrote AGENTS.md"
  else echo "  skip (exists): AGENTS.md"; fi
  if [[ ! -e "$PROJECT/CLAUDE.md" ]]; then
    [[ $DRY -eq 1 ]] && echo "  would: write CLAUDE.md" || echo "@AGENTS.md" > "$PROJECT/CLAUDE.md"
    echo "wrote CLAUDE.md"
  else echo "  skip (exists): CLAUDE.md (make sure it contains the line @AGENTS.md)"; fi
  if [[ -e "$PROJECT/RESEARCH_SWARM.md" ]]; then echo "  skip (exists): RESEARCH_SWARM.md"
  else run cp "$SKILL_HOME/assets/RESEARCH_SWARM.md" "$PROJECT/RESEARCH_SWARM.md"; echo "copied RESEARCH_SWARM.md"; fi
  [[ -e "$PROJECT/.git" ]] || echo "  NOTE: $PROJECT is not a git repo yet. Run: git init"
fi

echo "done: ${#AGENT_SKILLS[@]} + ${#PSTACK_SKILLS[@]} skills."
echo "check: ls $SKILLS_DIR | wc -l   (expect 21)   |   codex: /skills   |   agy inspect"
echo "restart any running agent CLI so it picks up the skills."
