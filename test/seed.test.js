// Tests for "Load sample deals": the fixture, idempotency, permissions and failure handling.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSampleDeals, listCreateProjects, dateInDays, runPool, itemLabel } from '../src/lib/seed.js';
import { SAMPLE_DEALS, SAMPLE_BLOCKERS, SAMPLE_ISSUE_COUNT, SAMPLE_LABEL_TAG } from '../src/lib/seed-fixture.js';
import { NOW, ok, fail } from './support/jira-fixtures.js';

// A tiny in-memory Jira: stores created issues and answers the calls the seeder makes.
function fakeJira({ rejectFields = [], noTransitions = false } = {}) {
  const store = []; // { key, project, fields }
  const log = [];
  const links = [];
  const transitions = [];
  let n = 0;
  const requestJira = async (path, options = {}) => {
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : null;
    log.push({ method, path, body });
    if (path === '/rest/api/3/search/jql') {
      const project = body.jql.match(/project = "([A-Z0-9_]+)"/)?.[1];
      const issues = store.filter((i) => i.project === project && i.fields.labels.includes(SAMPLE_LABEL_TAG));
      return ok({ issues: issues.map((i) => ({ key: i.key, fields: { labels: i.fields.labels } })), isLast: true });
    }
    if (/\/issue\/createmeta\/[A-Z0-9_]+\/issuetypes$/.test(path)) {
      return ok({ issueTypes: [{ id: '11', name: 'Subtask', subtask: true }, { id: '10', name: 'Task', subtask: false }] });
    }
    if (path === '/rest/api/3/issueLinkType') return ok({ issueLinkTypes: [{ name: 'Blocks' }, { name: 'Relates' }] });
    if (path === '/rest/api/3/issue' && method === 'POST') {
      const bad = rejectFields.filter((f) => f in body.fields);
      if (bad.length) return fail(400, { errors: Object.fromEntries(bad.map((f) => [f, `${f} is not on the screen`])) });
      const project = body.fields.project.key;
      const key = `${project}-${++n}`;
      store.push({ key, project, fields: body.fields });
      return ok({ id: String(1000 + n), key }, 201);
    }
    if (/\/issue\/[A-Z0-9_]+-\d+\/transitions$/.test(path)) {
      if (method === 'GET') {
        return ok({ transitions: noTransitions ? [] : [
          { id: '21', to: { statusCategory: { key: 'indeterminate' } } },
          { id: '31', to: { statusCategory: { key: 'done' } } }
        ] });
      }
      transitions.push({ key: path.split('/')[5], id: body.transition.id });
      return ok(null, 204);
    }
    if (path === '/rest/api/3/issueLink') { links.push(body); return ok(null, 201); }
    return fail(404);
  };
  return { requestJira, store, log, links, transitions };
}

const run = (jira, extra = {}) => loadSampleDeals(jira.requestJira, { projectKey: 'DEMO', accountId: 'acc-1', now: NOW, ...extra });
const writes = (jira) => jira.log.filter((c) => c.method === 'POST' && c.path !== '/rest/api/3/search/jql');

test('fixture: about 8 fictional deals with varied statuses, due dates, blockers and handoffs', () => {
  assert.equal(SAMPLE_DEALS.length, 8);
  assert.equal(SAMPLE_ISSUE_COUNT, 18);
  assert.ok(new Set(SAMPLE_DEALS.map((d) => d.status)).size === 3, 'to do, in progress and done are all present');
  assert.ok(SAMPLE_DEALS.some((d) => d.dueInDays < 0), 'some closing dates are overdue');
  assert.ok(SAMPLE_DEALS.some((d) => d.assignee === null), 'some deals are unassigned');
  assert.ok(SAMPLE_DEALS.some((d) => d.handoffs.length === 0), 'a deal with a missing handoff');
  assert.ok(SAMPLE_DEALS.some((d) => d.blockedBy.length > 0));
  const ids = [...SAMPLE_DEALS.map((d) => d.id), ...SAMPLE_DEALS.flatMap((d) => d.handoffs.map((h) => h.id)), ...SAMPLE_BLOCKERS.map((b) => b.id)];
  assert.equal(new Set(ids).size, ids.length, 'ids are unique (they become labels)');
});

test('first run creates every fictional deal, handoff and blocker, labelled and described as sample data', async () => {
  const jira = fakeJira();
  const r = await run(jira);
  assert.equal(r.status, 'OK');
  assert.equal(r.created.length, 18);
  assert.equal(jira.store.length, 18);
  const deals = jira.store.filter((i) => i.fields.labels.includes('deal'));
  const handoffs = jira.store.filter((i) => i.fields.labels.includes('handoff'));
  assert.equal(deals.length, 8);
  assert.equal(handoffs.length, 7);
  for (const i of jira.store) {
    assert.ok(i.fields.labels.includes(SAMPLE_LABEL_TAG));
    assert.match(JSON.stringify(i.fields.description), /fictional sample/);
    assert.equal(i.fields.project.key, 'DEMO');
    assert.equal(i.fields.issuetype.id, '10', 'uses Task, not the Subtask type');
  }
  assert.match(JSON.stringify(deals[0].fields.description), /fictional sample deal/);
  // Due dates are relative to the day of seeding; assignee is the person who clicked.
  const d1 = deals.find((i) => i.fields.labels.includes(itemLabel('d1')));
  assert.equal(d1.fields.duedate, dateInDays(NOW, -3));
  assert.equal(d1.fields.assignee.accountId, 'acc-1');
  const d5 = deals.find((i) => i.fields.labels.includes(itemLabel('d5')));
  assert.equal(d5.fields.assignee, undefined, 'unassigned deals stay unassigned');
});

test('first run links handoffs to deals and blockers with "is blocked by", and sets varied statuses', async () => {
  const jira = fakeJira();
  await run(jira);
  assert.equal(jira.links.filter((l) => l.type.name === 'Relates').length, 7);
  const blocks = jira.links.filter((l) => l.type.name === 'Blocks');
  assert.equal(blocks.length, 3);
  // For "Blocks", inwardIssue is the BLOCKER (verified live): the deal ends up "is blocked by" it.
  const keyOf = (id) => jira.store.find((i) => i.fields.labels.includes(itemLabel(id))).key;
  assert.deepEqual(blocks.find((l) => l.outwardIssue.key === keyOf('d1')).inwardIssue.key, keyOf('b1'));
  // d1,d2,d3,d4,d7 + h3,h5 -> In Progress (2 hops not needed); d8 + h7 -> Done
  assert.equal(jira.transitions.filter((t) => t.id === '21').length, 7);
  assert.equal(jira.transitions.filter((t) => t.id === '31').length, 2);
});

test('IDEMPOTENT: a second run finds the labels and creates, links and moves nothing', async () => {
  const jira = fakeJira();
  await run(jira);
  const before = { issues: jira.store.length, links: jira.links.length, moves: jira.transitions.length };
  jira.log.length = 0;
  const second = await run(jira);
  assert.equal(second.status, 'OK');
  assert.equal(second.created.length, 0);
  assert.equal(second.existing, 18);
  assert.match(second.notes[0], /already exist/);
  assert.equal(jira.store.length, before.issues);
  assert.equal(jira.links.length, before.links);
  assert.equal(jira.transitions.length, before.moves);
  assert.deepEqual(writes(jira), [], 'the second run sends no write at all');
});

test('a partial earlier run is completed, not duplicated', async () => {
  const jira = fakeJira();
  await run(jira);
  // Simulate a crash: one handoff and one blocker are gone.
  const lost = [itemLabel('h1'), itemLabel('b1')];
  for (const label of lost) jira.store.splice(jira.store.findIndex((i) => i.fields.labels.includes(label)), 1);
  const linksBefore = jira.links.length;
  const r = await run(jira);
  assert.deepEqual(r.created.map((c) => c.id).sort(), ['b1', 'h1']);
  assert.equal(jira.store.length, 18);
  assert.equal(jira.links.length, linksBefore + 2, 'only the two missing links are added');
});

test('it is project-scoped: another project gets its own copy', async () => {
  const jira = fakeJira();
  await run(jira);
  const other = await loadSampleDeals(jira.requestJira, { projectKey: 'OTHER', accountId: 'acc-1', now: NOW });
  assert.equal(other.created.length, 18);
  assert.equal(jira.store.filter((i) => i.project === 'OTHER').length, 18);
});

test('never touches an existing issue: only POSTs creates, links and transitions of issues made in this run', async () => {
  const jira = fakeJira();
  jira.store.push({ key: 'DEMO-900', project: 'DEMO', fields: { labels: ['deal'], summary: 'Real deal' } });
  await run(jira);
  assert.ok(jira.log.every((c) => !c.path.includes('DEMO-900')));
  assert.ok(jira.log.every((c) => c.method !== 'PUT' && c.method !== 'DELETE'));
  assert.deepEqual(jira.store[0].fields, { labels: ['deal'], summary: 'Real deal' });
});

test('a project screen that rejects due date/assignee: retries without them and says so', async () => {
  const jira = fakeJira({ rejectFields: ['duedate', 'assignee'] });
  const r = await run(jira);
  assert.equal(r.status, 'OK');
  assert.equal(r.created.length, 18);
  assert.ok(jira.store.every((i) => !('duedate' in i.fields) && !('assignee' in i.fields)));
  assert.match(r.notes.join(' '), /does not accept: .*duedate/);
});

test('a labels failure is NOT retried without labels (that would break idempotency)', async () => {
  const jira = fakeJira({ rejectFields: ['labels'] });
  const r = await run(jira);
  assert.equal(r.status, 'ERROR');
  assert.equal(r.created.length, 0);
  assert.equal(r.errors.length, 18);
});

test('missing transitions are reported as notes, not hidden', async () => {
  const r = await run(fakeJira({ noTransitions: true }));
  assert.equal(r.status, 'OK');
  assert.match(r.notes.join(' '), /No transition to (in progress|progress|done)/i);
});

test('invalid or missing project key creates nothing', async () => {
  const jira = fakeJira();
  for (const projectKey of [undefined, '', 'bad key!', 'a" OR 1=1']) {
    const r = await loadSampleDeals(jira.requestJira, { projectKey, now: NOW });
    assert.equal(r.status, 'ERROR', String(projectKey));
  }
  assert.equal(jira.log.length, 0, 'not even a search was sent');
});

test('Jira refusing the search (e.g. no access) is an error, nothing is created', async () => {
  const r = await loadSampleDeals(async () => fail(403, { errorMessages: ['No access'] }), { projectKey: 'DEMO', now: NOW });
  assert.equal(r.status, 'ERROR');
  assert.deepEqual(r.created, []);
});

test('listCreateProjects asks Jira only for projects the user can create issues in', async () => {
  const paths = [];
  const r = await listCreateProjects(async (path) => {
    paths.push(path);
    return ok({ values: [{ key: 'A', name: 'Alpha', extra: 1 }], isLast: true });
  });
  assert.deepEqual(r.projects, [{ key: 'A', name: 'Alpha' }]);
  assert.match(paths[0], /project\/search\?action=create/);
  assert.equal((await listCreateProjects(async () => fail(401))).status, 'ERROR');
});

test('runPool keeps order and never exceeds the limit', async () => {
  let running = 0; let peak = 0;
  const out = await runPool(Array.from({ length: 12 }, (_, i) => async () => {
    running++; peak = Math.max(peak, running);
    await new Promise((r) => setTimeout(r, 2));
    running--; return i;
  }), 3);
  assert.deepEqual(out, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.ok(peak <= 3);
});
