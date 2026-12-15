# Devpost text: DealHandoff Radar

Demo video: https://youtu.be/_VbN7mEWnM4

Category: Apps for Specialized Industries. Bonus: Best Teamwork Graph.
Everything below is limited to what is implemented. Anything not yet verified live is stated as such.

## Inspiration
Brokerage deals pass between teams (sales, documentation, legal, closing). Handoffs get sent and never accepted, and deals stall without anyone noticing.

## What it does
A Jira app: a Control Center (Stalled Deals, Pending Handoffs, Team Workload), a Deal Intelligence issue panel, and a Rovo agent with 9 actions covering read, analysis (deal risk, handoff bottlenecks) and write. Sample deals are fictional and labelled SAMPLE DATA. Teamwork Graph data is labelled "Teamwork Graph (live)" when the call succeeds, or "Teamwork Graph (error)" when it fails. It reads by default; writes (create task, add comment) only after the user confirms in Rovo; never accepts or closes deals or handoffs. Humans decide.

## Why it matters
A fictional example, using the app's SAMPLE DATA: deal REOOPS-1 (Plot 42, Whitefield) has sat in Legal Verification for 7 days. Its handoff to legal was sent but never accepted, and KYC documents are still missing. Nobody is told, so nobody follows up. DealHandoff Radar puts that deal at the top of the stalled list, shows the pending handoff and its blockers, scores the risk with the reasons listed, and suggests the next step. With the user's confirmation in Rovo it can then create a follow-up Jira task or add a comment. People still decide everything. This is an illustration, not a measurement: we make no claim about time or money saved.

## How we built it
Atlassian Forge (Custom UI for the two views, resolvers, Rovo agent and actions) on Jira Cloud. Teamwork Graph is called with `api.asUser().requestTeamworkGraph` and three read-only graph scopes, plus `read:jira-work` and `write:jira-work` for the two confirmed writes (create one Task, add one comment, both as the user). Unit tests use the Node test runner.

## How we use Teamwork Graph
Calls run as the signed-in user (`api.asUser().requestTeamworkGraph`). Scopes: `read:graph:issue:jira`, `read:graph:user:atlassian`, `read:graph:team:atlassian`.

**Verified live (first on the development site, then on the production install, app version 3.0.0):** the query `dealhandoff_assignedWork` calls the curated field `atlassianUserAssignedJiraWorkItems(userId: $userId, first: 25)` and selects `... on JiraWorkItem { id key summary status { name } }`. After two Jira issues were assigned to the test user, the Team Workload tab, in a box labelled "Teamwork Graph (live)", listed:

- `SCRUM-1: Task 1 [To Do]`
- `SCRUM-2: Task 2 [In Progress]`

**Also verified live (development site, then production 3.0.0):** the query `dealhandoff_linkedWork` calls `jiraWorkItemHierarchy` (originally with `kinds: [BLOCKS, BLOCKED_BY, LINKED]`, now unfiltered). On the issue `SCRUM-1`, the Deal Intelligence panel's "Linked and blocking work" box, badged "Teamwork Graph (live)", listed:

- `SCRUM-2: Task 2 [In Progress]`

**Limitations (stated plainly):**
- The teams query (`dealhandoff_userTeams`, field `atlassianUserInTeams`) was accepted but returned an empty list on the test site because the test user belongs to no team, so it is NOT verified with data.
- Verified live in Rovo on the Forge demo site (production 4.2.0, SAMPLE DATA, a DHT test space): get-stalled-deals, analyze-deal-risk, analyze-handoff-bottlenecks, get-team-workload, get-linked-work (DHT-1 blocked by DHT-2, Teamwork Graph live), and create-follow-up-task and add-handoff-comment, each only after the Rovo "Please review" confirmation card.
- Not verified live in Rovo: get-pending-handoffs, get-deal-status, and the teams query (the test user is in no team). Not on the Atlassian Marketplace.
- Rovo is not available on Free-plan sites, so the live test used the Forge demo site.
- Writes use the scopes `read:jira-work` and `write:jira-work` and happen only after explicit confirmation in Rovo.

Other queries in `src/lib/twg.js`:
- `dealhandoff_userTeams`: `atlassianUserInTeams(userId: $userId, first: 25)` selecting `... on AtlassianTeam { id displayName }`.
- `dealhandoff_linkedWork`: `jiraWorkItemHierarchy(id: $workItemAri, first: 25)` (no `kinds` filter after the demo-site failure; the earlier filtered form was verified live, then failed on another site) selecting the same work item fields.

## Challenges
Teamwork Graph is a Preview API with per-object-type scopes where a missing scope can silently return empty lists, so the UI shows errors and an explicit note that empty can mean "no data or scope not granted". Rovo actions need plain `(payload, context)` handlers rather than a resolver.

## Accomplishments
Honest data labelling (SAMPLE DATA vs live), an agent that reads by default and writes only after the user confirms, two extra scopes for exactly two write actions, and unit tests for helpers and every action handler.

## What we learned
Teamwork Graph calls only run as the user, scopes are per object type, and schema field names must be checked against the live API.

## What's next
Replace sample deals with deals read from Jira issues, extend Teamwork Graph use to teams linked to a project, and move the views to UI Kit.

## Testing instructions
Follow `docs/JUDGE_GUIDE.md`. Install on a Jira Cloud site, assign a Jira issue to yourself, open Apps > Real Estate Operations Hub > Team Workload and look for it in the "Teamwork Graph (live)" box. Then open any issue, click the app icon next to "+" in the issue header and choose Deal Intelligence to see linked/blocking work from Teamwork Graph. Rovo: see the verified-live list under Limitations; Rovo is not available on Free-plan sites, so the live test used the Forge demo site.
