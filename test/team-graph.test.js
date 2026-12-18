import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  loadTeamGraph,
  buildTeamBottlenecks,
  suggestCapacity,
  loadLinkedWorkBatch,
  buildTeamInsights,
  mapLimit,
  MAX_USERS
} from '../src/lib/team-graph.js';
import { buildPortfolio } from '../src/lib/deals.js';
import { createActions } from '../src/lib/actions-core.js';
import { issue, isBlockedBy, relatesTo, NOW } from './support/jira-fixtures.js';

const CLOUD = '11111111-2222-3333-4444-555555555555';
const ok = (data) => ({ status: 200, ok: true, json: async () => ({ data }) });
const uid = (v) => v.userId.replace('ari:cloud:identity::user/', '');

// ---- A fake Teamwork Graph: two teams, three people, known workloads ----
const TEAM_A = { id: 'ari:cloud:identity::team/a', displayName: 'Buyer Services' };
const TEAM_B = { id: 'ari:cloud:identity::team/b', displayName: 'Listing Ops' };
const MEMBERS = {
  [TEAM_A.id]: [{ accountId: 'acc-Priya', name: 'Priya' }, { accountId: 'acc-Raj', name: 'Raj' }],
  [TEAM_B.id]: [{ accountId: 'acc-Anita', name: 'Anita' }]
};
const USER_TEAMS = { 'acc-Priya': [TEAM_A], 'acc-Raj': [TEAM_A], 'acc-Anita': [TEAM_B] };
const WORK = { 'acc-Priya': ['In Progress', 'To Do', 'To Do', 'Done'], 'acc-Raj': ['To Do'], 'acc-Anita': ['To Do', 'To Do'] };
const wi = (status, i) => ({ node: { __typename: 'JiraWorkItem', id: `w${i}`, key: `W-${i}`, summary: 's', status: { name: status } } });

function makeTwg({ failOn, hierarchy = {}, calls = [] } = {}) {
  const fn = async (query, v) => {
    calls.push({ query, v });
    if (failOn && query.includes(failOn)) return { status: 500, ok: false, json: async () => ({ errors: [{ message: 'boom' }] }) };
    if (query.includes('atlassianUserInTeams')) {
      const teams = USER_TEAMS[uid(v)] || [];
      return ok({ atlassianUserInTeams: { edges: teams.map((t) => ({ node: { __typename: 'AtlassianTeam', ...t } })), pageInfo: { hasNextPage: false } } });
    }
    if (query.includes('atlassianTeamMembers')) {
      return ok({ atlassianTeamMembers: { edges: (MEMBERS[v.teamAri] || []).map((m) => ({ node: { __typename: 'AtlassianUser', ...m } })), pageInfo: { hasNextPage: false } } });
    }
    if (query.includes('atlassianUserAssignedJiraWorkItems')) {
      return ok({ atlassianUserAssignedJiraWorkItems: { edges: (WORK[uid(v)] || []).map(wi), pageInfo: { hasNextPage: false } } });
    }
    if (query.includes('jiraWorkItemHierarchy')) {
      const id = v.workItemAri.split('/')[1];
      const items = hierarchy[id] || [];
      return ok({ jiraWorkItemHierarchy: { edges: items.map((n) => ({ node: { __typename: 'JiraWorkItem', id: `x${n.key}`, ...n, status: { name: n.status } } })), pageInfo: { hasNextPage: false } } });
    }
    throw new Error('unexpected query');
  };
  fn.calls = calls;
  return fn;
}

// ---- Jira portfolio: Priya (team A) has 1 stalled deal + blocker, Anita (team B) 1 stalled deal, Zed has no team ----
const d1 = issue('DH-1', 'Plot 42', { category: 'indeterminate', assignee: 'Priya', due: '2026-12-10', links: [isBlockedBy('DH-9', 'new', 'KYC pending')] });
const d2 = issue('DH-2', 'Villa 7', { category: 'indeterminate', assignee: 'Anita', due: '2026-12-01' });
const d3 = issue('DH-3', 'Flat 3', { category: 'indeterminate', assignee: 'Anita', due: '2026-12-02' });
const d4 = issue('DH-4', 'Shop 4', { category: 'indeterminate', assignee: 'Zed', due: '2026-12-03' });
const d5 = issue('DH-5', 'Plot 5', { category: 'indeterminate', due: '2027-06-01' }); // unassigned, not stalled
const h1 = issue('DH-11', 'Handoff A', { category: 'new', assignee: 'Raj', labels: ['handoff'], links: [relatesTo('DH-1')] });
const h2 = issue('DH-12', 'Handoff B', { category: 'new', labels: ['handoff'], links: [relatesTo('DH-2')] }); // unassigned -> falls back to the deal owner (Anita)
const portfolio = () => buildPortfolio([d1, d2, d3, d4, d5], [h1, h2], NOW);

test('mapLimit keeps order and never exceeds the concurrency limit', async () => {
  let running = 0, peak = 0;
  const out = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
    running++; peak = Math.max(peak, running);
    await new Promise((r) => setTimeout(r, 1));
    running--; return n * 2;
  });
  assert.deepEqual(out, [2, 4, 6, 8, 10, 12, 14]);
  assert.ok(peak <= 3);
});

test('loadTeamGraph reads teams, members and open work, each user and team once', async () => {
  const twg = makeTwg();
  const g = await loadTeamGraph(twg, ['acc-Priya', 'acc-Priya', 'acc-Anita', null]);
  assert.equal(g.status, 'OK');
  assert.equal(g.dataLabel, 'Teamwork Graph (live)');
  assert.deepEqual(g.teams.map((t) => t.name), ['Buyer Services', 'Listing Ops']);
  assert.deepEqual(g.membersByTeam[TEAM_A.id].map((m) => m.name), ['Priya', 'Raj']);
  assert.equal(g.workByUser['acc-Priya'].open, 3, 'the Done item is not open work');
  assert.equal(g.workByUser['acc-Raj'].open, 1, 'teammates are read too, for capacity');
  const teamCalls = twg.calls.filter((c) => c.query.includes('atlassianUserInTeams'));
  assert.equal(teamCalls.length, 2, 'duplicate owners are queried once');
  assert.equal(twg.calls.filter((c) => c.query.includes('atlassianTeamMembers')).length, 2);
});

test('loadTeamGraph caps the number of users it queries', async () => {
  const twg = makeTwg();
  const ids = Array.from({ length: 40 }, (_, i) => `acc-u${i}`);
  const g = await loadTeamGraph(twg, ids);
  assert.equal(g.capped, true);
  assert.equal(twg.calls.filter((c) => c.query.includes('atlassianUserInTeams')).length, MAX_USERS);
  assert.ok(twg.calls.filter((c) => c.query.includes('atlassianUserAssignedJiraWorkItems')).length <= MAX_USERS);
});

test('loadTeamGraph labels a failing graph call (error) and keeps the rest', async () => {
  const g = await loadTeamGraph(makeTwg({ failOn: 'atlassianTeamMembers' }), ['acc-Priya']);
  assert.equal(g.status, 'ERROR');
  assert.equal(g.dataLabel, 'Teamwork Graph (error)');
  assert.match(g.errors[0].what, /members of Buyer Services/);
  assert.deepEqual(g.teamsByUser['acc-Priya'].map((t) => t.name), ['Buyer Services']);
});

test('team bottlenecks: counts stalled deals and pending handoffs per team and highlights one', async () => {
  const p = portfolio();
  const g = await loadTeamGraph(makeTwg(), p.deals.map((d) => d.assigneeId));
  const b = buildTeamBottlenecks(p, g);
  const a = b.teams.find((t) => t.name === 'Buyer Services');
  const l = b.teams.find((t) => t.name === 'Listing Ops');
  assert.deepEqual([a.stalled, a.pendingHandoffs, a.holds], [1, 1, 2]); // DH-1 + handoff DH-11 (Raj)
  assert.deepEqual([l.stalled, l.pendingHandoffs, l.holds], [2, 1, 3]); // DH-2, DH-3 + DH-12 via deal owner Anita
  assert.equal(b.bottleneckTeam, 'Listing Ops');
  assert.equal(l.isBottleneck, true);
  assert.equal(a.isBottleneck, false);
  assert.equal(b.teams[0].name, 'Listing Ops', 'worst team first');
  assert.equal(a.members.find((m) => m.name === 'Raj').openWork, 1);
  assert.equal(l.openDeals, 2);
});

test('team bottlenecks: people without a team and unassigned deals get an explicit group, never hidden', async () => {
  const p = portfolio();
  const g = await loadTeamGraph(makeTwg(), p.deals.map((d) => d.assigneeId));
  const b = buildTeamBottlenecks(p, g);
  assert.deepEqual(b.noTeam.owners, ['Unassigned', 'Zed']);
  assert.equal(b.noTeam.stalled, 1); // DH-4
  assert.equal(b.noTeam.openDeals, 2); // DH-4 and DH-5
});

test('team bottlenecks: no stalled work means no highlighted team', async () => {
  const p = buildPortfolio([issue('DH-1', 'x', { category: 'indeterminate', assignee: 'Priya', due: '2027-06-01' })], [], NOW);
  const g = await loadTeamGraph(makeTwg(), ['acc-Priya']);
  const b = buildTeamBottlenecks(p, g);
  assert.equal(b.bottleneckTeam, null);
  assert.ok(b.teams.every((t) => !t.isBottleneck));
});

test('capacity: suggests the least-loaded teammate, read-only, and explains every miss', async () => {
  const p = portfolio();
  const g = await loadTeamGraph(makeTwg(), p.deals.map((d) => d.assigneeId));
  const dealOf = (k) => p.deals.find((d) => d.key === k);
  const cap = suggestCapacity(dealOf('DH-1'), g); // Priya (3 open) -> Raj (1 open)
  assert.equal(cap.status, 'OK');
  assert.equal(cap.suggestion.name, 'Raj');
  assert.equal(cap.suggestion.openWork, 1);
  assert.equal(cap.ownerOpenWork, 3);
  assert.equal(cap.readOnly, true);
  const alone = suggestCapacity(dealOf('DH-2'), g); // Anita is the only member of Listing Ops
  assert.equal(alone.status, 'NONE');
  assert.match(alone.reason, /no other member in Listing Ops/);
  assert.match(suggestCapacity(dealOf('DH-4'), g).reason, /not in any Teamwork Graph team/);
  assert.match(suggestCapacity(dealOf('DH-5'), g).reason, /no owner/);
  const noGraph = await loadTeamGraph(makeTwg({ failOn: 'atlassianUserInTeams' }), ['acc-Priya']);
  assert.equal(suggestCapacity(dealOf('DH-1'), noGraph).status, 'UNAVAILABLE');
});

test('linked work batch: reads each stalled deal once, flags Jira blockers, hides handoffs and done state is kept', async () => {
  const p = portfolio();
  const stalled = p.deals.filter((d) => d.status === 'STALLED');
  const twg = makeTwg({ hierarchy: { 10001: [{ key: 'DH-9', summary: 'KYC pending', status: 'To Do' }, { key: 'DH-11', summary: 'Handoff A', status: 'To Do' }, { key: 'DH-20', summary: 'Old task', status: 'Done' }] } });
  const r = await loadLinkedWorkBatch(twg, CLOUD, stalled, p.handoffs.map((h) => h.key));
  assert.equal(twg.calls.length, stalled.length);
  assert.ok(twg.calls.every((c) => c.v.workItemAri.startsWith(`ari:cloud:jira:${CLOUD}:issue/`)));
  const items = r.byDeal['DH-1'].items;
  assert.deepEqual(items.map((i) => i.key), ['DH-9', 'DH-20'], 'the handoff is not listed as a blocker');
  assert.equal(items[0].blocker, true);
  assert.equal(items[1].done, true);
  assert.equal(r.byDeal['DH-2'].status, 'OK');
  assert.deepEqual(r.byDeal['DH-2'].items, [], 'a deal with nothing linked gets an empty list, not invented work');
});

test('linked work batch: caps the deals read and reports a failed call as an error', async () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ key: `DH-${i}`, id: String(i), blockers: [] }));
  const twg = makeTwg();
  const r = await loadLinkedWorkBatch(twg, CLOUD, many);
  assert.equal(twg.calls.length, 25);
  assert.equal(r.skipped, 5);
  const bad = await loadLinkedWorkBatch(makeTwg({ failOn: 'jiraWorkItemHierarchy' }), CLOUD, many.slice(0, 1));
  assert.equal(bad.byDeal['DH-0'].status, 'ERROR');
  const noId = await loadLinkedWorkBatch(makeTwg(), CLOUD, [{ key: 'DH-1', id: null }]);
  assert.equal(noId.byDeal['DH-1'].status, 'ERROR');
});

test('buildTeamInsights: bottleneck team, its blockers and capacity come from one graph picture', async () => {
  const p = portfolio();
  const twg = makeTwg({ hierarchy: { 10002: [{ key: 'DH-30', summary: 'Title search', status: 'In Progress' }] } });
  const i = await buildTeamInsights(twg, p, CLOUD);
  assert.equal(i.dataLabel, 'Teamwork Graph (live)');
  assert.equal(i.linkedWorkLabel, 'Teamwork Graph (live)');
  assert.equal(i.bottleneckTeam, 'Listing Ops');
  assert.deepEqual(i.bottleneckBlockers.map((b) => `${b.dealRef}:${b.key}`), ['DH-2:DH-30']);
  const s = i.stalledDeals.find((d) => d.dealRef === 'DH-1');
  assert.deepEqual(s.teams, ['Buyer Services']);
  assert.equal(s.capacity.suggestion.name, 'Raj');
  assert.equal(i.caps.users, 25);
});

test('buildTeamInsights without a site id: teams still work, linked work is an explicit error', async () => {
  const i = await buildTeamInsights(makeTwg(), portfolio(), null);
  assert.equal(i.dataLabel, 'Teamwork Graph (live)');
  assert.equal(i.linkedWorkLabel, 'Teamwork Graph (error)');
  assert.equal(i.bottleneckTeam, 'Listing Ops');
  assert.match(i.stalledDeals[0].linkedWork.error, /site id/);
});

// ---- Rovo: the two existing actions become team-aware (still 9 actions) ----
const ctx = { principal: { accountId: 'acc-Priya' }, cloudId: CLOUD };
const SEARCH = {};
function rovoActions(twg) {
  const jira = async (path, options = {}) => {
    const body = JSON.parse(options.body);
    if (body.jql.startsWith('labels = "deal"')) return { ok: true, status: 200, json: async () => ({ issues: [d1, d2, d3, d4, d5], isLast: true }) };
    return { ok: true, status: 200, json: async () => ({ issues: [h1, h2], isLast: true }) };
  };
  return createActions(twg, jira);
}

test('rovo analyze-handoff-bottlenecks names the bottleneck team and its blockers', async () => {
  const twg = makeTwg({ hierarchy: { 10002: [{ key: 'DH-30', summary: 'Title search', status: 'In Progress' }] } });
  const r = await rovoActions(twg).analyzeBottlenecks({}, ctx);
  assert.equal(r.teamInsights.bottleneckTeam, 'Listing Ops');
  assert.equal(r.teamInsights.bottleneckBlockers[0].key, 'DH-30');
  assert.equal(r.teamInsights.dataLabel, 'Teamwork Graph (live)');
  assert.equal(r.jiraDeals.dataLabel, 'Jira (live)', 'the existing Jira view is unchanged');
});

test('rovo get-team-workload adds the team view and keeps the existing parts', async () => {
  const r = await rovoActions(makeTwg()).getTeamWorkload({}, ctx);
  assert.ok(r.teamworkGraph && r.dealWorkload);
  assert.deepEqual(r.teamInsights.teams.map((t) => t.name), ['Listing Ops', 'Buyer Services']);
  assert.equal(r.teamInsights.noTeam.owners.includes('Zed'), true);
});

test('rovo team view reports a graph failure as (error) and a Jira failure without inventing teams', async () => {
  const bad = await rovoActions(makeTwg({ failOn: 'atlassianUserInTeams' })).analyzeBottlenecks({}, ctx);
  assert.equal(bad.teamInsights.dataLabel, 'Teamwork Graph (error)');
  const jiraDown = createActions(makeTwg(), async () => ({ ok: false, status: 500, json: async () => ({}) }));
  const r = await jiraDown.getTeamWorkload({}, ctx);
  assert.equal(r.teamInsights.status, 'ERROR');
  assert.equal(r.teamInsights.teams, undefined);
});

test('no new Rovo actions: the manifest still has exactly 9', async () => {
  const { readFileSync } = await import('node:fs');
  const m = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  assert.equal((m.match(/^\s+actionVerb:/gm) || []).length, 9);
});
