// ============================================================
// Team-aware insights built on Teamwork Graph (TWG).
//
// Jira tells us WHO owns each deal. Teamwork Graph tells us which TEAM each
// person belongs to, who else is in that team, how much work each person
// already has, and which work items are linked to a deal. Putting the two
// together answers questions Jira alone cannot:
//   - which team is the handoff bottleneck?
//   - what is linked to / blocking a stalled deal?
//   - who in the same team has the most capacity?
//
// Rules this file follows:
//   - everything is READ-ONLY (it never changes Jira);
//   - every call is capped (MAX_USERS people, MAX_TEAMS teams, MAX_LINKED_DEALS
//     deals) and run a few at a time (CONCURRENCY);
//   - a failed call is reported with the "(error)" label, never replaced by
//     made-up data, and a user without teams gets an explicit "no team" group;
//   - nothing is stored: each request builds its own in-memory cache, so the
//     same user/team is never queried twice within one request.
// ============================================================
import {
  USER_TEAMS_QUERY,
  TEAM_MEMBERS_QUERY,
  ASSIGNED_WORK_QUERY,
  LINKED_WORK_QUERY,
  TWG_LIVE_LABEL,
  TWG_ERROR_LABEL,
  buildUserAri,
  buildIssueAri,
  runTwgQuery,
  toTeams,
  toMembers,
  toWorkItems
} from './twg.js';

// Safety caps so a large site cannot trigger hundreds of graph calls.
export const MAX_USERS = 25;
export const MAX_TEAMS = 10;
export const MAX_LINKED_DEALS = 25;
// How many graph requests run at the same time.
const CONCURRENCY = 5;

const DONE_STATUS = /^(done|closed|resolved)$/i;
const isOpenItem = (item) => !DONE_STATUS.test(item.status);

// Runs `worker` over `items`, at most `limit` at a time, keeping result order.
export async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await worker(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return results;
}

// ------------------------------------------------------------
// 1. Teams, members and workload (graph reads)
// ------------------------------------------------------------

// Reads from Teamwork Graph, for the people who own the open deals/handoffs:
//   teams of each owner  -> members of each of those teams -> assigned work of
//   every person involved (owners first, then teammates, up to MAX_USERS).
// `weights` (optional) maps accountId -> { hold, open }: how many stalled deals +
// pending handoffs (`hold`) and open deals (`open`) that person has. It decides
// WHICH owners and teams survive a cap (people with stalled work first) and
// whether a cap truncated anything that matters. Without it every cut counts.
// Returns plain data; never throws.
export async function loadTeamGraph(requestTwg, ownerIds, weights = null) {
  const holdOf = (id) => weights?.[id]?.hold ?? 0;
  const rank = (id) => holdOf(id) * 1000 + (weights?.[id]?.open ?? 0);
  // True when losing this person could change what we report.
  const owners_matter = (id) => !weights || holdOf(id) > 0;
  const errors = [];
  const note = (what, result) => errors.push({ what, error: result.error, errors: result.errors });

  // Unique owners, capped.
  // People with the most stalled work come first, so a cap drops the least relevant.
  const owners = [...new Set(ownerIds.filter(Boolean))].sort((a, b) => rank(b) - rank(a));
  const ownerList = owners.slice(0, MAX_USERS);
  const cappedOwners = owners.slice(MAX_USERS).some(owners_matter);

  // Step 1: which teams is each owner in?
  const teamsByUser = {}; // accountId -> [{ id, name }]
  const teamResults = await mapLimit(ownerList, CONCURRENCY, (id) =>
    runTwgQuery(requestTwg, USER_TEAMS_QUERY, { userId: buildUserAri(id) }, 'atlassianUserInTeams')
  );
  ownerList.forEach((id, i) => {
    const r = teamResults[i];
    if (r.status === 'OK') teamsByUser[id] = toTeams(r.nodes);
    else note(`teams of ${id}`, r);
  });

  // Step 2: who is in those teams? (each distinct team is read once)
  const teamMap = new Map();
  for (const list of Object.values(teamsByUser)) for (const t of list) teamMap.set(t.id, t);
  // Teams of the people with stalled deals / pending handoffs come first.
  const teamRank = (t) => ownerList.filter((id) => (teamsByUser[id] || []).some((x) => x.id === t.id)).reduce((n, id) => n + rank(id), 0);
  const teamHolds = (t) => ownerList.some((id) => holdOf(id) > 0 && (teamsByUser[id] || []).some((x) => x.id === t.id));
  const allTeams = [...teamMap.values()].sort((a, b) => teamRank(b) - teamRank(a) || a.name.localeCompare(b.name));
  const teamList = allTeams.slice(0, MAX_TEAMS);
  const cappedTeams = allTeams.slice(MAX_TEAMS).some((t) => !weights || teamHolds(t));
  const memberResults = await mapLimit(teamList, CONCURRENCY, (t) =>
    runTwgQuery(requestTwg, TEAM_MEMBERS_QUERY, { teamAri: t.id }, 'atlassianTeamMembers')
  );
  const membersByTeam = {}; // teamId -> [{ accountId, name }]
  teamList.forEach((t, i) => {
    const r = memberResults[i];
    if (r.status === 'OK') membersByTeam[t.id] = toMembers(r.nodes);
    else note(`members of ${t.name}`, r);
  });

  // Step 3: assigned work for every person involved. Owners come first so a cap
  // never drops the people we are reporting on.
  const people = new Map(); // accountId -> name (name may be unknown for owners)
  for (const id of ownerList) people.set(id, null);
  for (const list of Object.values(membersByTeam)) for (const m of list) people.set(m.accountId, m.name);
  const peopleIds = [...people.keys()];
  const workIds = peopleIds.slice(0, MAX_USERS);
  // Dropped teammates only matter when they sit in a team that holds stalled work.
  const cappedPeople = peopleIds.slice(MAX_USERS).some(
    (id) => !weights || teamList.some((t) => teamHolds(t) && (membersByTeam[t.id] || []).some((m) => m.accountId === id))
  );
  const workResults = await mapLimit(workIds, CONCURRENCY, (id) =>
    runTwgQuery(requestTwg, ASSIGNED_WORK_QUERY, { userId: buildUserAri(id) }, 'atlassianUserAssignedJiraWorkItems')
  );
  const workByUser = {}; // accountId -> { open, total, hasMore }
  workIds.forEach((id, i) => {
    const r = workResults[i];
    if (r.status === 'OK') {
      const items = toWorkItems(r.nodes);
      workByUser[id] = { open: items.filter(isOpenItem).length, total: items.length, hasMore: r.hasMore };
    } else note(`assigned work of ${id}`, r);
  });

  const failed = errors.length > 0;
  return {
    status: failed ? 'ERROR' : 'OK',
    dataLabel: failed ? TWG_ERROR_LABEL : TWG_LIVE_LABEL,
    teamsByUser,
    teams: teamList,
    membersByTeam,
    names: Object.fromEntries([...people].filter(([, name]) => name)),
    workByUser,
    capped: cappedOwners || cappedTeams || cappedPeople,
    errors: errors.slice(0, 5),
    timestamp: new Date().toISOString()
  };
}

// ------------------------------------------------------------
// 2. Team bottlenecks (pure: Jira portfolio + graph data in, groups out)
// ------------------------------------------------------------

// A handoff is "pending" when it is awaiting acceptance and belongs to an open
// deal (or to no deal at all), the same rule the Pending Handoffs tab uses.
function pendingHandoffsOf(portfolio) {
  const dealsByKey = new Map(portfolio.deals.map((d) => [d.key, d]));
  return portfolio.handoffs
    .filter((h) => h.handoffStatus === 'AWAITING_ACCEPTANCE')
    .map((h) => ({ handoff: h, deal: h.refs.map((r) => dealsByKey.get(r)).find(Boolean) || null }))
    .filter((x) => x.deal || x.handoff.refs.length === 0);
}

// The person a pending handoff is waiting on: its assignee, else the deal owner.
const handoffOwnerId = ({ handoff, deal }) => handoff.assigneeId || deal?.assigneeId || null;

// Groups stalled deals and pending handoffs by Teamwork Graph team.
// A person in several teams counts in each of them (stated in `note`).
// People with no team are reported in `noTeam`, never hidden.
export function buildTeamBottlenecks(portfolio, graph) {
  const nameOf = (id) => graph.names[id] || null;
  const teamRows = graph.teams.map((t) => {
    const members = (graph.membersByTeam[t.id] || []).map((m) => ({
      accountId: m.accountId,
      name: m.name,
      openWork: graph.workByUser[m.accountId]?.open ?? null
    }));
    return { teamId: t.id, name: t.name, members, openDeals: 0, stalled: 0, pendingHandoffs: 0, dealKeys: [], handoffKeys: [] };
  });
  const rowsOf = (accountId) =>
    teamRows.filter((r) => r.members.some((m) => m.accountId === accountId) || (graph.teamsByUser[accountId] || []).some((t) => t.id === r.teamId));

  const noTeam = { owners: new Set(), openDeals: 0, stalled: 0, pendingHandoffs: 0, dealKeys: [], handoffKeys: [] };
  const place = (accountId, ownerName, apply) => {
    const rows = accountId ? rowsOf(accountId) : [];
    if (rows.length === 0) {
      noTeam.owners.add(accountId ? nameOf(accountId) || ownerName || 'Unknown user' : 'Unassigned');
      apply(noTeam);
    } else rows.forEach(apply);
  };

  for (const d of portfolio.deals) {
    place(d.assigneeId, d.assignee, (row) => {
      row.openDeals++;
      if (d.status === 'STALLED') {
        row.stalled++;
        row.dealKeys.push(d.key);
      }
    });
  }
  for (const p of pendingHandoffsOf(portfolio)) {
    place(handoffOwnerId(p), p.handoff.assignee || p.deal?.assignee, (row) => {
      row.pendingHandoffs++;
      row.handoffKeys.push(p.handoff.key);
    });
  }

  // Teams with no open deal and no pending handoff have nothing to show: hide them
  // (the count is reported so nothing disappears silently).
  const visible = teamRows.filter((r) => r.openDeals > 0 || r.pendingHandoffs > 0);
  const hiddenTeams = teamRows.length - visible.length;

  // Bottleneck = the team holding the most stalled deals + pending handoffs.
  // A single team is named ONLY when it strictly has the most. A tie (typical
  // when one owner belongs to several teams, so each team counts the same deals)
  // is reported as a tie, never resolved by picking one.
  const score = (r) => r.stalled + r.pendingHandoffs;
  const ranked = [...visible].sort((a, b) => score(b) - score(a) || b.stalled - a.stalled || a.name.localeCompare(b.name));
  const topScore = ranked.length ? score(ranked[0]) : 0;
  const leaders = topScore > 0 ? ranked.filter((r) => score(r) === topScore) : [];
  const single = leaders.length === 1 ? leaders[0] : null;
  const tied = leaders.length > 1 ? leaders : null;
  const itemsOf = (r) => [...r.dealKeys, ...r.handoffKeys].sort().join(',');
  const sameItems = tied ? tied.every((r) => itemsOf(r) === itemsOf(tied[0])) : false;
  const unique = (list) => [...new Set(list)];

  let bottleneck;
  if (single) {
    bottleneck = {
      kind: 'single',
      teams: [single.name],
      dealKeys: single.dealKeys,
      handoffKeys: single.handoffKeys,
      text: `Bottleneck team: ${single.name} holds the most stalled deals and pending handoffs (${single.stalled} stalled, ${single.pendingHandoffs} pending).`
    };
  } else if (tied) {
    bottleneck = {
      kind: 'tie',
      teams: tied.map((r) => r.name),
      dealKeys: unique(tied.flatMap((r) => r.dealKeys)),
      handoffKeys: unique(tied.flatMap((r) => r.handoffKeys)),
      text: sameItems
        ? `No single bottleneck: ${tied.length} teams share the same stalled deals (because the owner belongs to several teams).`
        : `No single bottleneck: ${tied.length} teams are tied with ${topScore} stalled deals and pending handoffs each.`
    };
  } else {
    bottleneck = { kind: 'none', teams: [], dealKeys: [], handoffKeys: [], text: 'No team holds stalled deals or pending handoffs right now.' };
  }

  const teams = ranked.map((r) => ({ ...r, holds: score(r), isBottleneck: r === single }));
  return {
    teams,
    hiddenTeams,
    bottleneck,
    bottleneckTeam: single ? single.name : null,
    tie: tied ? tied.map((r) => r.name) : null,
    noTeam: {
      owners: [...noTeam.owners].sort(),
      openDeals: noTeam.openDeals,
      stalled: noTeam.stalled,
      pendingHandoffs: noTeam.pendingHandoffs,
      dealKeys: noTeam.dealKeys,
      handoffKeys: noTeam.handoffKeys
    },
    note: 'A person in several teams is counted in each team. Deals and handoffs of people in no team are listed separately.'
  };
}

// ------------------------------------------------------------
// 3. Who has capacity (read-only suggestion)
// ------------------------------------------------------------

// The least-loaded teammate of the deal owner, by open Jira work assigned in
// Teamwork Graph. It is a suggestion only: nothing is reassigned. Every miss
// returns an explicit reason instead of a made-up name.
export function suggestCapacity(deal, graph) {
  if (!deal.assigneeId) return { status: 'NONE', reason: 'The deal has no owner, so there is no team to look in.' };
  const teams = graph.teamsByUser[deal.assigneeId];
  if (!teams) return { status: 'UNAVAILABLE', reason: 'The owner\'s teams could not be read from Teamwork Graph.' };
  if (teams.length === 0) return { status: 'NONE', reason: `${deal.assignee} is not in any Teamwork Graph team.` };
  const ownerLoad = graph.workByUser[deal.assigneeId]?.open ?? null;
  let best = null;
  let anyMate = false;
  for (const t of teams) {
    for (const m of graph.membersByTeam[t.id] || []) {
      if (m.accountId === deal.assigneeId) continue;
      anyMate = true;
      const load = graph.workByUser[m.accountId]?.open;
      if (typeof load !== 'number') continue;
      if (!best || load < best.openWork || (load === best.openWork && m.name.localeCompare(best.name) < 0)) {
        best = { name: m.name, accountId: m.accountId, openWork: load, team: t.name };
      }
    }
  }
  if (best) return { status: 'OK', suggestion: best, ownerOpenWork: ownerLoad, readOnly: true };
  return {
    status: 'NONE',
    reason: anyMate
      ? 'No teammate\'s workload could be read from Teamwork Graph.'
      : `${deal.assignee} has no other member in ${teams.map((t) => t.name).join(', ')}.`
  };
}

// ------------------------------------------------------------
// 4. Why is it stalled: linked work per deal (graph reads)
// ------------------------------------------------------------

// Reads the work linked to each given deal (blocked by / blocks / linked /
// parent / child) from Teamwork Graph, capped at MAX_LINKED_DEALS deals.
// `deals` need { key, id }. Items that are the deal itself or a known handoff
// are left out; done items are kept but flagged so the UI can grey them.
// A chip is a `blocker` when Jira says the deal is blocked by that item.
export async function loadLinkedWorkBatch(requestTwg, cloudId, deals, handoffKeys = []) {
  const out = {};
  const slice = deals.slice(0, MAX_LINKED_DEALS);
  const skipped = deals.length - slice.length;
  const skip = new Set(handoffKeys);
  await mapLimit(slice, CONCURRENCY, async (deal) => {
    const ari = buildIssueAri(cloudId, deal.id);
    if (!ari) {
      out[deal.key] = { status: 'ERROR', error: 'No site id or issue id to look the deal up in Teamwork Graph.' };
      return;
    }
    const r = await runTwgQuery(requestTwg, LINKED_WORK_QUERY, { workItemAri: ari }, 'jiraWorkItemHierarchy');
    if (r.status !== 'OK') {
      out[deal.key] = { status: 'ERROR', error: r.error, errors: r.errors };
      return;
    }
    const jiraBlockers = new Set((deal.blockers || []).map((b) => b.key));
    const items = toWorkItems(r.nodes)
      .filter((i) => i.key !== deal.key && !skip.has(i.key))
      .map((i) => ({ key: i.key, title: i.title, stage: i.status, done: DONE_STATUS.test(i.status), blocker: jiraBlockers.has(i.key) }));
    out[deal.key] = { status: 'OK', items, hasMore: r.hasMore };
  });
  return { byDeal: out, skipped };
}

// ------------------------------------------------------------
// 5. Everything together (used by the Control Center and by Rovo)
// ------------------------------------------------------------

// Builds the full team picture for a loaded Jira portfolio.
// `cloudId` may be null (Rovo does not always send it); then only the linked
// work part reports an error and the team part still works.
export async function buildTeamInsights(requestTwg, portfolio, cloudId) {
  const stalledDeals = portfolio.deals.filter((d) => d.status === 'STALLED');
  const pending = pendingHandoffsOf(portfolio);
  const ownerIds = [
    ...portfolio.deals.map((d) => d.assigneeId),
    ...pending.map(handoffOwnerId)
  ];
  // How much stalled work each person holds: decides what survives a cap.
  const weights = {};
  const weigh = (id, field) => {
    if (!id) return;
    weights[id] = weights[id] || { hold: 0, open: 0 };
    weights[id][field]++;
  };
  for (const d of portfolio.deals) {
    weigh(d.assigneeId, 'open');
    if (d.status === 'STALLED') weigh(d.assigneeId, 'hold');
  }
  for (const p of pending) weigh(handoffOwnerId(p), 'hold');
  const [graph, linked] = await Promise.all([
    loadTeamGraph(requestTwg, ownerIds, weights),
    cloudId
      ? loadLinkedWorkBatch(requestTwg, cloudId, stalledDeals, portfolio.handoffs.map((h) => h.key))
      : Promise.resolve({ byDeal: null, skipped: 0 })
  ]);
  const groups = buildTeamBottlenecks(portfolio, graph);
  const linkedLabel =
    !linked.byDeal || Object.values(linked.byDeal).some((v) => v.status !== 'OK') ? TWG_ERROR_LABEL : TWG_LIVE_LABEL;

  const stalled = stalledDeals.map((d) => {
    const ownerTeams = (d.assigneeId && graph.teamsByUser[d.assigneeId]) || [];
    return {
      dealRef: d.key,
      title: d.title,
      owner: d.assignee || 'UNASSIGNED',
      teams: ownerTeams.map((t) => t.name),
      linkedWork: linked.byDeal
        ? linked.byDeal[d.key] || { status: 'ERROR', error: 'Not read: more than the safety cap of deals.' }
        : { status: 'ERROR', error: 'Could not determine the Jira site id for Teamwork Graph.' },
      capacity: suggestCapacity(d, graph)
    };
  });

  // Open linked work behind the bottleneck's stalled deals. For a tie the shared
  // deals are listed ONCE (not per team): deals are de-duplicated by key.
  const bottleneckBlockers = [];
  const seen = new Set();
  for (const s of stalled.filter((x) => groups.bottleneck.dealKeys.includes(x.dealRef))) {
    if (s.linkedWork.status !== 'OK') continue;
    for (const i of s.linkedWork.items.filter((x) => !x.done)) {
      const id = `${s.dealRef}:${i.key}`;
      if (seen.has(id)) continue;
      seen.add(id);
      bottleneckBlockers.push({ dealRef: s.dealRef, key: i.key, title: i.title, stage: i.stage, blocker: i.blocker });
    }
  }

  return {
    dataLabel: graph.dataLabel,
    status: graph.status,
    linkedWorkLabel: linkedLabel,
    errors: graph.errors,
    capped: graph.capped,
    linkedSkipped: linked.skipped,
    caps: { users: MAX_USERS, teams: MAX_TEAMS, linkedDeals: MAX_LINKED_DEALS },
    ...groups,
    bottleneckBlockers,
    stalledDeals: stalled,
    timestamp: graph.timestamp
  };
}
