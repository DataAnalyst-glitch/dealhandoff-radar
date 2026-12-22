# Judge guide (one path)

Demo video: https://youtu.be/4P7cZSgqyAc (4:42, with captions provided: docs/demo.srt). It shows the live Control Center and its four tabs (Team Bottleneck first), a Teamwork Graph chapter, the Deal Intelligence panel, the install and Load sample deals step, and the Rovo agent answering three questions, then humans decide, the Atlassian products used, and the impact. No write action is run in it.

Deals and handoffs are read live from Jira as you (labelled **Jira (live)**). The sample deals the app can create are fictional and say so in their description. Items labelled **Teamwork Graph (live)** are real data for whoever is signed in.

1. **Install** the app on a Jira Cloud site and accept the requested permissions (read-only Teamwork Graph scopes, plus Jira read and write work, used only for the two confirmed write actions).
2. Open **Settings (gear icon) > Marketplace apps > Real Estate Operations Hub** as a Jira admin (the Control Center). On a site with no issues labelled `deal` it shows an empty state: click **Load sample deals**, pick a project you can create issues in, confirm, and about 18 fictional issues are created (safe to repeat; a second run creates nothing).
3. **Stalled Deals** tab: open deals with no Jira update for 7 days or a closing date in the past, with the reasons listed.
4. **Pending Handoffs** tab: issues labelled `handoff` that are still in a To Do status, with blockers.
5. **Team Workload** tab:
   - First, in Jira, **assign one or two issues to yourself** (the live box lists work assigned to you).
   - Top box, **Teamwork Graph (live)**: Jira work assigned to you, e.g. `SCRUM-1: Task 1 [To Do]`. This is verified live on the production install (3.0.0). If a call fails the box is labelled **Teamwork Graph (error)** and shows the error text.
   - The same box also lists your teams. This query is accepted by Teamwork Graph.
   - Below, deal counts per team, read from Jira.
6. **Issue panel**: open any Jira issue, click the **app icon next to "+" in the issue header** (the Apps menu) and choose **Deal Intelligence**. Panels are hidden until opened. For a deal (or a handoff of a deal) it shows the deal read from Jira, for example status STALLED, closing date passed and its blocker. For every issue it also has a "Linked and blocking work" box from Teamwork Graph, e.g. `SCRUM-2: Task 2 [In Progress]` on an issue that `SCRUM-2` blocks. This is verified live on the production install (3.0.0). If a call fails the badge reads **Teamwork Graph (error)** with the error text. To see it, link two issues first (for example, make one block the other).
7. **Rovo**: open the **Real Estate Operations Agent** and try:
   - "Show me all stalled deals"
   - "Which deals have missing handoffs?"
   - "What is the team workload this week?" (also calls Teamwork Graph)
   - "How risky is <deal key> and what should we do next?" (analysis; Jira data plus Teamwork Graph if available)
   - "Where are the handoff bottlenecks?" (analysis)
   - "Show work linked to SCRUM-1" (Teamwork Graph, live)
   - "Create a follow-up task for <deal key>" (WRITE: Rovo shows what it will create and asks you to confirm; it then creates one Task labelled `dealhandoff`, by default in the deal's own project)
   - "Add a comment to SCRUM-1: ..." (WRITE: only after you confirm)

Rovo is not available on Free-plan sites, so the Rovo check runs on the Forge demo site. Writes use the scopes `read:jira-work` and `write:jira-work` and happen only after explicit confirmation in Rovo.

The app reads by default; writes (create task, add comment) only after the user confirms in Rovo; it never accepts or closes deals or handoffs. It does not transition, edit or delete issues.

## Testing the team views

The Team Bottleneck tab needs at least one Atlassian team on the site, containing a person who is assigned to deal issues:
1. In the Jira sidebar, open **Teams**, choose **Create a team**, type any name and press **Create**. You are added as a member, and some of the sample deals are assigned to whoever loaded them, so one team is enough. (Checked on a separate test account and site, production build, 22 Dec 2026.) For your own deals, add an assignee of the deal issues to the team. Add a second member (with Jira access) to also see a capacity suggestion.
2. Open Settings (gear icon) > Marketplace apps > Real Estate Operations Hub. **Team Bottleneck** is the first tab: it groups stalled deals and pending handoffs by team. A single team is highlighted as the bottleneck only when it strictly has the most; on a tie it says "No single bottleneck" and lists the shared stalled deals and blockers once. Teams with nothing to show are hidden. Without any team it shows an explicit empty state.
3. On **Stalled Deals**, each deal shows "Why stalled" (linked or blocking work from Teamwork Graph) and "Who has capacity" (a read-only suggestion; nothing is reassigned).

A person in several teams counts in each team, so one owner in several teams makes those teams tie: the tab then reports "No single bottleneck: N teams share the same stalled deals (because the owner belongs to several teams)" instead of naming one. When a cap applies, teams of people holding stalled work are read first and the partial-view notice appears only if something relevant was cut.

## Verified live

| Item | Result |
|---|---|
| Unit tests (`npm test`) | 94 passing |
| Team Bottleneck tab, why-stalled chips, capacity suggestion (`atlassianUserInTeams`, `atlassianTeamMembers`, `jiraWorkItemHierarchy`, `atlassianUserAssignedJiraWorkItems`) | verified live on the dev site (teams Buyer Services and Listing Ops); on production 4.5.0 (demo site, one owner in 10+ teams) the tab showed the "No single bottleneck" tie message with the shared stalled deals DHT-6 and DHT-11. Rovo team answers verified live on production 4.5.0 (analyze-handoff-bottlenecks, one question); get-team-workload unit-tested. |
| Control Center (stalled, pending, at risk, workload) and Deal Intelligence panel on Jira data | verified live on the dev site (dealhandoff) |
| Production 4.4.0 (team views) and 4.5.0 (tie handling) deploys | both sites up to date after each (minor versions, no new scopes) |
| Production 4.3.0 deploy | both sites up to date; demo site seeded in project DHT |
| Assigned-work query (Team Workload tab) | verified live on production (3.0.0) |
| Teams query (Team Workload tab) | accepted by Teamwork Graph |
| Linked-work query (issue panel) | verified live on production (3.0.0) |
| Rovo: get-stalled-deals, analyze-deal-risk, analyze-handoff-bottlenecks, get-team-workload, get-linked-work, create-follow-up-task, add-handoff-comment (writes only after the Rovo "Please review" card) | verified live on the Forge demo site on production 4.2.0 with the old built-in sample data. Jira-backed build 4.3.0: verified in Rovo chat on production 4.3.0 (3 prompts; see docs/eval/rovo-v5.md); write actions not run live on 4.3.0. |
