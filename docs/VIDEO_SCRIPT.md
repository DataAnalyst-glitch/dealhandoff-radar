# Video script (about 3:00)

Honest claims only. Say "SAMPLE DATA" whenever deals are on screen. Do not show IDs, emails or tokens.

**0:00–0:20 Problem.** "In a brokerage, a deal moves between sales, documentation, legal and closing. Handoffs get sent and never accepted, and deals stall. DealHandoff Radar is a Jira app that makes this visible. It reads by default, and writes only after you confirm. Humans make every decision."

**0:20–0:50 Control Center (SAMPLE DATA).** Open Apps > Real Estate Operations Hub. "These five deals are SAMPLE DATA: fictional deals, names and properties." Show the Stalled Deals tab (days stalled, handoff badge, next action), then the Pending Handoffs tab (blockers).

**0:50–1:35 Teamwork Graph, assigned work.** Open Team Workload. "This green box is labelled Teamwork Graph (live). It is real data, fetched as the signed-in user from the Teamwork Graph API: Jira work assigned to me." Show the assigned issues (for example SCRUM-1: Task 1 [To Do]). "Below is SAMPLE DATA, kept clearly separate." Mention: "The box also asks for my teams. On this test site the user is in no team, so that list is empty."

**1:35–2:25 Teamwork Graph, linked work in the issue.** Open an issue that another issue blocks. "Panels are hidden until opened: click the app icon next to the plus in the issue header and choose Deal Intelligence." Show "Linked and blocking work" with the Teamwork Graph (live) badge listing the blocking issue (for example SCRUM-2: Task 2 [In Progress]). "If a call fails, the badge turns to Teamwork Graph (error) and shows the error text. We never fall back to fake data."

**2:25–2:50 Rovo agent.** "The Real Estate Operations Agent has nine actions: five that read, two that analyse deal risk and handoff bottlenecks, and two that write: create a follow-up task and add a comment. Writes happen only after you confirm in Rovo, and the agent never accepts or closes deals or handoffs. These were tested live in Rovo on the Forge demo site; every write waited for the Rovo review card." (Say the data is SAMPLE DATA. Rovo is not available on Free-plan sites.)

**2:50–3:00 Close.** "Three read-only Teamwork Graph scopes plus Jira read and write work for two confirmed actions, no storage, no external calls. Humans decide. DealHandoff Radar."

## Pre-recording checklist
- Assign two issues to the demo user; make one issue block another.
- Open the panel once on the issue you will film.
- Do not claim teams data, get-pending-handoffs or get-deal-status in Rovo, Marketplace, or anything beyond the verified list.
