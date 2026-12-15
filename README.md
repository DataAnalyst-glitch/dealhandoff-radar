# DealHandoff Radar

**Demo video:** https://youtu.be/_VbN7mEWnM4

License: [MIT](LICENSE)

A Forge app for Jira that helps a real estate brokerage see stalled deals, pending handoffs and team workload. **It reads by default; writes (create task, add comment) only after the user confirms in Rovo; never accepts or closes deals or handoffs. Humans decide.**

> Status: production app version 4.2.0 (nine Rovo actions, plus `read:jira-work` and `write:jira-work`), installed on the dealhandoff site and the one-atlas-zugj Forge demo site.
> - **Verified live:** the Team Workload tab lists Jira work assigned to you from Teamwork Graph (`atlassianUserAssignedJiraWorkItems`), and the issue panel lists linked/blocking work (`jiraWorkItemHierarchy`).
> - **Not verified with data:** the teams query (accepted, but the test user belongs to no team).
> - **Rovo, verified live:** on the Forge demo site (production 4.2.0, SAMPLE DATA, a DHT test space): get-stalled-deals, analyze-deal-risk, analyze-handoff-bottlenecks, get-team-workload, get-linked-work (DHT-1 blocked by DHT-2, Teamwork Graph live), and create-follow-up-task and add-handoff-comment, each only after the Rovo "Please review" confirmation card.
> - **Rovo, not verified live:** get-pending-handoffs, get-deal-status. Rovo is not available on Free-plan sites, so the live test used the Forge demo site.
> - Writes use the scopes `read:jira-work` and `write:jira-work` and happen only after explicit confirmation in Rovo.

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
- **Deal Intelligence** (issue panel): shows the sample deal that matches the issue key, plus linked/blocking work from Teamwork Graph (verified live on production; open it from the app icon next to "+" in the issue header).
- **Rovo agent** with 9 actions (live results in the status above):
  - **Read:** `get-stalled-deals`, `get-pending-handoffs`, `get-team-workload`, `get-deal-status`, `get-linked-work` (Teamwork Graph `jiraWorkItemHierarchy` for a Jira issue key).
  - **Analysis (read-only, deterministic, no outside calls):** `analyze-deal-risk` (LOW/MEDIUM/HIGH with reasons and a suggested next step), `analyze-handoff-bottlenecks` (which team and stage hold the most stalled or pending items, plus your live assigned work by status).
  - **Write (only after you confirm in Rovo):** `create-follow-up-task` (`actionVerb: CREATE`; one Jira Task, default project SCRUM, label `dealhandoff`) and `add-handoff-comment` (`actionVerb: UPDATE`; one comment on an issue). Both run as you, so Jira enforces your permissions.

Data is labelled in the UI:
- `SAMPLE DATA`: five fictional deals in `src/lib/sample-data.js`. Nothing is read from or written to Jira for these.
- `Teamwork Graph (live)`: real data for the signed-in user, fetched via `api.asUser().requestTeamworkGraph`. If a call fails the label becomes `Teamwork Graph (error)` with the error text; failures are never replaced by sample data.

## Teamwork Graph use

| Feature | Query root field | Scopes |
|---|---|---|
| Team Workload tab / `get-team-workload` action: your teams | `atlassianUserInTeams` | `read:graph:user:atlassian`, `read:graph:team:atlassian` |
| Team Workload tab / `get-team-workload` action: your assigned Jira work | `atlassianUserAssignedJiraWorkItems` | `read:graph:issue:jira`, `read:graph:user:atlassian` |
| Issue panel: linked and blocking work | `jiraWorkItemHierarchy` | `read:graph:issue:jira` |

Queries are in `src/lib/twg.js`. See `docs/devpost.md` for what was verified and the limitations.

## Policies

- [Privacy](docs/PRIVACY.md)
- [Terms](docs/TERMS.md)
- [Support](docs/SUPPORT.md)
- [Judge guide](docs/JUDGE_GUIDE.md), [video script](docs/VIDEO_SCRIPT.md), [Devpost text](docs/devpost.md), [decisions](docs/decisions.md)

## Safety

- 7 actions use `actionVerb: GET` (read or analysis). Only `create-follow-up-task` (CREATE) and `add-handoff-comment` (UPDATE) change Jira, and Rovo asks you to confirm first; the agent prompt also requires it.
- No transitions, deletes, edits to existing fields, or accepting/closing deals or handoffs.
- Scopes: the three Teamwork Graph read scopes plus `read:jira-work` (look up an issue id) and `write:jira-work` (create one Task, add one comment).
- No egress, no storage.

## Development

```
npm test        # node test runner, no Forge login needed
forge lint
forge deploy --non-interactive -e development
```

Custom UI source is in `static/main-custom-ui` (build with `npm run build` there).
