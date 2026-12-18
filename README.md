# DealHandoff Radar

**Demo video:** https://youtu.be/_VbN7mEWnM4

License: [MIT](LICENSE)

A Forge app for Jira that helps a real estate brokerage see stalled deals, pending handoffs and team workload. **It reads by default; writes (create task, add comment) only after the user confirms in Rovo; never accepts or closes deals or handoffs. Humans decide.**

> **Development build 5.3.0 (Jira as the source of truth):** deals and handoffs are now read from Jira, not from built-in sample data. Deployed to the development environment only; production still runs 4.2.0, which uses the old built-in sample data. Everything below that says "4.2.0" describes production.
>
> Status: production app version 4.2.0 (nine Rovo actions, plus `read:jira-work` and `write:jira-work`), installed on the dealhandoff site and the one-atlas-zugj Forge demo site.
> - **Verified live:** the Team Workload tab lists Jira work assigned to you from Teamwork Graph (`atlassianUserAssignedJiraWorkItems`), and the issue panel lists linked/blocking work (`jiraWorkItemHierarchy`). The teams query (`atlassianUserInTeams`) is accepted by Teamwork Graph.
> - **Rovo, verified live:** on the Forge demo site (production 4.2.0, SAMPLE DATA, a DHT test space): get-stalled-deals, analyze-deal-risk, analyze-handoff-bottlenecks, get-team-workload, get-linked-work (DHT-1 blocked by DHT-2, Teamwork Graph live), and create-follow-up-task and add-handoff-comment, each only after the Rovo "Please review" confirmation card.
> - The Rovo live test ran on the Forge demo site, because Rovo is not available on Free-plan sites.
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

- **Control Center** (Jira admin page): tabs Stalled Deals, Pending Handoffs, Team Workload, read from Jira (see "Jira data model"). On a site with no `deal` issues it shows an empty state with a **Load sample deals** button (project picker, confirmation, then about 18 fictional issues).
- **Deal Intelligence** (issue panel): shows the deal for the open issue (or the deal a handoff belongs to), read from Jira, plus linked/blocking work from Teamwork Graph (verified live on production; open it from the app icon next to "+" in the issue header).
- **Rovo agent** with 9 actions (live results in the status above):
  - **Read:** `get-stalled-deals`, `get-pending-handoffs`, `get-team-workload`, `get-deal-status`, `get-linked-work` (Teamwork Graph `jiraWorkItemHierarchy` for a Jira issue key).
  - **Analysis (read-only, deterministic):** `analyze-deal-risk` (LOW/MEDIUM/HIGH with reasons and a suggested next step), `analyze-handoff-bottlenecks` (which team and stage hold the most stalled or pending items, plus your live assigned work by status).
  - **Write (only after you confirm in Rovo):** `create-follow-up-task` (`actionVerb: CREATE`; one Jira Task in the deal's own project unless you name another, label `dealhandoff`) and `add-handoff-comment` (`actionVerb: UPDATE`; one comment on an issue). Both run as you, so Jira enforces your permissions.

## Jira data model (development build)

No custom fields and no hard-coded project key. Everything is read with JQL as the signed-in user (`api.asUser()`, paginated):

- **Deal** = Jira issue labelled `deal`. **Handoff** = issue labelled `handoff`, linked to its deal (any issue link) or a subtask of it. **Blocker** = an open issue the deal "is blocked by" (link type Blocks).
- Open deals: `labels = "deal" AND statusCategory != Done ORDER BY created ASC`. Handoffs: `labels = "handoff" ORDER BY created ASC`.
- **Stalled** = open deal with no Jira update (`updated`) for 7 days, or whose closing date (`duedate`) has passed. The reasons are listed on each deal. **Pending handoff** = handoff still in a To Do status category. **Owner** = assignee.
- **At risk** = not stalled, but unassigned, blocked, awaiting a handoff acceptance, or closing within 7 days.

Data is labelled in the UI: `Jira (live)` (read just now as you), `Teamwork Graph (live)` (real data for the signed-in user via `api.asUser().requestTeamworkGraph`). A failed call is labelled `(error)` with the error text and is never replaced by made-up data.

### Sample deals

The fictional sample deals exist only as a fixture (`src/lib/seed-fixture.js`) used to write issues into Jira, never to answer a question. Two ways to load them, both with the same code and both idempotent (every sample issue carries the label `dhs-<id>`, and a second run creates nothing):

- the **Load sample deals** button in the Control Center (needs permission to create issues in the chosen project);
- `FORGE_EMAIL=... FORGE_API_TOKEN=... node tools/seed-jira.mjs --site <site>.atlassian.net --project <KEY>`.

The seeder only changes issues it creates in that run (it moves some of them to In Progress / Done so the statuses vary). The first assignee is whoever runs it; the other deals are left unassigned.

## Teamwork Graph use

| Feature | Query root field | Scopes |
|---|---|---|
| Team Workload tab / `get-team-workload` action: your teams | `atlassianUserInTeams` | `read:graph:user:atlassian`, `read:graph:team:atlassian` |
| Team Workload tab / `get-team-workload` action: your assigned Jira work | `atlassianUserAssignedJiraWorkItems` | `read:graph:issue:jira`, `read:graph:user:atlassian` |
| Issue panel: linked and blocking work | `jiraWorkItemHierarchy` | `read:graph:issue:jira` |

Queries are in `src/lib/twg.js`. See `docs/JUDGE_GUIDE.md` for the full list of what was verified live.

## Policies

- [Privacy](docs/PRIVACY.md)
- [Terms](docs/TERMS.md)
- [Support](docs/SUPPORT.md)
- [Judge guide](docs/JUDGE_GUIDE.md), [video script](docs/VIDEO_SCRIPT.md), [Devpost text](docs/devpost.md), [decisions](docs/decisions.md)

## Safety

- 7 actions use `actionVerb: GET` (read or analysis). Only `create-follow-up-task` (CREATE) and `add-handoff-comment` (UPDATE) change Jira, and Rovo asks you to confirm first; the agent prompt also requires it.
- The app never edits, moves or closes an existing deal or handoff. The only other writes are the one-off **Load sample deals** action, which creates its own fictional issues (and transitions only those) after you confirm in the Control Center.
- Scopes: the three Teamwork Graph read scopes plus `read:jira-work` (search deals and handoffs, look up an issue id, list projects) and `write:jira-work` (create one Task, add one comment, create sample deals on request).
- No egress, no storage.

## Development

```
npm test        # node test runner, no Forge login needed
forge lint
forge deploy --non-interactive -e development
```

Custom UI source is in `static/main-custom-ui` (build with `npm run build` there).
