---
name: ship-check
description: Check whether a Jira release or sprint is ready to ship using the Ship Check MCP tools. Use before tagging a release, in a release-review, or when asked "are we ready to ship?" or "what is blocking the sprint?".
---

# Ship Check

Ship Check is a Forge app that exposes Jira release-readiness checks as MCP tools at `https://mcp.atlassian.com/forge/<appId>`. The verdict is computed by fixed rules inside the app, so treat it as fact and do not second-guess it.

## Tools

- `list-releases(projectKey)` — unreleased versions with dates, soonest first.
- `check-release-readiness(projectKey, releaseName?)` — readiness of one release. Without `releaseName`, checks the next release by date.
- `check-sprint-readiness(projectKey)` — readiness of the active sprint.

All tools are read-only.

## Reading the result

- `verdict`: `GO`, `CAUTION` or `NO-GO`. `score`: 0–100 confidence.
- `totals`: issues, done, open, percentDone. `daysLeft`: negative means overdue, null means no date.
- `findings[]`: each has `severity` (`critical`, `warning`, `info`), `title`, `count`, and `issues[]` with `key`, `summary`, `why`. At most 15 issues are listed per finding; `count` is the true total.
- `error`: present when the check could not run. Relay it and stop. `availableReleases` lists valid names when a release name did not match.

## Workflow

1. If you do not know the project key, ask for it.
2. If the user names a release, pass it. If the result has `availableReleases`, pick the right one with the user and retry.
3. Report the verdict first, then critical findings with issue keys, then warnings.
4. Before a release action (tagging, deploying, writing release notes), run the release check. On `NO-GO`, stop and show the critical findings instead of proceeding.
5. Never invent issue keys or dates; quote only what the tool returned.
