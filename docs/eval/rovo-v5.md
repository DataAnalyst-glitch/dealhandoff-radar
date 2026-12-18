# Rovo check: Real Estate Operations Agent, production 4.3.0

- **Where:** Rovo chat on the one-atlas-zugj Forge demo site (Jira only), production 4.3.0.
- **Data:** the fictional sample deals seeded in project DHT (8 deals, 7 handoffs), read live from Jira.
- **Run by:** Claude (desktop) in Rovo chat. Results below are as reported; nothing is invented.
- **Not tested live:** the write actions (`create-follow-up-task`, `add-handoff-comment`). In prompt 2 the agent only offered a follow-up task and asked for confirmation first. Writes were verified live earlier on production 4.2.0 only.

| # | Prompt | Result | Verdict |
|---|---|---|---|
| 1 | "Which deals are stalled right now and why?" | 3 stalled deals: DHT-11, DHT-6, DHT-10, each with the closing-date reason, owner, handoff status and next step. | PASS |
| 2 | "Analyze the risk for deal DHT-6 and show its linked or blocking work from Teamwork Graph." | HIGH, score 7. Factors: closing date passed 3 days ago, open blocker DHT-4, handoff awaiting acceptance. Teamwork Graph linked work: DHT-4 and DHT-15 (To Do). Offered a follow-up task, confirm-first. | PASS |
| 3 | "Where are our handoff bottlenecks?" | Owner SQLCOLLECTION (4 deals, 2 stalled, 3 pending, Teamwork Graph workload 10 items), stage In Progress, unassigned DHT-10. | PASS, with one wording issue (below) |

## Wording issue in prompt 3

The answer said "Stalled Deals: 3" but listed DHT-7, DHT-6, DHT-10 and DHT-11 (four deals).

**Finding: agent wording, not a code bug.** Checked against the live DHT data with the same code (`loadPortfolio` and `countHolds`):

| Deal | Status | Handoff | Owner |
|---|---|---|---|
| DHT-6 | STALLED (closing passed) | AWAITING_ACCEPTANCE | SQLCOLLECTION |
| DHT-10 | STALLED (closing passed) | AWAITING_ACCEPTANCE | unassigned |
| DHT-11 | STALLED (closing passed) | NO_HANDOFF | SQLCOLLECTION |
| DHT-7 | AT_RISK, not stalled | AWAITING_ACCEPTANCE | SQLCOLLECTION |
| DHT-12 | AT_RISK, not stalled | AWAITING_ACCEPTANCE | SQLCOLLECTION |

- The stalled count of 3 is correct, and DHT-7 is correctly not stalled.
- In the `analyze-handoff-bottlenecks` output, each owner's `deals` list holds every deal that is stalled OR has a pending handoff. For SQLCOLLECTION that is DHT-7, DHT-6, DHT-11, DHT-12, and DHT-10 for unassigned. The agent presented part of that mixed list as the stalled deals.
- No code change was made. A possible later improvement is to split the list into `stalledDeals` and `pendingHandoffDeals`, so the agent cannot mix them up.
