> **Note (development build 5.3.0):** the steps below describe the production 4.2.0 build, which uses built-in sample deals. In the development build the Control Center reads deals from Jira and, on an empty site, offers a **Load sample deals** button (see the README, "Jira data model").

# Judge guide (one path)

Demo video: https://youtu.be/_VbN7mEWnM4

All deals shown in the app are **SAMPLE DATA** (fictional). Items labelled **Teamwork Graph (live)** are real data for whoever is signed in.

1. **Install** the app on a Jira Cloud site and accept the requested permissions (read-only Teamwork Graph scopes, plus Jira read and write work, used only for the two confirmed write actions).
2. Open **Apps > Real Estate Operations Hub** (the Control Center). Sample data loads automatically; there is no import step.
3. **Stalled Deals** tab: sample deals stalled 5+ days, each with a handoff badge and next action.
4. **Pending Handoffs** tab: sample handoffs that are SENT or AWAITING_ACCEPTANCE, with blockers.
5. **Team Workload** tab:
   - First, in Jira, **assign one or two issues to yourself** (the live box lists work assigned to you).
   - Top box, **Teamwork Graph (live)**: Jira work assigned to you, e.g. `SCRUM-1: Task 1 [To Do]`. This is verified live on the production install (3.0.0). If a call fails the box is labelled **Teamwork Graph (error)** and shows the error text.
   - The same box also lists your teams. This query is accepted by Teamwork Graph.
   - Below, **SAMPLE DATA**: deal counts per sample team.
6. **Issue panel**: open any Jira issue, click the **app icon next to "+" in the issue header** (the Apps menu) and choose **Deal Intelligence**. Panels are hidden until opened. For issues keyed `REOOPS-1` to `REOOPS-5` it shows the sample deal. For every issue it also has a "Linked and blocking work" box from Teamwork Graph, e.g. `SCRUM-2: Task 2 [In Progress]` on an issue that `SCRUM-2` blocks. This is verified live on the production install (3.0.0). If a call fails the badge reads **Teamwork Graph (error)** with the error text. To see it, link two issues first (for example, make one block the other).
7. **Rovo**: open the **Real Estate Operations Agent** and try:
   - "Show me all stalled deals"
   - "Which deals have missing handoffs?"
   - "What is the team workload this week?" (also calls Teamwork Graph; verified live in Rovo on the demo site)
   - "How risky is REOOPS-1 and what should we do next?" (analysis; SAMPLE DATA plus Teamwork Graph if available)
   - "Where are the handoff bottlenecks?" (analysis)
   - "Show work linked to SCRUM-1" (Teamwork Graph, live)
   - "Create a follow-up task for REOOPS-1" (WRITE: Rovo shows what it will create and asks you to confirm; it then creates one Task labelled `dealhandoff`, default project SCRUM)
   - "Add a comment to SCRUM-1: ..." (WRITE: only after you confirm)

The Rovo live test ran on the Forge demo site, because Rovo is not available on Free-plan sites. Writes use the scopes `read:jira-work` and `write:jira-work` and happen only after explicit confirmation in Rovo.

The app reads by default; writes (create task, add comment) only after the user confirms in Rovo; it never accepts or closes deals or handoffs. It does not transition, edit or delete issues.

## Verified live

| Item | Result |
|---|---|
| Unit tests (`npm test`) | passing |
| Assigned-work query (Team Workload tab) | verified live on production (3.0.0) |
| Teams query (Team Workload tab) | accepted by Teamwork Graph |
| Linked-work query (issue panel) | verified live on production (3.0.0) |
| Rovo: get-stalled-deals, analyze-deal-risk, analyze-handoff-bottlenecks, get-team-workload, get-linked-work, create-follow-up-task, add-handoff-comment (writes only after the Rovo "Please review" card) | verified live on the Forge demo site (production 4.2.0, SAMPLE DATA) |
