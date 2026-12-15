# Devpost text: DealHandoff Radar

Category: Apps for Specialized Industries. Bonus: Best Teamwork Graph.
Everything below is limited to what is implemented. Anything not yet verified live is stated as such.

## Inspiration
Brokerage deals pass between teams (sales, documentation, legal, closing). Handoffs get sent and never accepted, and deals stall without anyone noticing.

## What it does
A read-only Jira app: a Control Center (Stalled Deals, Pending Handoffs, Team Workload), a Deal Intelligence issue panel, and a Rovo agent with 5 read-only actions. Sample deals are fictional and labelled SAMPLE DATA. Teamwork Graph data is labelled "Teamwork Graph (live)" when the call succeeds, or "Teamwork Graph (error)" when it fails. Humans decide; the app never changes or closes deals or handoffs.

## How we built it
Atlassian Forge (Custom UI for the two views, resolvers, Rovo agent and actions) on Jira Cloud. Teamwork Graph is called with `api.asUser().requestTeamworkGraph` and three read-only graph scopes. Unit tests use the Node test runner.

## How we use Teamwork Graph
Calls run as the signed-in user (`api.asUser().requestTeamworkGraph`). Scopes: `read:graph:issue:jira`, `read:graph:user:atlassian`, `read:graph:team:atlassian`.

**Verified live (first on the development site, then on the production install, app version 3.0.0):** the query `dealhandoff_assignedWork` calls the curated field `atlassianUserAssignedJiraWorkItems(userId: $userId, first: 25)` and selects `... on JiraWorkItem { id key summary status { name } }`. After two Jira issues were assigned to the test user, the Team Workload tab, in a box labelled "Teamwork Graph (live)", listed:

- `SCRUM-1: Task 1 [To Do]`
- `SCRUM-2: Task 2 [In Progress]`

**Also verified live (development site, then production 3.0.0):** the query `dealhandoff_linkedWork` calls `jiraWorkItemHierarchy(id: $workItemAri, kinds: [BLOCKS, BLOCKED_BY, LINKED], first: 25)`. On the issue `SCRUM-1`, the Deal Intelligence panel's "Linked and blocking work" box, badged "Teamwork Graph (live)", listed:

- `SCRUM-2: Task 2 [In Progress]`

**Limitations (stated plainly):**
- The teams query (`dealhandoff_userTeams`, field `atlassianUserInTeams`) was accepted but returned an empty list on the test site because the test user belongs to no team, so it is NOT verified with data.
- The Rovo agent has NOT yet been verified live (unit-tested only).

Other queries in `src/lib/twg.js`:
- `dealhandoff_userTeams`: `atlassianUserInTeams(userId: $userId, first: 25)` selecting `... on AtlassianTeam { id displayName }`.
- `dealhandoff_linkedWork`: `jiraWorkItemHierarchy(id: $workItemAri, kinds: [BLOCKS, BLOCKED_BY, LINKED], first: 25)` selecting the same work item fields.

## Challenges
Teamwork Graph is a Preview API with per-object-type scopes where a missing scope can silently return empty lists, so the UI shows errors and an explicit note that empty can mean "no data or scope not granted". Rovo actions need plain `(payload, context)` handlers rather than a resolver.

## Accomplishments
Honest data labelling (SAMPLE DATA vs live), a read-only agent with draft-only follow-ups, minimal read-only scopes, and unit tests for helpers and every action handler.

## What we learned
Teamwork Graph calls only run as the user, scopes are per object type, and schema field names must be checked against the live API.

## What's next
Replace sample deals with deals read from Jira issues, extend Teamwork Graph use to teams linked to a project, and move the views to UI Kit.

## Testing instructions
Follow `docs/JUDGE_GUIDE.md`. Install on a Jira Cloud site, assign a Jira issue to yourself, open Apps > Real Estate Operations Hub > Team Workload and look for it in the "Teamwork Graph (live)" box. Then open any issue, click the app icon next to "+" in the issue header and choose Deal Intelligence to see linked/blocking work from Teamwork Graph. Rovo behaviour is unit-tested only and not yet verified live.
