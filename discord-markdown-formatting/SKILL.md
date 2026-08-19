---
name: discord-markdown-formatting
description: Fixes Markdown that breaks when sent to Discord — raw pipe tables, deep headers (####+), horizontal rules (---), and GFM checkboxes (- [ ]) all render as garbage in Discord because its Markdown dialect doesn't support them. Use this skill whenever building, debugging, or fixing a Discord bot's message output, whenever a bot reply contains a table/report/status summary, or whenever the user shows a Discord screenshot with unrendered markdown (literal | pipes, literal #### hashes, literal - [ ] boxes). Also trigger for "make my bot output discord-safe", "format for discord", or "why do my tables look broken in discord".
---

# Discord Markdown Formatting

## The problem
Discord's Markdown is a small subset of GFM. It renders `**bold**`, `*italic*`, `__underline__`,
`~~strike~~`, `` `code` ``, fenced code blocks, `>` quotes, lists (1 level of nesting), `||spoilers||`,
and headers `#`/`##`/`###` only.

It does **not** render: tables, `####`+ headers, `---` horizontal rules, `- [ ]` task-list checkboxes,
`![]()` images, footnotes, or raw HTML. If an LLM-generated reply contains any of these, Discord shows
the literal characters (exactly the broken output in the screenshot: raw pipes, raw hashes).

## The fix
Don't ask the model to "try to write Discord-friendly markdown" — it's inconsistent. Instead, run every
outbound bot message through a deterministic post-processing pass right before `channel.send(...)`.
This is cheap (regex, no LLM call) and always correct, which is more token-efficient than reprompting.

**Python bots:** use `scripts/format_for_discord.py` directly:
```python
from format_for_discord import to_discord_markdown, chunk_for_discord

reply = llm_generate(prompt)                    # raw markdown from your LLM
safe = to_discord_markdown(reply)                # rewrite tables/headers/etc.
for chunk in chunk_for_discord(safe):            # respect the 2000-char limit
    await channel.send(chunk)
```

**Other languages (JS/discord.js, etc.):** port the same 5 rules — no library needed:

| Broken input | Fix |
|---|---|
| Markdown table (`\| a \| b \|`) | Parse rows, pad each column to its max width, wrap the whole table in a plain ``` ``` ``` code fence (monospace = aligned columns) |
| `####` / `#####` / `######` | Clamp to `###` (Discord ignores anything past h3) |
| `---` / `***` / `___` on its own line | Replace with a literal unicode divider, e.g. `────────────────────` |
| `- [x]` / `- [ ]` | Replace with `✅` / `⬜` — GFM task syntax doesn't render |
| `![alt](url)` | Drop the syntax, keep the alt text (or upload the image as a file instead) |

## When a table is the whole point (leaderboards, comparisons)
Prefer a **Discord Embed** with `fields` over a monospace table when precision matters — embeds have
real visual structure (title, colored sidebar, up to 25 fields, `inline: true` for side-by-side columns).
Reach for the monospace-code-block conversion above when the content already exists as markdown and a
full embed rewrite isn't worth it (e.g. the report in a status update like the one in your screenshot).

Embed limits to keep in mind: title 256 chars, description 4096, field value 1024, 25 fields max.

## Message length
Discord caps a single message at 2000 characters. `chunk_for_discord()` splits on blank lines (never
mid code-fence) and hard-slices only if a single block exceeds the limit. If you're already sending an
embed, use `embed.description`/`fields` limits instead of the plain-message limit.

## What still works untouched
Bold, italic, underline, strikethrough, inline code, code blocks, blockquotes, lists, spoilers, and
`###`-and-shallower headers pass through `to_discord_markdown()` unchanged — only the 5 unsupported
patterns above get rewritten, so the rest of the model's formatting is preserved.
