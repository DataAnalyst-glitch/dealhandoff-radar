# Decisions

1. **Teamwork Graph is the core integration.** The earlier version passed an object to `requestTeamworkGraph`, used an invented query, declared no scopes and silently fell back to sample data. It now uses the documented call shape (query string, variables), curated root fields, and shows errors instead of sample data.
2. **Scopes: minimal, read-only.** Added `read:graph:issue:jira`, `read:graph:user:atlassian`, `read:graph:team:atlassian` (the product-wide `read:graph:jira` is being retired). Removed `write:jira-work`, `read:jira-user`, `storage:app` and `read:jira-work` (none were used).
3. **TWG runs as the current user** (`api.asUser()`); apps cannot call it as the app. Results respect the user's permissions.
4. **Rovo actions are plain functions** `(payload, context)` with their own function keys, not `@forge/resolver` (Rovo sends no `functionKey`). The user is `context.principal.accountId`.
5. **Read-only by design.** All actions use `actionVerb: GET`. `create-followup-task` is a draft; humans create issues.
6. **Sample data is labelled** `SAMPLE DATA` in every response and UI block.
7. **Custom UI kept.** The project guidelines say UI Kit only, but the Control Center and panel were already Custom UI. Rewriting them was out of scope for this change; revisit if required.
8. **Versions.** Production install is app major version 2. Git's "v3.6.0" was only a commit label and was never deployed to production. The development environment is now at 4.0.0.
9. **Preview API.** Teamwork Graph is a Forge Preview API; Atlassian advises using test organizations. The dev install is on a real site, so keep to non-sensitive data.
10. **Teamwork Graph scopes and why.** `read:graph:issue:jira` (read Jira work items: the assigned-work and linked-work queries), `read:graph:user:atlassian` (the user node both queries start from, and team membership) and `read:graph:team:atlassian` (read team objects in the teams query). Each object type read needs its own scope. A missing scope can silently return empty lists, so the UI notes that empty can mean no data or a scope not granted.
11. **Production status.** These scopes have been deployed and upgraded on the development environment only. Production (still on major version 2) needs a deploy, and then an admin must consent to the new scopes with `forge install --upgrade`. Not done; waiting for an explicit "deploy".
12. **What is verified.** On the development site (4.2.0), `atlassianUserAssignedJiraWorkItems` returned the user's two assigned issues. The linked-work query (`jiraWorkItemHierarchy`) also returned live data in the issue panel (4.3.0). The teams query returned an empty list (test user in no team), and the Rovo agent is not yet verified live.
