# DealHandoff Radar

A read-only Forge app for Jira that helps a real estate brokerage see stalled deals, pending handoffs and team workload. **Humans decide; the app never changes or closes deals or handoffs.**

> Status: the Teamwork Graph (TWG) integration is implemented and deployed to a **development** environment only. Live results are **pending manual verification** (see `docs/JUDGE_GUIDE.md`). Rovo actions are **unit-tested only** until confirmed in the Rovo UI.

## Names used

| Where | Name |
|---|---|
| Product name (Devpost, docs) | DealHandoff Radar |
| Forge app / repo technical name | `DealHandoff-Radar` (repo `dealhandoff-radar`) |
| Jira admin page title | Real Estate Operations Hub (the "Control Center") |
| Issue panel title | Deal Intelligence |
| Rovo agent name | Real Estate Operations Agent (manifest key `dealhandoff-agent`) |
| Rovo `app.rovo.tag` | `dhr` |

## What it does

- **Control Center** (Jira admin page): tabs Stalled Deals, Pending Handoffs, Team Workload.
- **Deal Intelligence** (issue panel): shows the sample deal that matches the issue key, plus linked/blocking work from Teamwork Graph.
- **Rovo agent** with 5 read-only actions: stalled deals, pending handoffs, team workload, deal status, draft follow-up task.

Data is labelled in the UI:
- `SAMPLE DATA`: five fictional deals in `src/lib/sample-data.js`. Nothing is read from or written to Jira for these.
- `Teamwork Graph (live)`: real data for the signed-in user, fetched via `api.asUser().requestTeamworkGraph`. Failures are shown as errors, never replaced by sample data.

## Teamwork Graph use

| Feature | Query root field | Scopes |
|---|---|---|
| Team Workload tab / `get-team-workload` action: your teams | `atlassianUserInTeams` | `read:graph:user:atlassian`, `read:graph:team:atlassian` |
| Team Workload tab / `get-team-workload` action: your assigned Jira work | `atlassianUserAssignedJiraWorkItems` | `read:graph:issue:jira`, `read:graph:user:atlassian` |
| Issue panel: linked and blocking work | `jiraWorkItemHierarchy` | `read:graph:issue:jira` |

Queries are in `src/lib/twg.js`. See `docs/devpost.md` for what they return once verified.

## Safety

- All 5 Rovo actions use `actionVerb: GET`. `create-followup-task` only returns a draft.
- No write scopes. Scopes are only the three TWG read scopes above.
- No egress, no storage.

## Development

```
npm test        # node test runner, no Forge login needed
forge lint
forge deploy --non-interactive -e development
```

Custom UI source is in `static/main-custom-ui` (build with `npm run build` there).
