import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createActions } from '../src/lib/actions-core.js';

const CLOUD = '11111111-2222-3333-4444-555555555555';
const ok = (body) => ({ status: 200, ok: true, json: async () => body });
// Fake TWG client returning one team and one work item.
const fakeTwg = async (query) =>
  query.includes('atlassianUserInTeams')
    ? ok({ data: { atlassianUserInTeams: { edges: [{ node: { __typename: 'AtlassianTeam', id: 't', displayName: 'Sales' } }] } } })
    : ok({ data: { atlassianUserAssignedJiraWorkItems: { edges: [] } } });

// Fake Jira client: records every call so tests can assert on exactly what is sent.
const jiraCalls = [];
let jiraReply = () => ok({ id: '10001', key: 'SCRUM-9', fields: { summary: 's' } });
const fakeJira = async (path, options = {}) => {
  jiraCalls.push({ path, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
  return jiraReply(path, options);
};
const actions = createActions(fakeTwg, fakeJira);
const ctx = { principal: { accountId: 'acc-1' }, cloudId: CLOUD };
const reset = () => { jiraCalls.length = 0; jiraReply = () => ok({ id: '10001', key: 'SCRUM-9', fields: { summary: 's' } }); };

test('every action is a (payload, context) function that works without functionKey', async () => {
  for (const [name, fn] of Object.entries(actions)) {
    assert.equal(typeof fn, 'function', name);
    const out = await fn({ dealRef: 'REOOPS-1', dealId: 'REOOPS-1', issueKey: 'SCRUM-1', comment: 'x' }, ctx);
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

test('get-linked-work looks up the issue id then queries Teamwork Graph (live)', async () => {
  reset();
  const twg = createActions(
    async (q, v) => {
      assert.equal(v.workItemAri, `ari:cloud:jira:${CLOUD}:issue/10001`);
      return ok({ data: { jiraWorkItemHierarchy: { edges: [{ node: { __typename: 'JiraWorkItem', id: 'i', key: 'SCRUM-2', summary: 'Blocker', status: { name: 'To Do' } } }] } } });
    },
    fakeJira
  );
  const r = await twg.getLinkedWork({ issueKey: 'scrum-1' }, ctx);
  assert.equal(r.issueKey, 'SCRUM-1');
  assert.equal(r.dataLabel, 'Teamwork Graph (live)');
  assert.equal(r.items[0].key, 'SCRUM-2');
  assert.deepEqual(jiraCalls.map((c) => c.method), ['GET']);
});

test('get-linked-work rejects bad keys and reports lookup failures as (error)', async () => {
  reset();
  assert.equal((await actions.getLinkedWork({ issueKey: '../x' }, ctx)).status, 'ERROR');
  assert.equal(jiraCalls.length, 0);
  jiraReply = () => ({ ok: false, status: 404, json: async () => ({ errorMessages: ['Issue does not exist'] }) });
  const r = await actions.getLinkedWork({ issueKey: 'SCRUM-404' }, ctx);
  assert.equal(r.dataLabel, 'Teamwork Graph (error)');
  assert.equal(r.status, 'ERROR');
});

test('analyze-deal-risk is deterministic, labels sample data and never hides a graph error', async () => {
  reset();
  jiraReply = () => ({ ok: false, status: 404, json: async () => ({}) });
  const r = await actions.analyzeDealRisk({ dealId: 'reoops-4' }, ctx);
  assert.equal(r.riskLevel, 'HIGH');
  assert.ok(r.reasons.length >= 3);
  assert.equal(r.suggestedNextStep, 'Book registration appointment at sub-registrar office');
  assert.equal(r.sources.deal.dataLabel, 'SAMPLE DATA');
  assert.equal(r.sources.linkedWork.dataLabel, 'Teamwork Graph (error)');
  assert.deepEqual(jiraCalls.map((c) => c.method), ['GET'], 'analysis never writes');
  assert.equal((await actions.analyzeDealRisk({ dealId: 'REOOPS-3' }, ctx)).riskLevel, 'LOW');
  assert.equal((await actions.analyzeDealRisk({ dealId: 'NOPE' }, ctx)).status, 'NOT_FOUND');
});

test('analyze-deal-risk adds live open linked work to the score', async () => {
  reset();
  const twg = createActions(
    async () => ok({ data: { jiraWorkItemHierarchy: { edges: [{ node: { __typename: 'JiraWorkItem', id: 'i', key: 'A-1', summary: 's', status: { name: 'To Do' } } }] } } }),
    fakeJira
  );
  const r = await twg.analyzeDealRisk({ dealId: 'REOOPS-3' }, ctx);
  assert.equal(r.riskScore, 1);
  assert.equal(r.sources.linkedWork.dataLabel, 'Teamwork Graph (live)');
});

test('analyze-handoff-bottlenecks combines sample holds with live assigned work', async () => {
  reset();
  const r = await actions.analyzeBottlenecks({}, ctx);
  assert.equal(r.sampleDeals.dataLabel, 'SAMPLE DATA');
  assert.ok(r.sampleDeals.topTeam.total >= 1);
  assert.ok(r.sampleDeals.topStage.total >= 1);
  assert.equal(r.teamworkGraph.dataLabel, 'Teamwork Graph (live)');
  const noUser = await actions.analyzeBottlenecks({}, {});
  assert.equal(noUser.teamworkGraph.dataLabel, 'Teamwork Graph (error)');
  assert.equal(noUser.sampleDeals.dataLabel, 'SAMPLE DATA');
  assert.equal(jiraCalls.length, 0);
});

test('create-follow-up-task creates exactly one labelled Task, default project SCRUM', async () => {
  reset();
  const r = await actions.createFollowUpTask({ dealRef: 'REOOPS-2' }, ctx);
  assert.equal(r.status, 'CREATED');
  assert.equal(r.issueKey, 'SCRUM-9');
  assert.equal(jiraCalls.length, 1);
  const [call] = jiraCalls;
  assert.equal(call.method, 'POST');
  assert.equal(call.path, '/rest/api/3/issue');
  assert.equal(call.body.fields.project.key, 'SCRUM');
  assert.equal(call.body.fields.issuetype.name, 'Task');
  assert.deepEqual(call.body.fields.labels, ['dealhandoff']);
  assert.match(JSON.stringify(call.body.fields.description), /Send agreement draft to legal for review/);
  assert.deepEqual(Object.keys(call.body.fields).sort(), ['description', 'issuetype', 'labels', 'project', 'summary']);
});

test('create-follow-up-task honours a named project and rejects bad input without calling Jira', async () => {
  reset();
  await actions.createFollowUpTask({ dealRef: 'REOOPS-1', projectKey: 'ops', summary: 'Chase KYC' }, ctx);
  assert.equal(jiraCalls[0].body.fields.project.key, 'OPS');
  assert.equal(jiraCalls[0].body.fields.summary, 'Chase KYC');
  reset();
  assert.equal((await actions.createFollowUpTask({ dealRef: 'REOOPS-1', projectKey: 'bad key!' }, ctx)).status, 'ERROR');
  assert.equal((await actions.createFollowUpTask({ dealRef: 'NOPE-1' }, ctx)).status, 'ERROR');
  assert.equal(jiraCalls.length, 0);
});

test('create-follow-up-task reports a Jira refusal honestly', async () => {
  reset();
  jiraReply = () => ({ ok: false, status: 403, json: async () => ({ errorMessages: ['No permission'] }) });
  const r = await actions.createFollowUpTask({ dealRef: 'REOOPS-1' }, ctx);
  assert.equal(r.status, 'ERROR');
  assert.equal(r.httpStatus, 403);
  assert.match(r.message, /Nothing was changed/);
});

test('add-handoff-comment posts one comment and validates input', async () => {
  reset();
  jiraReply = () => ok({ id: '555' });
  const r = await actions.addHandoffComment({ issueKey: 'scrum-3', comment: 'Handoff accepted by legal? Please confirm.' }, ctx);
  assert.equal(r.status, 'COMMENT_ADDED');
  assert.equal(r.commentId, '555');
  assert.equal(jiraCalls.length, 1);
  assert.equal(jiraCalls[0].method, 'POST');
  assert.equal(jiraCalls[0].path, '/rest/api/3/issue/SCRUM-3/comment');
  assert.match(JSON.stringify(jiraCalls[0].body), /Please confirm/);
  reset();
  for (const bad of [{ issueKey: 'x', comment: 'hi' }, { issueKey: 'SCRUM-1', comment: '  ' }, { issueKey: 'SCRUM-1', comment: 'a'.repeat(2001) }]) {
    assert.equal((await actions.addHandoffComment(bad, ctx)).status, 'ERROR');
  }
  assert.equal(jiraCalls.length, 0);
});

test('add-handoff-comment network failure is reported, not thrown', async () => {
  reset();
  jiraReply = () => { throw new Error('boom'); };
  const r = await actions.addHandoffComment({ issueKey: 'SCRUM-1', comment: 'hi' }, ctx);
  assert.equal(r.status, 'ERROR');
});

test('manifest: actions, verbs, handlers and scopes match the safety contract', async () => {
  const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  const actionBlock = manifest.split('\n  action:\n')[1].split('\n  function:\n')[0];
  const entries = [...actionBlock.matchAll(/- key: ([\w-]+)\n\s+name: .+\n\s+function: (\w+)\n\s+actionVerb: (\w+)/g)];
  assert.equal(entries.length, 9);
  const verbs = Object.fromEntries(entries.map((m) => [m[1], m[3]]));
  assert.equal(verbs['create-follow-up-task'], 'CREATE');
  assert.equal(verbs['add-handoff-comment'], 'UPDATE');
  const nonGet = Object.keys(verbs).filter((k) => verbs[k] !== 'GET').sort();
  assert.deepEqual(nonGet, ['add-handoff-comment', 'create-follow-up-task'], 'only the two confirmed writes may change Jira');
  assert.ok(!/DELETE|TRIGGER/.test(actionBlock));
  // every action is listed on the agent and has a handler
  const agent = manifest.split('      actions:\n')[1].split('\n  action:')[0];
  const mod = await import('../src/actions.js');
  for (const [, key, fn] of entries) {
    assert.ok(agent.includes(`- ${key}`), `${key} listed on agent`);
    assert.match(manifest, new RegExp(`- key: ${fn}\\n\\s+handler: actions\\.${fn}`));
    assert.equal(typeof mod[fn], 'function', fn);
    assert.ok(fn.length <= 23, `${fn} fits the function key limit`);
  }
  const scopes = manifest.split('scopes:\n')[1].split('\n\napp:')[0].match(/^\s+- (\S+)/gm).map((l) => l.replace(/^\s+- /, ''));
  assert.deepEqual(scopes.sort(), ['read:graph:issue:jira', 'read:graph:team:atlassian', 'read:graph:user:atlassian', 'read:jira-work', 'write:jira-work']);
  // the agent prompt must demand confirmation
  assert.match(manifest, /explicit confirmation/);
});

// ---- cloudId fallback chain (Rovo does not reliably pass context.cloudId) ----
const ISSUE_OK = ok({ id: '10001', key: 'SCRUM-1', fields: { summary: 's' } });
const graphOk = ok({ data: { jiraWorkItemHierarchy: { edges: [{ node: { __typename: 'JiraWorkItem', id: 'i', key: 'SCRUM-2', summary: 'B', status: { name: 'To Do' } } }] } } });
// Builds actions whose graph fake records the ARI it was asked about, and whose
// Jira fake answers tenant_info according to `tenant`.
function chainActions(tenant) {
  const seen = { ari: null, paths: [] };
  const jira = async (path) => {
    seen.paths.push(path);
    return path === '/_edge/tenant_info' ? tenant() : ISSUE_OK;
  };
  const twg = async (q, v) => { seen.ari = v.workItemAri; return graphOk; };
  return { seen, acts: createActions(twg, jira) };
}

test('cloudId fallback 1: context.cloudId is used first and tenant info is not called', async () => {
  const { seen, acts } = chainActions(() => { throw new Error('must not be called'); });
  const r = await acts.getLinkedWork({ issueKey: 'SCRUM-1' }, { cloudId: CLOUD });
  assert.equal(r.dataLabel, 'Teamwork Graph (live)');
  assert.equal(seen.ari, `ari:cloud:jira:${CLOUD}:issue/10001`);
  assert.ok(!seen.paths.includes('/_edge/tenant_info'));
});

test('cloudId fallback 2: parses context.installContext (site ARI)', async () => {
  const { seen, acts } = chainActions(() => { throw new Error('must not be called'); });
  const r = await acts.getLinkedWork({ issueKey: 'SCRUM-1' }, { installContext: `ari:cloud:jira::site/${CLOUD}` });
  assert.equal(r.dataLabel, 'Teamwork Graph (live)');
  assert.equal(seen.ari, `ari:cloud:jira:${CLOUD}:issue/10001`);
});

test('cloudId fallback 3: tenant info endpoint when context has nothing usable', async () => {
  const { seen, acts } = chainActions(() => ok({ cloudId: CLOUD }));
  const r = await acts.getLinkedWork({ issueKey: 'SCRUM-1' }, { installContext: 'garbage', principal: { accountId: 'a' } });
  assert.equal(r.dataLabel, 'Teamwork Graph (live)');
  assert.equal(seen.ari, `ari:cloud:jira:${CLOUD}:issue/10001`);
  assert.ok(seen.paths.includes('/_edge/tenant_info'));
});

test('cloudId error path: every fallback fails -> (error) with a clear reason, no graph call', async () => {
  for (const tenant of [
    () => ({ ok: false, status: 404, json: async () => ({}) }),
    () => ok({ nothing: true }),
    () => { throw new Error('blocked'); }
  ]) {
    const { seen, acts } = chainActions(tenant);
    const r = await acts.getLinkedWork({ issueKey: 'SCRUM-1' }, {});
    assert.equal(r.dataLabel, 'Teamwork Graph (error)');
    assert.equal(r.status, 'ERROR');
    assert.match(r.error, /Could not determine the Jira site id/);
    assert.match(r.error, /context\.cloudId is not set/);
    assert.equal(seen.ari, null, 'graph is not queried without a cloudId');
  }
});

test('analyze-deal-risk uses the same cloudId fallback and reports the reason when it fails', async () => {
  const good = chainActions(() => ok({ cloudId: CLOUD }));
  const a = await good.acts.analyzeDealRisk({ dealId: 'REOOPS-3' }, {});
  assert.equal(a.sources.linkedWork.dataLabel, 'Teamwork Graph (live)');
  const bad = chainActions(() => ({ ok: false, status: 403, json: async () => ({}) }));
  const b = await bad.acts.analyzeDealRisk({ dealId: 'REOOPS-3' }, {});
  assert.equal(b.sources.linkedWork.dataLabel, 'Teamwork Graph (error)');
  assert.match(b.sources.linkedWork.error, /HTTP 403/);
  assert.ok(b.riskLevel, 'analysis still returns a result');
});

test('cloud-id helpers validate input strictly', async () => {
  const { parseInstallContext, isCloudId } = await import('../src/lib/cloud-id.js');
  assert.equal(parseInstallContext(`ari:cloud:jira::site/${CLOUD}`), CLOUD);
  assert.equal(parseInstallContext('ari:cloud:jira::site/not-a-uuid'), null);
  assert.equal(parseInstallContext(undefined), null);
  assert.equal(isCloudId('site-1'), false);
});
