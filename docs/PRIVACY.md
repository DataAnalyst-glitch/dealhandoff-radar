# Privacy

*DealHandoff Radar, last updated 2026-12-16.*

DealHandoff Radar is a Forge app for Jira Cloud that reads by default and writes only after you confirm, built for the Codegeist 2026 hackathon.

- **No personal data is stored.** The app declares no storage and keeps no database, files or logs of its own beyond Atlassian's standard Forge runtime logs.
- **No external services.** The app declares no egress, so it does not send data outside Atlassian.
- **Teamwork Graph reads.** To show your assigned work and linked work, the app reads Atlassian Teamwork Graph **as the signed-in user** with three read-only scopes (`read:graph:issue:jira`, `read:graph:user:atlassian`, `read:graph:team:atlassian`). Results are filtered by that user's own permissions, shown on screen and not saved by the app.
- **Sample data is fictional.** Deals are Jira issues labelled `deal` or `handoff`; fictional sample deals are created only when you click Load sample deals, and they are invented and not about real people.
- **Jira reads and writes.** With `read:jira-work` the app looks up an issue's id. With `write:jira-work` it can create one Jira Task or add one comment, **only after you confirm in Rovo**, and as you (Jira applies your own permissions). The text of a created task or comment is stored in Jira as normal Jira content; the app keeps no copy.
- **Never accepts or closes.** The app does not transition, edit existing fields of, delete, assign or close Jira issues, deals or handoffs.
- **Rovo.** If you use the Rovo agent, your conversation is handled by Atlassian's Rovo platform under Atlassian's own terms and privacy policy.

Questions or requests: open an issue at https://github.com/DataAnalyst-glitch/dealhandoff-radar/issues (please do not post personal data or secrets).
