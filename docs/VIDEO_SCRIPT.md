# Video script (v6, 4:17)

Public video: https://youtu.be/AVgYhLar7-Y (4:17). Captions: `docs/demo.srt`.

Built by `tools/video/build_video.py` from the slide list in that file (the narration below is copied from it). Output: `DealHandoff_Radar_demo_v6.mp4`. Subtitles: `docs/demo.srt`.

## Look
- Brand gradient (teal, blue, violet), white outlined titles, yellow accent, product pills (Jira orange, Rovo pink, Teamwork Graph green), as on the YouTube thumbnail.
- Opening: a real Control Center capture with red boxes on the stalled deals and the hook "3 deals went cold. Nobody noticed.", then the title card.
- **No burned-in captions.** The voice-over is subtitled by `docs/demo.srt` (upload it to YouTube), so YouTube's own captions never overlap ours. The chapter bar is at the top. Nothing of ours is drawn in the bottom 170 px.

## Rules
- Only verified claims. Production 4.3.0 is live; Jira is the source of truth; Rovo was verified on 3 prompts (`docs/eval/rovo-v5.md`). No time or money numbers.
- **Write actions were not run live in this recording.** The agent only offers a follow-up task and waits for confirmation; the voice-over says so.
- Screens are real captures: Control Center and Deal Intelligence from the development copy on the dealhandoff site (the hook screen shows 3 stalled deals there); the installed app and the Rovo chat from the one-atlas-zugj production install. Text cards are plain text and never imitate the app.
- The "Load sample deals" empty state was not captured live (both sites already hold deals), so it is a text card. The demo site was loaded with the same code through `tools/seed-jira.mjs`, and the narration says so.
- No "SAMPLE DATA" text anywhere. The sample issues' own description says "This is a fictional sample deal ... It is not real data."
- The AI-voice disclosure is on the title card and the last card.
- Known wording slip in the third Rovo answer (it lists a pending-handoff deal among the stalled ones; see `docs/eval/rovo-v5.md`). The narration reads no counts from it.

## Shot list and narration
**0:00  Problem.** Hook: real Control Center (3 stalled deals, red boxes) with the line "3 deals went cold. Nobody noticed."
> Three deals went cold. Nobody noticed.

**0:03  Problem.** Title card with Jira, Rovo and Teamwork Graph pills
> DealHandoff Radar. A Jira app that makes the handoff gap visible.

**0:09  Problem.** Text card: A deal rarely fails in one big moment.
> A real estate deal rarely fails in one big moment. It slips in the gap between teams. Sales sends a handoff, legal never accepts it, the closing date passes, and nobody notices until the client calls.

**0:23  Problem.** Text card: Reads by default. Writes only after you confirm.
> It reads by default. It writes only after you confirm. And it never accepts or closes a deal or a handoff. People make every decision.

**0:33  Install.** Real screen: prod_cc
> Install the app on a Jira Cloud site and accept the permissions. Then open Apps, Real Estate Operations Hub. A deal is just a Jira issue labelled deal, and a handoff is an issue labelled handoff, so there is nothing to import. This is our Forge demo site, running the production version.

**0:51  Install.** Text card: No deals yet? Load sample deals.
> On a site with no deals, the Control Center offers a Load sample deals button. You pick a project and confirm, and the app creates about eighteen fictional deals, handoffs and blockers as ordinary Jira issues. Running it again creates nothing new. We loaded this demo site with the same code, using our seed script.

**1:11  Control Center.** Real screen: cc_stalled
> This is the Control Center. Everything here is read live from Jira, as the signed-in user, and the green badge says so. The Stalled Deals tab lists open deals with no update for seven days, or whose closing date has passed. Each one shows why, who owns it, its handoff status, and a suggested next step.

**1:31  Control Center.** Real screen: cc_pending
> Pending Handoffs lists handoff issues still waiting to be accepted, with the deal they belong to, any blocker, such as these buyer documents, and what to do next.

**1:41  Control Center.** Real screen: cc_workload
> Team Workload uses Teamwork Graph. This box is labelled Teamwork Graph, live. It is the Jira work assigned to the signed-in user, fetched through the Teamwork Graph A P I with read-only permissions. If a call fails, the label turns to error and shows the message. We never fall back to made-up data.

**2:01  Deal Intelligence.** Real screen: panel_top
> Open any deal issue and the Deal Intelligence panel shows the same picture in context. This deal is stalled, its closing date passed six days ago, and it is blocked by another issue.

**2:13  Deal Intelligence.** Real screen: panel_twg
> Further down, linked and blocking work comes from Teamwork Graph, again labelled live, and lists the blocking issue.

**2:20  Rovo.** Real screen: rovo1
> Now the Real Estate Operations Agent, in Rovo chat on the production install. First question: which deals are stalled right now, and why? It answers from live Jira data, with the closing date reason, the owner and the handoff status for each deal, and a recommended next step.

**2:39  Rovo.** Real screen: rovo2
> Second: analyze the risk for one deal, and show its linked or blocking work from Teamwork Graph. The agent returns a high risk level, with the reasons: the closing date passed, an open blocker, and a handoff still waiting. It lists the linked work from Teamwork Graph. Then it offers to create a follow-up task, and waits for you. In this recording we did not confirm it, so no write was run.

**3:03  Rovo.** Real screen: rovo3
> Third: where are our handoff bottlenecks? The agent shows which owner and which stage hold the most stalled or pending handoffs, and flags a deal that has no owner.

**3:15  Humans decide.** Text card: Humans decide.
> Humans decide. The agent has seven actions that only read or analyze, and two that write: create one follow-up task, or add one comment. Rovo asks you to confirm before either one runs, and the app never accepts, moves or closes a deal or a handoff. We tested the write actions live on an earlier version. In this recording, none were run.

**3:38  Humans decide.** Text card: Atlassian products used, and why
> Four Atlassian products do the work. Jira is the system of record: deals and handoffs are plain issues. Rovo is the conversation layer, with a custom agent. Teamwork Graph supplies assigned work and linked work for the signed-in user, read-only. And Forge hosts it all, running as the user, with no external calls and no storage.

**4:00  Impact.** Text card: Make the handoff gap visible.
> The impact is simple. Missed handoffs become visible early, and a follow-up takes one confirmation instead of a hunt for context. We make no claim about time or money saved.

**4:11  Impact.** Title card with Jira, Rovo and Teamwork Graph pills
> DealHandoff Radar. See the gap, then let a human close it.

## Rebuild
```
pip install edge-tts pillow numpy   # ffmpeg must be on PATH
python tools/video/build_video.py              # video + docs/demo.srt
python tools/video/build_video.py --srt-only   # only rewrite the subtitles
```
Captures live in `tools/video/shots` (not committed: they show a real Jira account).
