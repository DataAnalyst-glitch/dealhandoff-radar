# Devpost text: DealHandoff Radar

Category: Apps for Specialized Industries. Bonus: Best Teamwork Graph.
Everything below is limited to what is implemented. Items marked PENDING must be checked live before submitting.

## Inspiration
Brokerage deals pass between teams (sales, documentation, legal, closing). Handoffs get sent and never accepted, and deals stall without anyone noticing.

## What it does
A read-only Jira app: a Control Center (Stalled Deals, Pending Handoffs, Team Workload), a Deal Intelligence issue panel, and a Rovo agent with 5 read-only actions. Sample deals are fictional and labelled SAMPLE DATA. Teamwork Graph data is labelled "Teamwork Graph (live)". Humans decide; the app never changes or closes deals or handoffs.

## How we built it
Atlassian Forge (Custom UI for the two views, resolvers, Rovo agent and actions) on Jira Cloud. Teamwork Graph is called with `api.asUser().requestTeamworkGraph` and three read-only graph scopes. Unit tests use the Node test runner.

## How we use Teamwork Graph
Calls run as the signed-in user. Queries (from `src/lib/twg.js`):

- `atlassianUserInTeams(userId: $userId, first: 25)` selecting `... on AtlassianTeam { id displayName }`: the user's teams.
- `atlassianUserAssignedJiraWorkItems(userId: $userId, first: 25)` selecting `... on JiraWorkItem { id title status { name } }`: the user's assigned work.
- `jiraWorkItemHierarchy(id: $workItemAri, kinds: [BLOCKS, BLOCKED_BY, LINKED], first: 25)` selecting the same work item fields: linked and blocking work for the issue in the panel.

Scopes: `read:graph:issue:jira`, `read:graph:user:atlassian`, `read:graph:team:atlassian`.

What it returned on our dev site: **PENDING. Fill in from the live check** (sanitized, no names or ids). Do not publish this section until it is completed.

## Challenges
Teamwork Graph is a Preview API with per-object-type scopes where a missing scope can silently return empty lists, so the UI shows errors and an explicit note that empty can mean "no data or scope not granted". Rovo actions need plain `(payload, context)` handlers rather than a resolver.

## Accomplishments
Honest data labelling (SAMPLE DATA vs live), a read-only agent with draft-only follow-ups, minimal read-only scopes, and unit tests for helpers and every action handler.

## What we learned
Teamwork Graph calls only run as the user, scopes are per object type, and schema field names must be checked against the live API.

## What's next
Replace sample deals with deals read from Jira issues, extend Teamwork Graph use to teams linked to a project, and move the views to UI Kit.

## Testing instructions
Follow `docs/JUDGE_GUIDE.md`. Install on a Jira Cloud site, open Apps > Real Estate Operations Hub, then Team Workload for the live Teamwork Graph box, open an issue for the Deal Intelligence panel, and ask the Real Estate Operations Agent "What is the team workload this week?". Rovo behaviour is unit-tested only until confirmed in the Rovo UI.
