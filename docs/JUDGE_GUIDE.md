# Judge guide (one path)

All deals shown in the app are **SAMPLE DATA** (fictional). Items labelled **Teamwork Graph (live)** are real data for whoever is signed in.

1. **Install** the app on a Jira Cloud site and accept the requested permissions (read-only Teamwork Graph scopes).
2. Open **Apps > Real Estate Operations Hub** (the Control Center). Sample data loads automatically; there is no import step.
3. **Stalled Deals** tab: sample deals stalled 5+ days, each with a handoff badge and next action.
4. **Pending Handoffs** tab: sample handoffs that are SENT or AWAITING_ACCEPTANCE, with blockers.
5. **Team Workload** tab:
   - First, in Jira, **assign one or two issues to yourself** (the live box lists work assigned to you).
   - Top box, **Teamwork Graph (live)**: Jira work assigned to you, e.g. `SCRUM-1: Task 1 [To Do]`. This was verified on the development site. If a call fails the box is labelled **Teamwork Graph (error)** and shows the error text.
   - The same box also lists your teams. This query is accepted but was only seen returning an empty list (the test user had no team), so you will see data there only if you belong to an Atlassian team.
   - Below, **SAMPLE DATA**: deal counts per sample team.
6. **Issue panel**: open any Jira issue, click the **app icon next to "+" in the issue header** (the Apps menu) and choose **Deal Intelligence**. Panels are hidden until opened. For issues keyed `REOOPS-1` to `REOOPS-5` it shows the sample deal. For every issue it also has a "Linked and blocking work" box from Teamwork Graph, e.g. `SCRUM-2: Task 2 [In Progress]` on an issue that `SCRUM-2` blocks. This was verified on the development site. If a call fails the badge reads **Teamwork Graph (error)** with the error text. To see it, link two issues first (for example, make one block the other).
7. **Rovo**: open the **Real Estate Operations Agent** and try:
   - "Show me all stalled deals"
   - "Which deals have missing handoffs?"
   - "What is the team workload this week?" (also calls Teamwork Graph; not yet verified live)
   - "Draft a follow-up task for REOOPS-1" (returns a draft only; nothing is created)

The app never edits, assigns or closes anything.

## Verification status

| Item | Status |
|---|---|
| Unit tests (`npm test`) | passing |
| Assigned-work query on a live site (Team Workload tab) | verified live on the development site (4.2.0) |
| Teams query | accepted; returned no data (test user in no team); not verified with data |
| Linked-work query (issue panel) | verified live on the development site (4.3.0) |
| Rovo agent/actions in the Rovo UI | unit-tested only |
