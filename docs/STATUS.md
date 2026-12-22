# Status and verification

What was checked, on which version, and where. For the product overview see the [README](../README.md).

> **Status: Jira is the source of truth.** Deals and handoffs are read live from Jira (not from built-in sample data). Production runs app version 4.5.0 and development runs 5.14.0 from the same code; both are installed on the dealhandoff site and the one-atlas-zugj Forge demo site (Jira only). Nine Rovo actions, plus `read:jira-work` and `write:jira-work`.
>
> - **Verified live on the dev site:** Control Center shows 3 stalled deals, 4 pending handoffs and 2 at risk, labelled "Jira (live)"; Team Workload is labelled "Teamwork Graph (live)"; the Deal Intelligence panel on SCRUM-84 shows STALLED, closing date passed, blocker SCRUM-77. The empty state ("Load sample deals") was verified at resolver level.
> - **Production:** 4.5.0 deployed (4.4.0 added the Teamwork Graph team views, 4.5.0 fixed the bottleneck headline on ties; see "Team views" in the README) and both sites report up to date. The demo site was seeded with the sample deals in its own project, DHT (8 deals, 7 handoffs; re-running the seed creates nothing).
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

## Demo video

https://youtu.be/4P7cZSgqyAc (4:42, captions in [demo.srt](demo.srt)). It shows the live Control Center and its four tabs, a Teamwork Graph chapter, the Deal Intelligence panel, the install and sample data step, and the Rovo agent answering three questions. No write action is run in it.
