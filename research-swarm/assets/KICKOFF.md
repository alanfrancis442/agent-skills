# Kickoff prompt

Paste this into the Head agent (Claude Code, Codex or Antigravity CLI), started in the project folder inside Herdr.

```
You are the Project Head. Use the research-swarm skill: set up this folder if needed,
then read RESEARCH_SWARM.md fully before anything else.

My idea: <2–5 sentences, in plain words. What you want to find out, and why.>

What I already know / have: <papers, datasets, code, past attempts, or "nothing yet">

Before spawning any agent:
1. Interview me one question at a time until section 0 is complete,
   especially a finish_condition a script can check.
2. Write section 0 into the file and show it to me for approval.
3. Propose the first 3–5 tasks and the compute split. Wait for my OK.

Start small: 1 collector, 1 scientist, 1 verifier. No factories yet.
```
