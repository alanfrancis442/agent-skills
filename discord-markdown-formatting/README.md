# discord-markdown-formatting

Fixes Markdown that breaks when sent to Discord — raw pipe tables, deep headers (`####`+), horizontal rules (`---`), and GFM checkboxes (`- [ ]`) all render as literal garbage in Discord because its Markdown dialect is a small subset of GFM.

## Triggers

Use this skill when:
- Building, debugging, or fixing a Discord bot's message output
- A bot reply contains a table, report, or status summary
- The user shows a Discord screenshot with unrendered markdown (literal `|` pipes, literal `####` hashes, literal `- [ ]` boxes)
- The user asks to "make my bot output discord-safe", "format for discord", or "why do my tables look broken in discord"

## What it ships

- `SKILL.md` — what Discord's Markdown does and doesn't render, the 5 deterministic rewrite rules, when to prefer a Discord Embed over a monospace table, and message-length chunking.
- `scripts/format_for_discord.py` — reference implementation: `to_discord_markdown()` rewrites tables/headers/rules/checkboxes/images, `chunk_for_discord()` splits output to respect the 2000-character message cap without breaking mid code-fence.

## Approach

Rather than prompting the model to "try to write Discord-friendly markdown" (inconsistent), every outbound bot message is run through a deterministic, regex-based post-processing pass right before `channel.send(...)`. This is cheap and always correct. Python bots can use `scripts/format_for_discord.py` directly; other languages (e.g. discord.js) can port the same 5 rules with no library needed.

## Install

```bash
npx skills add https://github.com/alanfrancis442/agent-skills --skill discord-markdown-formatting
```

Or manually:

1. Go to **Settings → Skills** in Claude.ai (or your Claude Code project settings).
2. Install this skill directory (or the packaged `.skill` file).
3. It activates automatically when a matching request is made.

## License

MIT, consistent with the rest of this repository.
