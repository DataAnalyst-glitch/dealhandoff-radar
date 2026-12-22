import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createActions } from '../src/lib/actions-core.js';
import { OPEN_DEALS_JQL, HANDOFFS_JQL } from '../src/lib/deals.js';
import { issue, isBlockedBy, relatesTo } from './support/jira-fixtures.js';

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

// Deals and handoffs as Jira would return them (never the app's own data).
const deal1 = issue('DH-1', 'Plot 42', { category: 'indeterminate', assignee: 'Priya', due: '2026-12-10', updated: '2026-12-05T10:00:00.000+0000', links: [isBlockedBy('DH-9', 'new', 'KYC pending')] });
// DH-3 is the healthy deal, so its dates stay relative to today (fixed dates would make it stall over time).
const daysFromNow = (n) => new Date(Date.now() + n * 86400000).toISOString();
const deal3 = issue('DH-3', 'Villa 7', { category: 'indeterminate', assignee: 'Anita', updated: daysFromNow(-1), due: daysFromNow(60).slice(0, 10) });
const handoff = issue('DH-5', 'Handoff to Legal', { category: 'new', assignee: 'Lena', labels: ['handoff'], links: [relatesTo('DH-1')] });
const handoffJql = (k) => `labels = "handoff" AND (parent = "${k}" OR issue in linkedIssues("${k}"))`;
const SEARCH = {
  [OPEN_DEALS_JQL]: [deal1, deal3],
  [HANDOFFS_JQL]: [handoff],
  'key = "DH-1" AND labels = "deal"': [deal1],
  'key = "DH-3" AND labels = "deal"': [deal3],
  [handoffJql('DH-1')]: [handoff],
  [handoffJql('DH-3')]: []
};

// Search calls are answered from SEARCH; everything else goes to `jiraReply` (so tests can force failures).
const fakeJira = async (path, options = {}) => {
  const body = options.body ? JSON.parse(options.body) : null;
  jiraCalls.push({ path, method: options.method || 'GET', body });
  if (path === '/rest/api/3/search/jql') {
    if (jiraReply.searchFails) return { ok: false, status: 500, json: async () => ({}) };
    return ok({ issues: SEARCH[body.jql] || [], isLast: true });
  }
  return jiraReply(path, options);
};
// Calls that are not read-only searches.
const nonSearch = () => jiraCalls.filter((c) => c.path !== '/rest/api/3/search/jql');
const actions = createActions(fakeTwg, fakeJira);
const ctx = { principal: { accountId: 'acc-1' }, cloudId: CLOUD };
const reset = () => { jiraCalls.length = 0; jiraReply = () => ok({ id: '10001', key: 'SCRUM-9', fields: { summary: 's' } }); };

test('every action is a (payload, context) function that works without functionKey', async () => {
  for (const [name, fn] of Object.entries(actions)) {
    assert.equal(typeof fn, 'function', name);
    const out = await fn({ dealRef: 'DH-1', dealId: 'DH-1', issueKey: 'SCRUM-1', comment: 'x' }, ctx);
    assert.equal(typeof out, 'object', name);
  }
});

test('get-stalled-deals / get-pending-handoffs read Jira and are labelled Jira (live)', async () => {
  reset();
  const stalled = await actions.getStalledDeals({}, ctx);
  assert.equal(stalled.dataLabel, 'Jira (live)');
  assert.deepEqual(stalled.deals.map((d) => d.dealRef), ['DH-1']);
  assert.ok(!JSON.stringify(stalled).includes('SAMPLE'), 'no sample data on a runtime path');
  const pending = await actions.getPendingHandoffs({}, ctx);
  assert.deepEqual(pending.handoffs.map((h) => h.handoffKey), ['DH-5']);
  assert.ok(jiraCalls.every((c) => c.path === '/rest/api/3/search/jql'), 'reads only');
});

test('a Jira failure is returned as (error), never as sample or empty data', async () => {
  reset();
  jiraReply.searchFails = true;
  for (const call of [actions.getStalledDeals({}, ctx), actions.getPendingHandoffs({}, ctx), actions.getDealStatus({ dealRef: 'DH-1' }, ctx)]) {
    const r = await call;
    assert.equal(r.status, 'ERROR');
    assert.equal(r.dataLabel, 'Jira (error)');
  }
  jiraReply = () => ok({});
});

test('get-deal-status reads one deal from Jira with its blockers and handoffs', async () => {
  reset();
  const r = await actions.getDealStatus({ dealRef: 'dh-1' }, ctx);
  assert.equal(r.dealRef, 'DH-1');
  assert.equal(r.owner, 'Priya');
  assert.deepEqual(r.blockers, ['DH-9: KYC pending']);
  assert.equal(r.handoffStatus, 'AWAITING_ACCEPTANCE');
  assert.equal(r.dataLabel, 'Jira (live)');
  assert.equal((await actions.getDealStatus({ dealRef: 'DH-404' }, ctx)).status, 'NOT_FOUND');
});

test('get-team-workload is Teamwork Graph backed and keeps Jira deals separate', async () => {
  reset();
  const r = await actions.getTeamWorkload({}, ctx);
  assert.equal(r.teamworkGraph.dataLabel, 'Teamwork Graph (live)');
  assert.equal(r.teamworkGraph.teams.items[0].name, 'Sales');
  assert.equal(r.dealWorkload.dataLabel, 'Jira (live)');
  assert.deepEqual(r.dealWorkload.owners.map((o) => o.owner), ['Anita', 'Priya']);
});

test('get-team-workload without a user reports a Teamwork Graph error but still returns Jira deals', async () => {
  reset();
  const r = await actions.getTeamWorkload({}, {});
  assert.equal(r.teamworkGraph.status, 'ERROR');
  assert.equal(r.dealWorkload.dataLabel, 'Jira (live)');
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

test('analyze-deal-risk is deterministic, reads the deal from Jira and never hides a graph error', async () => {
  reset();
  jiraReply = () => ({ ok: false, status: 404, json: async () => ({}) });
  const r = await actions.analyzeDealRisk({ dealId: 'dh-1' }, ctx);
  assert.equal(r.riskLevel, 'HIGH');
  assert.ok(r.reasons.length >= 3);
  assert.match(r.suggestedNextStep, /Closing date passed/);
  assert.equal(r.sources.deal.dataLabel, 'Jira (live)');
  assert.equal(r.sources.linkedWork.dataLabel, 'Teamwork Graph (error)');
  assert.deepEqual(nonSearch().map((c) => c.method), ['GET'], 'analysis never writes');
  assert.equal((await actions.analyzeDealRisk({ dealId: 'DH-3' }, ctx)).riskLevel, 'LOW');
  assert.equal((await actions.analyzeDealRisk({ dealId: 'NOPE-1' }, ctx)).status, 'NOT_FOUND');
});

test('analyze-deal-risk adds live open linked work to the score', async () => {
  reset();
  const twg = createActions(
    async () => ok({ data: { jiraWorkItemHierarchy: { edges: [{ node: { __typename: 'JiraWorkItem', id: 'i', key: 'A-1', summary: 's', status: { name: 'To Do' } } }] } } }),
    fakeJira
  );
  const r = await twg.analyzeDealRisk({ dealId: 'DH-3' }, ctx);
  // 1 point: in progress without a linked handoff; +1: one open linked work item from Teamwork Graph
  assert.equal(r.riskScore, 2);
  assert.equal(r.sources.linkedWork.dataLabel, 'Teamwork Graph (live)');
});

test('analyze-handoff-bottlenecks combines Jira holds with live assigned work', async () => {
  reset();
  const r = await actions.analyzeBottlenecks({}, ctx);
  assert.equal(r.jiraDeals.dataLabel, 'Jira (live)');
  assert.equal(r.jiraDeals.openDeals, 2);
  assert.equal(r.jiraDeals.topOwner.name, 'Priya');
  assert.ok(r.jiraDeals.topStage.total >= 1);
  assert.equal(r.teamworkGraph.dataLabel, 'Teamwork Graph (live)');
  const noUser = await actions.analyzeBottlenecks({}, {});
  assert.equal(noUser.teamworkGraph.dataLabel, 'Teamwork Graph (error)');
  assert.equal(noUser.jiraDeals.dataLabel, 'Jira (live)');
  // Read-only: the only non-search call allowed is the GET that finds the site id.
  assert.equal(nonSearch().filter((c) => c.method !== 'GET').length, 0);
});

test('create-follow-up-task creates exactly one labelled Task, by default in the deal\'s own project', async () => {
  reset();
  const r = await actions.createFollowUpTask({ dealRef: 'DH-1' }, ctx);
  assert.equal(r.status, 'CREATED');
  assert.equal(r.issueKey, 'SCRUM-9');
  const writes = nonSearch();
  assert.equal(writes.length, 1);
  const [call] = writes;
  assert.equal(call.method, 'POST');
  assert.equal(call.path, '/rest/api/3/issue');
  assert.equal(call.body.fields.project.key, 'DH', 'the deal key DH-1 lives in project DH: no hard-coded project');
  assert.equal(call.body.fields.issuetype.name, 'Task');
  assert.deepEqual(call.body.fields.labels, ['dealhandoff']);
  assert.match(JSON.stringify(call.body.fields.description), /Closing date passed/);
  assert.deepEqual(Object.keys(call.body.fields).sort(), ['description', 'issuetype', 'labels', 'project', 'summary']);
});

test('create-follow-up-task honours a named project and rejects bad input without writing', async () => {
  reset();
  await actions.createFollowUpTask({ dealRef: 'DH-3', projectKey: 'ops', summary: 'Chase KYC' }, ctx);
  assert.equal(nonSearch()[0].body.fields.project.key, 'OPS');
  assert.equal(nonSearch()[0].body.fields.summary, 'Chase KYC');
  reset();
  assert.equal((await actions.createFollowUpTask({ dealRef: 'DH-1', projectKey: 'bad key!' }, ctx)).status, 'ERROR');
  assert.equal((await actions.createFollowUpTask({ dealRef: 'NOPE-1' }, ctx)).status, 'ERROR');
  assert.equal((await actions.createFollowUpTask({ dealRef: 'x" OR 1=1' }, ctx)).status, 'ERROR');
  assert.equal(nonSearch().length, 0);
});

test('create-follow-up-task reports a Jira refusal honestly', async () => {
  reset();
  jiraReply = () => ({ ok: false, status: 403, json: async () => ({ errorMessages: ['No permission'] }) });
  const r = await actions.createFollowUpTask({ dealRef: 'DH-1' }, ctx);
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
  // Jira is the source of truth: the manifest no longer talks about sample data or a hard-coded project
  assert.ok(!/REOOPS-|SCRUM|SAMPLE DATA/.test(manifest));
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
    if (path === '/rest/api/3/search/jql') return ok({ issues: [issue('SCRUM-1', 'A deal', { category: 'indeterminate', assignee: 'Ann' })], isLast: true });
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
  const a = await good.acts.analyzeDealRisk({ dealId: 'SCRUM-1' }, {});
  assert.equal(a.sources.linkedWork.dataLabel, 'Teamwork Graph (live)');
  const bad = chainActions(() => ({ ok: false, status: 403, json: async () => ({}) }));
  const b = await bad.acts.analyzeDealRisk({ dealId: 'SCRUM-1' }, {});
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
