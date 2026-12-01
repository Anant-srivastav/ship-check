# Ship Check

A Forge app for Jira that answers one question: **can this release or sprint ship with confidence, and if not, what exactly is in the way?**

It gives a verdict (GO / CAUTION / NO-GO), a confidence score out of 100, and the specific issue keys behind every risk. You can ask it in three places:

| Where | How | Forge module |
|---|---|---|
| Rovo Chat | Talk to the "Ship Check" agent | `rovo:agent` |
| Any MCP client (Claude, Cursor, Rovo Studio agents) | Call the same checks as tools | `rovo:mcp` |
| Jira project sidebar | Open the "Ship Check" page | `jira:projectPage` |

All three run the same code, so they always agree.

## How it works

```
Rovo agent ─┐
MCP tools  ─┼─> src/index.js ─> src/service.js ─> src/jira.js      (reads Jira as the current user)
Project page┘                                 └─> src/readiness.js (fixed rules, no AI)
```

1. **`src/jira.js`** fetches data from the Jira REST API: the project's versions, and the issues in a release (`fixVersion = "x"`) or in the active sprint (`sprint in openSprints()`). It calls Jira *as the user who asked*, so nobody sees issues they could not already see.
2. **`src/readiness.js`** is plain JavaScript with no Forge imports. It turns each issue into a small object and applies the rules below. The verdict is computed by these rules, **not by an LLM**, so it is repeatable and testable.
3. **`src/service.js`** joins the two and turns Jira errors into readable messages.
4. **`src/index.js`** exposes three functions as Rovo actions (`list-releases`, `check-release-readiness`, `check-sprint-readiness`) and a resolver for the project page.
5. **`manifest.yml`** wires it up: the agent lists the three actions, and the `rovo:mcp` module lists the same three actions as MCP tools.
6. The Rovo agent's only job is to call an action and explain the result in plain language (`resource/agent/prompts/agent-prompt.txt`). It is told never to change the verdict or invent data.

## The rules

"Open" means not in a Done status. The "crunch window" is the last 3 days before the target date (release date or sprint end).

| Finding | When | Severity |
|---|---|---|
| Target date passed | Date is in the past and open issues remain | Critical |
| Blocked work | An open issue has an "is blocked by" link to an unfinished issue | Warning; Critical in crunch window |
| Top-priority open | Open issue with priority Highest / Blocker / Critical | Warning; Critical in crunch window |
| Not started | Issue still in To Do inside the crunch window | Critical |
| No owner | Open issue is unassigned | Warning |
| Gone quiet | In progress, not updated for 5+ days | Warning |
| Past due | Open issue is past its own due date | Warning |
| No target date | Release has no date | Info |

- **Verdict:** NO-GO if any critical finding, CAUTION if any warning, otherwise GO.
- **Score:** starts at 100; each critical finding costs 20 (+5 per extra issue, max 40), each warning 8 (+2 per extra issue, max 20).

The same blocked issue is a warning three weeks out and a blocker two days out. That time-awareness is the main idea.

## Permissions

One scope: `read:jira-work`. The app is read-only, stores nothing, and sends no data outside Atlassian. It does not use Forge LLMs, so it costs nothing to run.

## Develop

Needs Node 22 or 24 (the Forge CLI does not support Node 26).

```bash
npm install
npm test            # 12 unit tests for the rules
forge deploy
forge install --demo-site
```

## Use from a third-party MCP client

1. A site admin enables the tools: Atlassian Administration → Apps → Sites → your site → Connected apps → Ship Check → turn on the tools.
2. Add `https://mcp.atlassian.com/forge/<appId>` as a remote MCP server in your client (`<appId>` is the UUID in `manifest.yml`).
3. Optionally give your agent [skills/ship-check/SKILL.md](skills/ship-check/SKILL.md) so it knows when and how to use the tools.

## Credits

Built by Anant Srivastav for Codegeist 2026, with AI assistance (Claude) for code and documentation. MIT licence.
