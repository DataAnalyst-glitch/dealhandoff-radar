# Video script (v5, about 4:12)

Built by `tools/video/build_video.py` from the slide list in that file (narration below is copied from it). Output: `DealHandoff_Radar_demo_v5.mp4`.

## Rules
- Only verified claims. Production 4.3.0 is live; Jira is the source of truth; Rovo was verified on 3 prompts (`docs/eval/rovo-v5.md`).
- **Write actions were not run live in this recording.** The agent only offers a follow-up task and waits for confirmation. Say so on screen and in the voice-over.
- Screens are real captures: the Control Center (3 tabs) and the Deal Intelligence panel from the development copy on the dealhandoff site; the installed app and the Rovo chat from the one-atlas-zugj production install. Text cards are plain text and never imitate the app.
- The "Load sample deals" empty state was not captured live (both sites already hold deals), so it is a plain text card. The demo site was loaded with the same code through `tools/seed-jira.mjs`, and the narration says so.
- No "SAMPLE DATA" text anywhere. The sample issues' own description says "This is a fictional sample deal ... It is not real data."
- No IDs, emails or tokens on screen. The AI-voice disclosure is on the first and last slide.
- Known wording slip in the third Rovo answer (it lists a pending-handoff deal among the stalled ones; see `docs/eval/rovo-v5.md`). The narration does not read any counts from it.

## Shot list and narration
**0:00  Problem.** Text card: A deal rarely fails in one big moment.
> A real estate deal rarely fails in one big moment. It slips in the gap between teams. Sales sends a handoff, legal never accepts it, the closing date passes, and nobody notices until the client calls. DealHandoff Radar is a Jira app that makes that gap visible.

**0:18  Problem.** Text card: Reads by default. Writes only after you confirm.
> It reads by default. It writes only after you confirm. And it never accepts or closes a deal or a handoff. People make every decision.

**0:27  Install.** Screen: Installed on a Jira Cloud site: Apps > Real Estate Operations Hub
> Install the app on a Jira Cloud site and accept the permissions. Then open Apps, Real Estate Operations Hub. A deal is just a Jira issue labelled deal, and a handoff is an issue labelled handoff, so there is nothing to import. This is our Forge demo site, running the production version.

**0:46  Install.** Text card: No deals yet? Load sample deals.
> On a site with no deals, the Control Center offers a Load sample deals button. You pick a project and confirm, and the app creates about eighteen fictional deals, handoffs and blockers as ordinary Jira issues. Running it again creates nothing new. We loaded this demo site with the same code, using our seed script.

**1:06  Control Center.** Screen: Control Center: Stalled Deals, read live from Jira
> This is the Control Center. Everything here is read live from Jira, as the signed-in user, and the green badge says so. The Stalled Deals tab lists open deals with no update for seven days, or whose closing date has passed. Each one shows why, who owns it, its handoff status, and a suggested next step.

**1:26  Control Center.** Screen: Control Center: Pending Handoffs, with blockers
> Pending Handoffs lists handoff issues still waiting to be accepted, with the deal they belong to, any blocker, such as these buyer documents, and what to do next.

**1:36  Control Center.** Screen: Control Center: Team Workload from Teamwork Graph (live)
> Team Workload uses Teamwork Graph. This box is labelled Teamwork Graph, live. It is the Jira work assigned to the signed-in user, fetched through the Teamwork Graph A P I with read-only permissions. If a call fails, the label turns to error and shows the message. We never fall back to made-up data.

**1:56  Deal Intelligence.** Screen: Deal Intelligence panel on a deal issue
> Open any deal issue and the Deal Intelligence panel shows the same picture in context. This deal is stalled, its closing date passed six days ago, and it is blocked by another issue.

**2:08  Deal Intelligence.** Screen: Linked and blocking work, from Teamwork Graph (live)
> Further down, linked and blocking work comes from Teamwork Graph, again labelled live, and lists the blocking issue.

**2:16  Rovo.** Screen: Rovo chat, production 4.3.0: "Which deals are stalled right now and why?"
> Now the Real Estate Operations Agent, in Rovo chat on the production install. First question: which deals are stalled right now, and why? It answers from live Jira data, with the closing date reason, the owner and the handoff status for each deal, and a recommended next step.

**2:34  Rovo.** Screen: Rovo chat: risk analysis with linked work from Teamwork Graph
> Second: analyze the risk for one deal, and show its linked or blocking work from Teamwork Graph. The agent returns a high risk level, with the reasons: the closing date passed, an open blocker, and a handoff still waiting. It lists the linked work from Teamwork Graph. Then it offers to create a follow-up task, and waits for you. In this recording we did not confirm it, so no write was run.

**2:59  Rovo.** Screen: Rovo chat: "Where are our handoff bottlenecks?"
> Third: where are our handoff bottlenecks? The agent shows which owner and which stage hold the most stalled or pending handoffs, and flags a deal that has no owner.

**3:10  Humans decide.** Text card: Humans decide.
> Humans decide. The agent has seven actions that only read or analyze, and two that write: create one follow-up task, or add one comment. Rovo asks you to confirm before either one runs, and the app never accepts, moves or closes a deal or a handoff. We tested the write actions live on an earlier version. In this recording, none were run.

**3:34  Humans decide.** Text card: Atlassian products used, and why
> Four Atlassian products do the work. Jira is the system of record: deals and handoffs are plain issues. Rovo is the conversation layer, with a custom agent. Teamwork Graph supplies assigned work and linked work for the signed-in user, read-only. And Forge hosts it all, running as the user, with no external calls and no storage.

**3:55  Impact.** Text card: Make the handoff gap visible.
> The impact is simple. Missed handoffs become visible early, and a follow-up takes one confirmation instead of a hunt for context. We make no claim about time or money saved.

**4:07  Impact.** Text card: DealHandoff Radar
> DealHandoff Radar. See the gap, then let a human close it.

## Rebuild
```
pip install edge-tts pillow   # ffmpeg must be on PATH
python tools/video/build_video.py
```
Captures live in `tools/video/shots` (not committed: they show a real Jira account).
