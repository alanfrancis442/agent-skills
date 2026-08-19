"""
format_for_discord.py

Deterministic converter: arbitrary Markdown -> Discord-safe Markdown.

Discord's renderer supports: **bold**, *italic*, __underline__, ~~strike~~,
`code`, ``` code blocks ```, > quotes, - lists (1 nesting level), ||spoiler||,
and headers up to ### only.

It does NOT support: tables, headers deeper than ###, horizontal rules (---),
markdown images, task-list checkboxes (- [ ]), footnotes, or HTML.

Usage:
    from format_for_discord import to_discord_markdown, chunk_for_discord

    safe_text = to_discord_markdown(llm_output)
    for chunk in chunk_for_discord(safe_text):
        await channel.send(chunk)
"""

import re

MAX_MESSAGE_LEN = 2000  # Discord hard limit per message


def _convert_table(match: re.Match) -> str:
    """Convert one GFM markdown table block into a padded monospace table
    wrapped in a plain code fence (the only way Discord renders aligned
    columns)."""
    lines = [l for l in match.group(0).strip("\n").split("\n") if l.strip()]
    rows = []
    for i, line in enumerate(lines):
        if i == 1 and re.match(r"^\s*\|?[\s:|-]+\|?\s*$", line):
            continue  # skip the |---|---| separator row
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        rows.append(cells)
    if not rows:
        return match.group(0)

    col_count = max(len(r) for r in rows)
    widths = [0] * col_count
    for r in rows:
        for i in range(col_count):
            cell = r[i] if i < len(r) else ""
            widths[i] = max(widths[i], len(cell))

    out_lines = []
    for r in rows:
        cells = [(r[i] if i < len(r) else "").ljust(widths[i]) for i in range(col_count)]
        out_lines.append(" | ".join(cells).rstrip())

    return "```\n" + "\n".join(out_lines) + "\n```"


def to_discord_markdown(text: str) -> str:
    """Rewrite markdown so it renders correctly in Discord."""

    # 1. Tables -> padded monospace inside a code fence.
    #    Matches consecutive lines starting with '|' (header + separator + rows).
    table_re = re.compile(
        r"(?:^\|.*\|[ \t]*\n?){2,}", re.MULTILINE
    )
    text = table_re.sub(_convert_table, text)

    # 2. Clamp headers deeper than ### down to ### (Discord ignores > h3).
    text = re.sub(r"^#{4,6}\s+", "### ", text, flags=re.MULTILINE)

    # 3. Horizontal rules (---, ***, ___ on their own line) aren't rendered;
    #    swap for a visible unicode divider.
    text = re.sub(r"^[ \t]*([-*_]){3,}[ \t]*$", "─" * 20, text, flags=re.MULTILINE)

    # 4. GFM task-list checkboxes aren't rendered; swap for emoji.
    text = re.sub(r"^(\s*)-\s\[[xX]\]\s+", r"\1✅ ", text, flags=re.MULTILINE)
    text = re.sub(r"^(\s*)-\s\[\s\]\s+", r"\1⬜ ", text, flags=re.MULTILINE)

    # 5. Markdown images don't render; keep the alt text, drop the syntax.
    text = re.sub(r"!\[([^\]]*)\]\([^)]+\)", lambda m: m.group(1) or "[image]", text)

    return text


def chunk_for_discord(text: str, limit: int = MAX_MESSAGE_LEN):
    """Split text into <=2000-char messages without breaking mid code-fence.
    Splits on blank lines first, falling back to hard slicing for a single
    oversized block."""
    if len(text) <= limit:
        return [text]

    chunks = []
    buf = ""
    fence_open = False
    for block in text.split("\n\n"):
        candidate = (buf + "\n\n" + block) if buf else block
        if len(candidate) <= limit:
            buf = candidate
        else:
            if buf:
                chunks.append(buf)
            if len(block) <= limit:
                buf = block
            else:
                # hard-slice an oversized single block
                for i in range(0, len(block), limit):
                    chunks.append(block[i:i + limit])
                buf = ""
        fence_open = buf.count("```") % 2 == 1
    if buf:
        chunks.append(buf)

    # Re-close/reopen any code fence split across chunks
    fixed = []
    open_fence = False
    for c in chunks:
        prefix = "```\n" if open_fence else ""
        c = prefix + c
        if c.count("```") % 2 == 1:
            c += "\n```"
            open_fence = not open_fence
        fixed.append(c)
    return fixed


if __name__ == "__main__":
    import sys
    raw = sys.stdin.read()
    print(to_discord_markdown(raw))
