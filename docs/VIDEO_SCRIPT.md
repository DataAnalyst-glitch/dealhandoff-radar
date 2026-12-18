# Video script (v8, 4:41)

Public video (v7, 4:35, before the Teamwork Graph chapter): https://youtu.be/HzvtavNgt1I. v8 (4:41) adds a dedicated Teamwork Graph chapter; it is built but not uploaded yet. Captions: `docs/demo.srt` now matches v8.

Built by `tools/video/build_video.py` from the slide list in that file (the narration below is copied from it). Output: `DealHandoff_Radar_demo_v8.mp4`. Subtitles: `docs/demo.srt`.

## Look
- Brand gradient (teal, blue, violet), white outlined titles, yellow accent, product pills (Jira orange, Rovo pink, Teamwork Graph green), as on the YouTube thumbnail.
- Opening: a real Control Center capture with red boxes on the stalled deals and the hook "3 deals went cold. Nobody noticed.", then the title card.
- **No burned-in captions.** The voice-over is subtitled by `docs/demo.srt` (upload it to YouTube), so YouTube's own captions never overlap ours. The chapter bar is at the top. Nothing of ours is drawn in the bottom 170 px.

## Rules
- Only verified claims. Production 4.5.0 is live (v7 shows the dev copy, 5.14.0, for the Control Center, and production for Rovo); Jira is the source of truth; Rovo first two answers were verified on production 4.3.0 (`docs/eval/rovo-v5.md`); the third (team bottlenecks, a tie) was asked live on production 4.5.0 for v7. No time or money numbers.
- **Write actions were not run live in this recording.** The agent only offers a follow-up task and waits for confirmation; the voice-over says so.
- Screens are real captures: Control Center and Deal Intelligence from the development copy on the dealhandoff site (the hook screen shows 3 stalled deals there); the installed app and the Rovo chat from the one-atlas-zugj production install. Text cards are plain text and never imitate the app.
- The "Load sample deals" empty state was not captured live (both sites already hold deals), so it is a text card. The demo site was loaded with the same code through `tools/seed-jira.mjs`, and the narration says so.
- No "SAMPLE DATA" text anywhere. The sample issues' own description says "This is a fictional sample deal ... It is not real data."
- The AI-voice disclosure is on the title card and the last card.
- v7: the old third Rovo answer (rovo3) was replaced by a live team-bottleneck answer. In it, the agent reports a tie across 10 teams because one owner belongs to all of them; the narration says so and reads no counts beyond what is on screen. Capacity is called "a suggestion only"; it is not a reassignment.
- v7 screens are cropped to the app area so the text is readable; the bottom 170 px stay empty even at the end of the slow zoom (checked on frames).

## Chapters (v8, paste into the YouTube description)
```
0:00 Problem
0:31 Install
0:55 Control Center
1:53 Teamwork Graph
2:26 Deal Intelligence
2:46 Rovo
3:48 Humans decide
4:24 Impact
```
Total 4:41 (281.8 s). The Teamwork Graph chapter is 33.3 s.

## Shot list and narration
**0:00  Problem.** Hook: real Control Center capture with red boxes
> Three deals went cold. Nobody noticed.

**0:03  Problem.** Title card
> DealHandoff Radar. A Jira app that makes the handoff gap visible.

**0:09  Problem.** Text card: A deal rarely fails in one big moment.
> A real estate deal rarely fails in one big moment. It slips in the gap between teams: a handoff nobody accepts, a closing date that passes, and nobody notices until the client calls.

**0:22  Problem.** Text card: Reads by default. Writes only after you confirm.
> It reads by default, writes only after you confirm, and never accepts or closes a deal or a handoff. People decide.

**0:31  Install.** Real screen: prod_cc
> Install the app on a Jira Cloud site. A deal is just a Jira issue labelled deal, and a handoff is one labelled handoff, so there is nothing to import. This is our demo site.

**0:42  Install.** Text card: No deals yet? Load sample deals.
> On an empty site, Load sample deals creates about eighteen fictional issues in a project you pick, after you confirm. Running it again creates nothing new. We seeded this demo site with the same code.

**0:55  Control Center.** Real screen: cc_teams
> This is the Control Center, and its headline tab is Team Bottleneck. These deals are fictional samples. Deals and handoffs are read live from Jira, and Teamwork Graph supplies the teams and their members. The app groups stalled deals and pending handoffs by team. Here Listing Ops holds the most, two stalled deals and two pending handoffs, so it is highlighted, and the banner lists the open linked work behind them.

**1:21  Control Center.** Real screen: cc_stalled_teams
> On the Stalled Deals tab, each deal says why it is stalled. These chips are linked work from Teamwork Graph: here, buyer documents still pending, and here, a stamp duty calculation. And a read-only line shows who has capacity: a teammate in the same team with the fewest open items. It is a suggestion only. Nothing is reassigned. A person decides.

**1:44  Control Center.** Real screen: cc_pending_teams
> Pending Handoffs lists handoff issues still waiting to be accepted, with the deal they belong to, any blocker, and what to do next.

**1:53  Teamwork Graph.** Real screen: cc_teams (Teamwork Graph (live) label highlighted)
> Teamwork Graph supplies the teams and their members. The tab says so: Teamwork Graph, live.

**2:00  Teamwork Graph.** Drawn flow scene: Jira deals and handoffs -> Teamwork Graph (4 read-only calls, one-line purposes) -> Control Center + Rovo; banner: runs as the signed-in user, read-only graph scopes, no external calls, no storage
> Jira gives the deals. Then four read-only Teamwork Graph calls: a user's teams, a team's members, linked or blocking work, and open items per person. They run as the signed-in user, with read-only graph scopes, no external calls and no storage.

**2:17  Teamwork Graph.** Drawn outputs scene with real crops: team grouping, why-stalled chip, capacity line (read-only suggestion)
> The output: team grouping, why-stalled chips, and a read-only suggestion of who has capacity. Rovo uses the same data.

**2:26  Deal Intelligence.** Real screen: panel_top
> Open any deal issue and the Deal Intelligence panel shows the same picture in context. This deal is stalled, its closing date passed six days ago, and it is blocked by another issue.

**2:38  Deal Intelligence.** Real screen: panel_twg
> Further down, linked and blocking work comes from Teamwork Graph, again labelled live, and lists the blocking issue.

**2:46  Rovo.** Real screen: rovo1
> Now the Real Estate Operations Agent, in Rovo chat on the production install. First question: which deals are stalled right now, and why? It answers from live Jira data, with the closing date reason, the owner and the handoff status for each deal, and a recommended next step.

**3:04  Rovo.** Real screen: rovo2
> Second: analyze the risk for one deal, and show its linked or blocking work from Teamwork Graph. The agent returns a high risk level, with the reasons: the closing date passed, an open blocker, and a handoff still waiting. It lists the linked work from Teamwork Graph. Then it offers to create a follow-up task, and waits for you. In this recording we did not confirm it, so no write was run.

**3:29  Rovo.** Real screen: rovo_tie, caption "Teamwork Graph (live) + Jira (live): analyze-handoff-bottlenecks, asked on production 4.5.0"
> Third: where are the handoff bottlenecks by team? The answer comes from Jira and Teamwork Graph, both labelled live. In this demo site one owner belongs to ten teams, so the agent says plainly that there is no single bottleneck team, a tie, and then names the blockers on the two shared stalled deals.

**3:48  Humans decide.** Text card: Humans decide.
> Humans decide. Seven actions only read or analyze. Two write, one follow-up task or one comment, and Rovo asks you to confirm first. The app never accepts, moves or closes a deal or a handoff. In this recording, no write was run.

**4:06  Humans decide.** Text card: Atlassian products used, and why
> Four Atlassian products do the work. Jira is the system of record. Rovo is the conversation layer, with a custom agent. Teamwork Graph supplies assigned work, linked work, teams and members, read-only. And Forge runs it all as the user, with no external calls and no storage.

**4:24  Impact.** Text card: Make the handoff gap visible.
> The impact is simple. Missed handoffs become visible early, and a follow-up takes one confirmation instead of a hunt for context. We make no claim about time or money saved.

**4:36  Impact.** Title card
> DealHandoff Radar. See the gap, then let a human close it.

## Rebuild
```
pip install edge-tts pillow numpy   # ffmpeg must be on PATH
python tools/video/build_video.py              # video + docs/demo.srt
python tools/video/build_video.py --srt-only   # only rewrite the subtitles
```
Captures live in `tools/video/shots` (not committed: they show a real Jira account).
