# Ship Check — Privacy Policy

Last updated: 2 December 2026

Ship Check is a Forge app for Jira that reports whether a release or sprint is ready to ship.

## What the app reads
When you open the Ship Check page, ask the Ship Check agent, or call a Ship Check tool, the app reads from your Jira site, using the permissions of the person who asked:
- project versions (names and release dates)
- issues in the chosen release or active sprint: key, summary, status, priority, issue type, assignee display name, links, updated date and due date

## What the app stores
Nothing. Ship Check has no database and no storage. Each report is computed on request and discarded.

## Where data goes
Nowhere outside Atlassian. The app runs entirely on Atlassian Forge, makes no calls to external services, and uses no third-party analytics. Reports are returned only to the person or agent that requested them. When you use the Rovo agent, Atlassian Rovo processes the report under Atlassian's own terms.

## Permissions
One scope: `read:jira-work`. The app cannot create, edit or delete anything.

## Removing the app
Uninstalling Ship Check from your site removes it completely. There is no data to delete.

## Contact
Questions: open an issue on this repository.
