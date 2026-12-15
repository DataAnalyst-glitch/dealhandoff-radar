import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getStalledDeals, getPendingHandoffs, getSampleTeamWorkload,
  getDealStatus, SAMPLE_LABEL
} from '../src/lib/sample-data.js';
import {
  buildUserAri, buildIssueAri, extractNodes, runTwgQuery,
  fetchMyWorkload, fetchLinkedWork, toWorkItems, toTeams
} from '../src/lib/twg.js';

// A fake fetch-style response, like the one api.asUser().requestTeamworkGraph returns.
const fakeResponse = (body, status = 200) => ({
  status, ok: status >= 200 && status < 300, json: async () => body
});

test('sample responses are always labelled SAMPLE DATA', () => {
  for (const r of [getStalledDeals(5), getPendingHandoffs(), getSampleTeamWorkload(), getDealStatus('REOOPS-1')]) {
    assert.equal(r.dataLabel, SAMPLE_LABEL);
  }
});

test('getStalledDeals honours the day threshold and defaults to 7', () => {
  assert.equal(getStalledDeals().threshold, 7);
  assert.deepEqual(getStalledDeals(7).deals.map((d) => d.dealRef), ['REOOPS-1', 'REOOPS-4']);
  assert.equal(getStalledDeals('abc').threshold, 7);
});

test('getPendingHandoffs returns only SENT / AWAITING_ACCEPTANCE and filters by stage', () => {
  assert.equal(getPendingHandoffs().pendingCount, 2);
  assert.equal(getPendingHandoffs('legal').pendingCount, 1);
});

test('getDealStatus finds deals case-insensitively and reports unknown ones', () => {
  assert.equal(getDealStatus('reoops-3').stage, 'Site Visit');
  assert.equal(getDealStatus('NOPE-1').status, 'NOT_FOUND');
});

test('ARI builders', () => {
  assert.equal(buildUserAri('abc'), 'ari:cloud:identity::user/abc');
  assert.equal(buildUserAri(undefined), null);
  assert.equal(buildIssueAri('site-1', '10001'), 'ari:cloud:jira:site-1:issue/10001');
  assert.equal(buildIssueAri('site-1'), null);
});

test('extractNodes tolerates missing data', () => {
  assert.deepEqual(extractNodes(null, 'x'), []);
  assert.deepEqual(extractNodes({ x: { edges: [{ node: { a: 1 } }, null] } }, 'x'), [{ a: 1 }]);
});

test('runTwgQuery surfaces GraphQL errors instead of faking data', async () => {
  const r = await runTwgQuery(async () => fakeResponse({ errors: [{ message: 'boom', path: ['a'] }] }), 'q', {}, 'a');
  assert.equal(r.status, 'ERROR');
  assert.equal(r.errors[0].message, 'boom');
});

test('runTwgQuery surfaces thrown errors and HTTP failures', async () => {
  const thrown = await runTwgQuery(async () => { throw new Error('offline'); }, 'q', {}, 'a');
  assert.match(thrown.error, /offline/);
  const http = await runTwgQuery(async () => fakeResponse({}, 403), 'q', {}, 'a');
  assert.equal(http.httpStatus, 403);
  assert.equal(http.status, 'ERROR');
});

test('fetchMyWorkload maps teams and work items and passes the user ARI', async () => {
  const seen = [];
  const request = async (query, variables) => {
    seen.push(variables.userId);
    return query.includes('atlassianUserInTeams')
      ? fakeResponse({ data: { atlassianUserInTeams: { edges: [{ node: { __typename: 'AtlassianTeam', id: 't1', displayName: 'Legal' } }] } } })
      : fakeResponse({ data: { atlassianUserAssignedJiraWorkItems: { edges: [{ node: { __typename: 'JiraWorkItem', id: 'w1', key: 'K-1', summary: 'Do it', status: { name: 'To Do' } } }] } } });
  };
  const r = await fetchMyWorkload(request, 'acc-1');
  assert.equal(r.status, 'OK');
  assert.equal(r.dataLabel, 'Teamwork Graph (live)');
  assert.deepEqual(r.teams.items, [{ id: 't1', name: 'Legal' }]);
  assert.equal(r.assignedWork.items[0].status, 'To Do');
  assert.equal(r.assignedWork.items[0].title, 'Do it');
  assert.equal(r.assignedWork.items[0].key, 'K-1');
  assert.deepEqual(seen, ['ari:cloud:identity::user/acc-1', 'ari:cloud:identity::user/acc-1']);
});

test('fetchMyWorkload reports ERROR when one query fails (no silent fallback)', async () => {
  const r = await fetchMyWorkload(async () => fakeResponse({ errors: [{ message: 'nope' }] }), 'acc-1');
  assert.equal(r.status, 'ERROR');
  assert.equal(r.teams.status, 'ERROR');
  assert.equal(r.dataLabel, 'Teamwork Graph (error)', 'a failed call is never labelled live');
});

test('fetchMyWorkload and fetchLinkedWork refuse missing context', async () => {
  assert.equal((await fetchMyWorkload(async () => {}, undefined)).status, 'ERROR');
  assert.equal((await fetchLinkedWork(async () => {}, 'c', undefined)).status, 'ERROR');
});

test('toWorkItems / toTeams drop unexpected node types', () => {
  assert.deepEqual(toWorkItems([{ __typename: 'Other' }]), []);
  assert.deepEqual(toTeams([{ __typename: 'Other' }]), []);
});

test('every TWG query has a valid operation name and only documented JiraWorkItem fields', async () => {
  const { ASSIGNED_WORK_QUERY, USER_TEAMS_QUERY, LINKED_WORK_QUERY } = await import('../src/lib/twg.js');
  for (const q of [ASSIGNED_WORK_QUERY, USER_TEAMS_QUERY, LINKED_WORK_QUERY]) {
    // shape: query <company>_<operation>, company >= 3 chars, operation >= 4 chars, <= 100 total
    const m = q.match(/query\s+([A-Za-z0-9]{3,})_([A-Za-z0-9]{4,})\s*\(/);
    assert.ok(m && m[0].length <= 100, `bad operation name in: ${q.slice(0, 60)}`);
    assert.ok(!/\btitle\b/.test(q), 'JiraWorkItem has no `title` field');
  }
  assert.match(ASSIGNED_WORK_QUERY, /key summary status/);
});

test('linked-work query has no multi-value `kinds` filter (it failed live with "In evaluation not implemented yet")', async () => {
  const { LINKED_WORK_QUERY } = await import('../src/lib/twg.js');
  assert.ok(!/kinds\s*:/.test(LINKED_WORK_QUERY), 'no kinds filter');
  assert.match(LINKED_WORK_QUERY, /jiraWorkItemHierarchy\(id: \$workItemAri, first: 25\)/);
});
