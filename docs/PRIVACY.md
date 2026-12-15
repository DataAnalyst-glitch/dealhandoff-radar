# Privacy

*DealHandoff Radar, last updated 2026-12-16.*

DealHandoff Radar is a read-only Forge app for Jira Cloud, built for the Codegeist 2026 hackathon.

- **No personal data is stored.** The app declares no storage and keeps no database, files or logs of its own beyond Atlassian's standard Forge runtime logs.
- **No external services.** The app declares no egress, so it does not send data outside Atlassian.
- **Teamwork Graph reads.** To show your assigned work and linked work, the app reads Atlassian Teamwork Graph **as the signed-in user** with three read-only scopes (`read:graph:issue:jira`, `read:graph:user:atlassian`, `read:graph:team:atlassian`). Results are filtered by that user's own permissions, shown on screen and not saved by the app.
- **Sample data is fictional.** Deals, names, teams and properties labelled `SAMPLE DATA` are invented and are not about real people.
- **Read-only.** The app does not create, edit, assign or close Jira issues, deals or handoffs.
- **Rovo.** If you use the Rovo agent, your conversation is handled by Atlassian's Rovo platform under Atlassian's own terms and privacy policy.

Questions or requests: open an issue at https://github.com/DataAnalyst-glitch/dealhandoff-radar/issues (please do not post personal data or secrets).
