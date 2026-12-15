# Judge guide (one path)

All deals shown in the app are **SAMPLE DATA** (fictional). Items labelled **Teamwork Graph (live)** are real data for whoever is signed in.

1. **Install** the app on a Jira Cloud site and accept the requested permissions (read-only Teamwork Graph scopes).
2. Open **Apps > Real Estate Operations Hub** (the Control Center). Sample data loads automatically; there is no import step.
3. **Stalled Deals** tab: sample deals stalled 5+ days, each with a handoff badge and next action.
4. **Pending Handoffs** tab: sample handoffs that are SENT or AWAITING_ACCEPTANCE, with blockers.
5. **Team Workload** tab:
   - Top box, **Teamwork Graph (live)**: your teams and Jira work assigned to you. An empty list is possible if you have no teams or assigned work; an error is shown verbatim if the API refuses.
   - Below, **SAMPLE DATA**: deal counts per sample team.
6. **Issue panel**: open any Jira issue and find **Deal Intelligence**. For issues keyed `REOOPS-1` to `REOOPS-5` it shows the sample deal. For every issue it shows **Teamwork Graph (live)** linked/blocking work (create a link or "blocks" relation between two issues to see it).
7. **Rovo**: open the **Real Estate Operations Agent** and try:
   - "Show me all stalled deals"
   - "Which deals have missing handoffs?"
   - "What is the team workload this week?" (includes live Teamwork Graph data)
   - "Draft a follow-up task for REOOPS-1" (returns a draft only; nothing is created)

The app never edits, assigns or closes anything.

## Verification status

| Item | Status |
|---|---|
| Unit tests (`npm test`) | passing |
| Teamwork Graph calls on a live site | PENDING: to be confirmed by the developer |
| Issue panel on a live site | PENDING |
| Rovo agent/actions in the Rovo UI | unit-tested only |
