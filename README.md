# DealHandoff Radar

**Demo video:** https://youtu.be/4P7cZSgqyAc (4:42, with captions provided: docs/demo.srt). It shows the live Control Center and its four tabs (Team Bottleneck first), a Teamwork Graph chapter, the Deal Intelligence panel, the install and Load sample deals step, and the Rovo agent answering three questions, then humans decide, the Atlassian products used, and the impact. No write action is run in it.

License: [MIT](LICENSE)

A Forge app for Jira that helps a real estate brokerage see stalled deals, pending handoffs and team workload. **It reads by default; writes (create task, add comment) only after the user confirms in Rovo; never accepts or closes deals or handoffs. Humans decide.**

## Install (one click)

https://developer.atlassian.com/console/install/7635ae25-2d08-428f-86f2-6e4a2bee1f00?signature=AYABeFiELxLYsnBRAFmyQwtqCJsAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB1FBf937tvaZDg%2F2Stt8QggAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDPGZh2nj9CLodCuE8wIBEIA7Bs2aCPAfd%2BbIMeFO2wff2HOUOshB5%2FjIqJsRB49ClNpoWYuip1gQYD4NPC0H6%2B4drQy3%2FKIRU%2FS00tQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgFe0pLm3HpKCDbMQG9TQoWmAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMhmbyuj7QPugephgxAgEQgDsnzJubmwq5hreadKTbiRVEHoEeheg0SWgdNotGpEtlm2rFqKIz5dwlo2SOooEWeolCCm8sLHtK2Duk5gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAfP88Fn70LQLnNNw45%2B16GIAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAw%2FyncTjUNbQ0szfYYCARCAO0%2FdmUoUz6vjmbUaRBW%2F9zMzcqBC8bVZGbIqdzayo0w3dPZd2A5cGMc8Wl1tla5jIs0NT72c9gXBUF%2BhAgAAAAAMAAAQAAAAAAAAAAAAAAAAAA74jzDqH8hSJzOkQUYnz4L%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKl%2B1phkGUyzjfQjXEgdka61j4ky3wKNgWb9sM5LMAIt1Dqy4%2BLjD0sqFdo7qPIquydfnFavlJCmAkUq1GT6YJMU7M%3D&product=jira

Choose your Jira site and approve the permissions. Then open Settings (gear icon) > Marketplace apps > Real Estate Operations Hub (Jira admin needed) and click 'Load sample deals' if the site has no deals.

## Architecture

![DealHandoff Radar architecture](docs/img/architecture.png)

> **Status: Jira is the source of truth.** Deals and handoffs are read live from Jira (not from built-in sample data). Production runs app version 4.5.0 and development runs 5.14.0 from the same code; both are installed on the dealhandoff site and the one-atlas-zugj Forge demo site (Jira only). Nine Rovo actions, plus `read:jira-work` and `write:jira-work`.
>
> - **Verified live on the dev site:** Control Center shows 3 stalled deals, 4 pending handoffs and 2 at risk, labelled "Jira (live)"; Team Workload is labelled "Teamwork Graph (live)"; the Deal Intelligence panel on SCRUM-84 shows STALLED, closing date passed, blocker SCRUM-77. The empty state ("Load sample deals") was verified at resolver level.
> - **Production:** 4.5.0 deployed (4.4.0 added the Teamwork Graph team views, 4.5.0 fixed the bottleneck headline on ties; see "Team views" below) and both sites report up to date. The demo site was seeded with the sample deals in its own project, DHT (8 deals, 7 handoffs; re-running the seed creates nothing).
> - **Earlier Teamwork Graph checks:** the assigned-work query (`atlassianUserAssignedJiraWorkItems`) and the linked-work query (`jiraWorkItemHierarchy`) were verified live on production 3.0.0; the teams query (`atlassianUserInTeams`) is accepted.
> - **Rovo:** an earlier check passed on production 4.2.0 with the old built-in sample data. On the Jira-backed build: verified in Rovo chat on production 4.3.0 (3 prompts; see docs/eval/rovo-v5.md): stalled deals, deal risk with Teamwork Graph linked work, and handoff bottlenecks. Write actions were only offered confirm-first, not run live on 4.3.0. Rovo is not available on Free-plan sites, so it runs on the Forge demo site.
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

- **Control Center** (Jira admin page): tabs Team Bottleneck, Stalled Deals, Pending Handoffs, Team Workload, read from Jira and Teamwork Graph (see "Jira data model"). On a site with no `deal` issues it shows an empty state with a **Load sample deals** button (project picker, confirmation, then about 18 fictional issues).
- **Deal Intelligence** (issue panel): shows the deal for the open issue (or the deal a handoff belongs to), read from Jira, plus linked/blocking work from Teamwork Graph (open it from the app icon next to "+" in the issue header).
- **Rovo agent** with 9 actions (see the status above for what is verified):
  - **Read:** `get-stalled-deals`, `get-pending-handoffs`, `get-team-workload`, `get-deal-status`, `get-linked-work` (Teamwork Graph `jiraWorkItemHierarchy` for a Jira issue key).
  - **Analysis (read-only, deterministic):** `analyze-deal-risk` (LOW/MEDIUM/HIGH with reasons and a suggested next step), `analyze-handoff-bottlenecks` (which team and stage hold the most stalled or pending items, plus your live assigned work by status).
  - **Write (only after you confirm in Rovo):** `create-follow-up-task` (`actionVerb: CREATE`; one Jira Task in the deal's own project unless you name another, label `dealhandoff`) and `add-handoff-comment` (`actionVerb: UPDATE`; one comment on an issue). Both run as you, so Jira enforces your permissions.

## Jira data model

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

Queries are in `src/lib/twg.js`; team logic is in `src/lib/team-graph.js`.

### Team views (Teamwork Graph)

Added in production 4.4.0, headline fix in 4.5.0 (development 5.14.0). All read-only: no storage, no egress, no new scopes, 9 Rovo actions unchanged, 94 unit tests.

| Feature | Query root field |
|---|---|
| Team Bottleneck tab: which team each deal owner belongs to | `atlassianUserInTeams` |
| Team Bottleneck tab: members of each team | `atlassianTeamMembers` |
| Why-stalled chips on each stalled deal (blocker or linked work) | `jiraWorkItemHierarchy` |
| Who-has-capacity: least-loaded teammate, open assigned items | `atlassianUserAssignedJiraWorkItems` |

- **Team Bottleneck** groups stalled deals and pending handoffs by Teamwork Graph team. A single bottleneck team is named only when it strictly has the most stalled deals plus pending handoffs. On a tie the tab says "No single bottleneck: N teams share the same stalled deals (because the owner belongs to several teams)" and lists the shared stalled deals and their blockers once. Teams with no open deal and no pending handoff are hidden. A person in several teams counts in each team. People in no team are shown in a separate "No Teamwork Graph team" group.
- **Capacity** is a read-only suggestion (fewest open assigned items among the owner's teammates). The app never reassigns anyone.
- Calls are capped (25 people, 10 teams, 25 deals), run a few at a time, and reused within a request. Under a cap, people holding stalled work and their teams are read first; the "partial" notice appears only when something holding stalled work was left out. A failed call is labelled "Teamwork Graph (error)".
- **Verified live:** on the development site (teams Buyer Services and Listing Ops; the bottleneck team, blocker chips and a capacity suggestion were checked in the browser) and the Control Center on the production demo site shows live team data. On production 4.5.0 (demo site, one owner in 10+ teams) the tab showed "No single bottleneck: 10 teams share the same stalled deals (because the owner belongs to several teams)." with the shared stalled deals DHT-6 and DHT-11, their blockers listed once, 10 team cards, a separate "No Teamwork Graph team" group (Unassigned) and the partial-view notice, because more than 10 teams exist. **Rovo:** Rovo team answers verified live on production 4.5.0 (analyze-handoff-bottlenecks, one question); get-team-workload unit-tested (both now return `teamInsights`). On production 4.5.0 the question "Where are the handoff bottlenecks by team?" was answered with the labels "Teamwork Graph (live)" and "Jira (live)": a tie across 10 teams, shared stalled deals DHT-6 and DHT-11, blockers DHT-4 and DHT-3.
- **Needs:** at least one Atlassian team on the site containing an assignee of the deal issues. Without teams the tab shows an explicit empty state, never made-up data. To test: create a team in Atlassian Administration and add a deal assignee to it (add a second member to see a capacity suggestion).

See `docs/JUDGE_GUIDE.md` for the full list of what was verified live.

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
