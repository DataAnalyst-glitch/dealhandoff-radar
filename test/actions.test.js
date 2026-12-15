import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createActions } from '../src/lib/actions-core.js';

const ok = (body) => ({ status: 200, ok: true, json: async () => body });
// Fake TWG client returning one team and one work item.
const fakeTwg = async (query) =>
  query.includes('atlassianUserInTeams')
    ? ok({ data: { atlassianUserInTeams: { edges: [{ node: { __typename: 'AtlassianTeam', id: 't', displayName: 'Sales' } }] } } })
    : ok({ data: { atlassianUserAssignedJiraWorkItems: { edges: [] } } });

const actions = createActions(fakeTwg);
const ctx = { principal: { accountId: 'acc-1' } };

test('every action is a (payload, context) function that works without functionKey', async () => {
  for (const [name, fn] of Object.entries(actions)) {
    assert.equal(typeof fn, 'function', name);
    const out = await fn({ dealRef: 'REOOPS-1', taskSummary: 'x' }, ctx);
    assert.equal(typeof out, 'object', name);
  }
});

test('get-team-workload is Teamwork Graph backed and keeps sample data separate', async () => {
  const r = await actions.getTeamWorkload({}, ctx);
  assert.equal(r.teamworkGraph.dataLabel, 'Teamwork Graph (live)');
  assert.equal(r.teamworkGraph.teams.items[0].name, 'Sales');
  assert.equal(r.sampleDeals.dataLabel, 'SAMPLE DATA');
});

test('get-team-workload without a user reports an error instead of sample data', async () => {
  const r = await actions.getTeamWorkload({}, {});
  assert.equal(r.teamworkGraph.status, 'ERROR');
});

test('create-followup-task is a draft only', async () => {
  const r = await actions.createFollowupTask({ dealRef: 'REOOPS-2', taskSummary: 'Chase legal' }, ctx);
  assert.equal(r.status, 'DRAFT_ONLY');
});

test('manifest: every action uses GET, a declared function, and a matching handler export', async () => {
  const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  const actionBlock = manifest.split('\n  action:\n')[1].split('\n  function:\n')[0];
  const fnKeys = [...actionBlock.matchAll(/function: (\w+)/g)].map((m) => m[1]);
  assert.equal(fnKeys.length, 5);
  assert.ok(!/actionVerb: (CREATE|UPDATE|DELETE|TRIGGER)/.test(actionBlock), 'actions must be read-only');
  const mod = await import('../src/actions.js');
  for (const key of fnKeys) {
    assert.match(manifest, new RegExp(`- key: ${key}\\n\\s+handler: actions\\.${key}`));
    assert.equal(typeof mod[key], 'function', key);
  }
});
