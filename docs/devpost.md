# Devpost text: DealHandoff Radar

Demo video: https://youtu.be/4P7cZSgqyAc (4:42, with captions provided: docs/demo.srt). It shows the live Control Center and its four tabs (Team Bottleneck first), a Teamwork Graph chapter, the Deal Intelligence panel, the install and Load sample deals step, and the Rovo agent answering three questions, then humans decide, the Atlassian products used, and the impact. No write action is run in it.

Category: Apps for Specialized Industries. Bonus: Best Teamwork Graph.
Version: production 4.5.0, development 5.14.0. 94 unit tests.
Everything below describes what is implemented; what is verified live is stated where it is claimed.

## Inspiration
Brokerage deals pass between teams (sales, documentation, legal, closing). Handoffs get sent and never accepted, and deals stall without anyone noticing.

## What it does
A Jira app: a Control Center (Team Bottleneck, Stalled Deals, Pending Handoffs, Team Workload), a Deal Intelligence issue panel, and a Rovo agent with 9 actions covering read, analysis (deal risk, handoff bottlenecks) and write. Deals and handoffs are read live from Jira (labelled "Jira (live)"); on an empty site a "Load sample deals" button creates fictional sample issues. Teamwork Graph data is labelled "Teamwork Graph (live)" when the call succeeds, or "Teamwork Graph (error)" when it fails. It reads by default; writes (create task, add comment) only after the user confirms in Rovo; never accepts or closes deals or handoffs. Humans decide.

## Why it matters (impact)
A brokerage deal rarely fails in one big moment. It slips in small gaps: Sales marks a buyer ready, Documentation waits for a file nobody knows is missing, Legal never accepts the handoff, and the closing date moves. In a team of a dozen people running many deals at once, nobody sees the quiet one until the client calls.

Example (fictional sample data): a handoff to Legal is sent on Monday and never accepted. By Thursday the deal has no owner action, the workload view shows Legal already overloaded, and the closing slips a week. DealHandoff Radar surfaces this on day one: the Stalled Deals view lists it, Team Workload shows who is overloaded, and the Rovo agent explains the bottleneck and proposes a follow-up task. A human confirms before anything is written.

Who it helps: brokerage coordinators and team leads who today track handoffs across chats and spreadsheets. What changes: missed handoffs become visible early, and a follow-up takes one confirmation instead of hunting for context. We make no claim about measured time or revenue saved; the sample deals are fictional.

## How we built it
Atlassian Forge (Custom UI for the two views, resolvers, Rovo agent and actions) on Jira Cloud. Teamwork Graph is called with `api.asUser().requestTeamworkGraph` and three read-only graph scopes, plus `read:jira-work` and `write:jira-work` for the two confirmed writes (create one Task, add one comment, both as the user). Unit tests use the Node test runner.

## How we use Teamwork Graph
Calls run as the signed-in user (`api.asUser().requestTeamworkGraph`). Scopes: `read:graph:issue:jira`, `read:graph:user:atlassian`, `read:graph:team:atlassian`.

**Verified live (first on the development site, then on the production install, app version 3.0.0):** the query `dealhandoff_assignedWork` calls the curated field `atlassianUserAssignedJiraWorkItems(userId: $userId, first: 25)` and selects `... on JiraWorkItem { id key summary status { name } }`. After two Jira issues were assigned to the test user, the Team Workload tab, in a box labelled "Teamwork Graph (live)", listed:

- `SCRUM-1: Task 1 [To Do]`
- `SCRUM-2: Task 2 [In Progress]`

**Also verified live (development site, then production 3.0.0):** the query `dealhandoff_linkedWork` calls `jiraWorkItemHierarchy` (originally with `kinds: [BLOCKS, BLOCKED_BY, LINKED]`, now unfiltered). On the issue `SCRUM-1`, the Deal Intelligence panel's "Linked and blocking work" box, badged "Teamwork Graph (live)", listed:

- `SCRUM-2: Task 2 [In Progress]`

**Teams (production 4.5.0, development 5.14.0).** The Team Bottleneck tab groups stalled deals and pending handoffs by Teamwork Graph team and names a single bottleneck team only when it strictly has the most; on a tie it says "No single bottleneck" and lists the shared stalled deals and blockers once, and teams with nothing to show are hidden: `atlassianUserInTeams` gives each deal owner's teams and `atlassianTeamMembers` the members. Each stalled deal shows a blocker or linked-work chip from `jiraWorkItemHierarchy` and a read-only "who has capacity" suggestion from `atlassianUserAssignedJiraWorkItems` (the teammate with the fewest open assigned items). Without these calls the tab has nothing to show: teams, members and linked work exist only in Teamwork Graph. Read-only, no storage, no egress, no new scopes, 9 Rovo actions unchanged, 94 unit tests. Verified live on the development site (teams Buyer Services and Listing Ops: bottleneck team, blocker chips and a capacity suggestion) and on the production demo site, where one owner belongs to 10+ teams, the tab showed the "No single bottleneck" tie message instead of naming one team. Rovo team answers verified live on production 4.5.0 (analyze-handoff-bottlenecks, one question); get-team-workload unit-tested (both actions now return `teamInsights`): on production 4.5.0 the answer to "Where are the handoff bottlenecks by team?" was a tie across 10 teams with shared stalled deals DHT-6 and DHT-11 and blockers DHT-4 and DHT-3. The views need at least one Atlassian team on the site and show an explicit empty state otherwise.

**Rovo, earlier check** on the Forge demo site (production 4.2.0, old built-in sample data): get-stalled-deals, analyze-deal-risk, analyze-handoff-bottlenecks, get-team-workload, get-linked-work (DHT-1 blocked by DHT-2, Teamwork Graph live), and create-follow-up-task and add-handoff-comment, each only after the Rovo "Please review" confirmation card. Rovo is not available on Free-plan sites, so it was tested on the Forge demo site. On the Jira-backed build, verified in Rovo chat on production 4.3.0 (3 prompts; see docs/eval/rovo-v5.md); write actions not run live on 4.3.0.

Writes use the scopes `read:jira-work` and `write:jira-work` and happen only after explicit confirmation in Rovo.

Other queries in `src/lib/twg.js`:
- `dealhandoff_userTeams`: `atlassianUserInTeams(userId: $userId, first: 25)` selecting `... on AtlassianTeam { id displayName }`.
- `dealhandoff_linkedWork`: `jiraWorkItemHierarchy(id: $workItemAri, first: 25)` (no `kinds` filter after the demo-site failure; the earlier filtered form was verified live, then failed on another site) selecting the same work item fields.

## Challenges
Teamwork Graph is a Preview API with per-object-type scopes where a missing scope can silently return empty lists, so the UI shows errors and an explicit note that empty can mean "no data or scope not granted". Rovo actions need plain `(payload, context)` handlers rather than a resolver.

## Accomplishments
Clear data labelling (SAMPLE DATA vs live), an agent that reads by default and writes only after the user confirms, two extra scopes for exactly two write actions, and unit tests for helpers and every action handler.

## What we learned
Teamwork Graph calls only run as the user, scopes are per object type, and schema field names must be checked against the live API.

## What's next
Extend Teamwork Graph use to teams linked to a project, and move the views to UI Kit.

## Testing instructions
Follow `docs/JUDGE_GUIDE.md`. For the team views, first create an Atlassian team in Atlassian Administration and add an assignee of the deal issues to it (a second member shows the capacity suggestion), then open Settings (gear icon) > Marketplace apps > Real Estate Operations Hub > Team Bottleneck. Install on a Jira Cloud site, assign a Jira issue to yourself, open Settings (gear icon) > Marketplace apps > Real Estate Operations Hub > Team Workload and look for it in the "Teamwork Graph (live)" box. Then open any issue, click the app icon next to "+" in the issue header and choose Deal Intelligence to see linked/blocking work from Teamwork Graph. On a site with no deals, click "Load sample deals" in the Control Center first. Rovo: see the Rovo note under "How we use Teamwork Graph"; Rovo is not available on Free-plan sites.
