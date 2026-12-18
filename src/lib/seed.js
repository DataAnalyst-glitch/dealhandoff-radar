// ============================================================
// "Load sample deals": fills an EMPTY Jira project with fictional deals and
// handoffs so a first-time user sees a working dashboard straight away.
//
// Used by two callers with the SAME code:
//   - the Control Center button (resolver `seed-sample-deals`, runs as the user)
//   - tools/seed-jira.mjs (command line, API token)
//
// Rules:
//   - Only runs when a person asks for it (button + confirmation, or the script).
//   - Idempotent: every issue it creates carries a label `dhs-<id>`; running it
//     again finds those labels and creates only what is still missing (so a
//     second click creates nothing new).
//   - It only ever touches issues it creates in this run. Existing deals and
//     handoffs are never edited, moved or closed.
//   - Uses the permissions of the person running it (Jira refuses what they may not do).
// ============================================================
import { send, JSON_HEADERS, toAdf, normaliseProjectKey } from './jira.js';
import { searchAll, DEAL_LABEL, HANDOFF_LABEL } from './deals.js';
import { SAMPLE_DEALS, SAMPLE_BLOCKERS, SAMPLE_LABEL_TAG, SAMPLE_DESCRIPTION } from './seed-fixture.js';

// Label that remembers which fixture item an issue is.
export const itemLabel = (id) => `dhs-${id}`;

// Runs async tasks with at most `limit` in flight, keeping results in order.
export async function runPool(tasks, limit = 5) {
  const results = new Array(tasks.length);
  let next = 0;
  async function worker() {
    while (next < tasks.length) {
      const i = next++;
      results[i] = await tasks[i]();
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
  return results;
}

// YYYY-MM-DD for `days` days from `now` (UTC).
export function dateInDays(now, days) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days));
  return d.toISOString().slice(0, 10);
}

// ---- Reading what the user is allowed to create issues in ----

// Projects the current user can create issues in (Jira applies the permission check).
export async function listCreateProjects(requestJira) {
  const projects = [];
  let startAt = 0;
  for (let page = 0; page < 10; page++) {
    const result = await send(
      requestJira,
      'list-projects',
      `/rest/api/3/project/search?action=create&orderBy=name&maxResults=50&startAt=${startAt}`,
      { headers: { Accept: 'application/json' } }
    );
    if (result.status !== 'OK') return { status: 'ERROR', error: result.message, jiraMessages: result.jiraMessages };
    const values = result.body?.values || [];
    projects.push(...values.map((p) => ({ key: p.key, name: p.name })));
    if (result.body?.isLast !== false || values.length === 0) break;
    startAt += values.length;
  }
  return { status: 'OK', projects };
}

// Picks the issue type to use: "Task" when the project has it, otherwise the first normal (non-subtask) type.
async function pickIssueType(requestJira, projectKey) {
  const result = await send(requestJira, 'issue-types', `/rest/api/3/issue/createmeta/${projectKey}/issuetypes`, {
    headers: { Accept: 'application/json' }
  });
  if (result.status !== 'OK') return { status: 'ERROR', error: `Could not read issue types: ${result.message}` };
  const types = result.body?.issueTypes || result.body?.values || [];
  const normal = types.filter((t) => !t.subtask);
  const chosen = normal.find((t) => t.name === 'Task') || normal[0];
  return chosen ? { status: 'OK', id: chosen.id, name: chosen.name } : { status: 'ERROR', error: 'This project has no issue type to create.' };
}

// Finds the link type names to use. "Blocks" and "Relates" exist in every default Jira site.
async function pickLinkTypes(requestJira) {
  const result = await send(requestJira, 'link-types', '/rest/api/3/issueLinkType', {
    headers: { Accept: 'application/json' }
  });
  const types = result.status === 'OK' ? result.body?.issueLinkTypes || [] : [];
  const has = (name) => types.some((t) => t.name === name);
  return { blocks: has('Blocks') ? 'Blocks' : null, relates: has('Relates') ? 'Relates' : null };
}

// ---- Writing (only the issues this run creates) ----

// Creates one issue. If Jira rejects an OPTIONAL field (due date, assignee,
// description) because it is not on the project's create screen, retry once
// without it and report it in `skippedFields`. Labels are never dropped: they are what makes seeding repeatable.
async function createIssue(requestJira, fields) {
  const attempt = (f) =>
    send(requestJira, 'create-issue', '/rest/api/3/issue', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ fields: f })
    });
  let result = await attempt(fields);
  const skippedFields = [];
  if (result.status !== 'OK') {
    const optional = ['duedate', 'assignee', 'description'];
    const drop = (result.jiraFields || []).filter((name) => optional.includes(name));
    if (drop.length > 0) {
      const reduced = { ...fields };
      for (const name of drop) delete reduced[name];
      skippedFields.push(...drop);
      result = await attempt(reduced);
    }
  }
  if (result.status !== 'OK') return { status: 'ERROR', error: [result.message, ...(result.jiraMessages || [])].join(' ') };
  return { status: 'OK', key: result.body?.key, skippedFields };
}

// Moves a NEWLY created sample issue to the wanted status category (never an existing one).
// Follows at most two transitions (e.g. To Do -> In Progress -> Done) and reports honestly when it cannot.
async function moveToCategory(requestJira, key, wanted) {
  const target = wanted === 'done' ? 'done' : 'indeterminate';
  for (let hop = 0; hop < 2; hop++) {
    const list = await send(requestJira, 'read-transitions', `/rest/api/3/issue/${key}/transitions`, {
      headers: { Accept: 'application/json' }
    });
    if (list.status !== 'OK') return { ok: false, note: `Could not read transitions of ${key}.` };
    const transitions = list.body?.transitions || [];
    const direct = transitions.find((t) => t.to?.statusCategory?.key === target);
    // When "done" is not reachable directly, step through "In Progress" first.
    const step = direct || (target === 'done' && hop === 0 ? transitions.find((t) => t.to?.statusCategory?.key === 'indeterminate') : null);
    if (!step) return { ok: false, note: `No transition to ${wanted} is available for ${key}.` };
    const moved = await send(requestJira, 'transition-issue', `/rest/api/3/issue/${key}/transitions`, {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ transition: { id: step.id } })
    });
    if (moved.status !== 'OK') return { ok: false, note: `Could not move ${key}: ${moved.message}` };
    if (step === direct) return { ok: true };
  }
  return { ok: false, note: `Could not reach ${wanted} for ${key}.` };
}

// Links two issues with the given link type.
// Jira's API names the sides by their wording: for "Blocks" the `inwardIssue` is the issue that BLOCKS
// (verified against a live site), so the deal "is blocked by" its blocker when the blocker is passed first.
// For the symmetric "Relates" type the order does not matter.
async function linkIssues(requestJira, typeName, inwardKey, outwardKey) {
  const result = await send(requestJira, 'link-issues', '/rest/api/3/issueLink', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ type: { name: typeName }, inwardIssue: { key: inwardKey }, outwardIssue: { key: outwardKey } })
  });
  return result.status === 'OK' ? { ok: true } : { ok: false, note: `Could not link ${inwardKey} and ${outwardKey}: ${result.message}` };
}

// ---- The seed itself ----

// Creates the missing sample issues in `projectKey`. Returns:
//   { status: 'OK' | 'ERROR', projectKey, created: [{id, key, kind}], existing: n, notes: [...], errors: [...] }
// Safe to call repeatedly: when everything exists, `created` is empty.
export async function loadSampleDeals(requestJira, { projectKey, accountId, now = new Date() } = {}) {
  const key = normaliseProjectKey(projectKey);
  if (!key) return { status: 'ERROR', errors: ['Choose a Jira project first.'], created: [], existing: 0, notes: [] };

  // 1. What is already there? (the idempotency check)
  const found = await searchAll(requestJira, `project = "${key}" AND labels = "${SAMPLE_LABEL_TAG}"`, ['labels']);
  if (found.status !== 'OK') return { status: 'ERROR', projectKey: key, errors: [found.error], created: [], existing: 0, notes: [] };
  const keyById = new Map();
  for (const issue of found.issues) {
    for (const label of issue.fields?.labels || []) {
      if (label.startsWith('dhs-')) keyById.set(label.slice(4), issue.key);
    }
  }
  const existing = keyById.size;

  // 2. The full list of items, with what each one needs.
  const items = [
    ...SAMPLE_BLOCKERS.map((b) => ({ id: b.id, kind: 'blocker', summary: b.summary, status: 'todo', assignee: null, due: null, labels: [] })),
    ...SAMPLE_DEALS.map((d) => ({
      id: d.id, kind: 'deal', summary: d.summary, status: d.status, assignee: d.assignee, due: dateInDays(now, d.dueInDays), labels: [DEAL_LABEL]
    })),
    ...SAMPLE_DEALS.flatMap((d) =>
      d.handoffs.map((h) => ({
        id: h.id, kind: 'handoff', summary: h.summary, status: h.status, assignee: h.assignee, due: null, labels: [HANDOFF_LABEL], dealId: d.id
      }))
    )
  ];
  const missing = items.filter((i) => !keyById.has(i.id));
  const notes = [];
  const errors = [];
  if (missing.length === 0) {
    return { status: 'OK', projectKey: key, created: [], existing, notes: ['Sample deals already exist in this project. Nothing was created.'], errors };
  }

  const type = await pickIssueType(requestJira, key);
  if (type.status !== 'OK') return { status: 'ERROR', projectKey: key, errors: [type.error], created: [], existing, notes };
  const linkTypes = await pickLinkTypes(requestJira);

  // 3. Create every missing issue (a few at a time to stay within Jira's rate limits and the 25 s resolver limit).
  const created = [];
  const skipped = new Set();
  await runPool(
    missing.map((item) => async () => {
      const description = {
        deal: SAMPLE_DESCRIPTION,
        handoff: 'This is a fictional sample handoff that belongs to a fictional sample deal. It is not real data.',
        blocker: 'This is a fictional sample blocker for a fictional sample deal. It is not real data.'
      }[item.kind];
      const fields = {
        project: { key },
        issuetype: { id: type.id },
        summary: item.summary,
        description: toAdf(description),
        labels: [...item.labels, SAMPLE_LABEL_TAG, itemLabel(item.id)],
        ...(item.due ? { duedate: item.due } : {}),
        ...(item.assignee === 'me' && accountId ? { assignee: { accountId } } : {})
      };
      const result = await createIssue(requestJira, fields);
      if (result.status !== 'OK') {
        errors.push(`${item.kind} "${item.summary}": ${result.error}`);
        return;
      }
      result.skippedFields.forEach((f) => skipped.add(f));
      keyById.set(item.id, result.key);
      created.push({ id: item.id, key: result.key, kind: item.kind, wanted: item.status, dealId: item.dealId });
    })
  );
  if (skipped.size > 0) notes.push(`This project's create screen does not accept: ${[...skipped].join(', ')}. Those fields were left empty.`);

  // 4. Links and statuses, for the issues created in THIS run only.
  const createdIds = new Set(created.map((c) => c.id));
  const followUps = [];
  for (const deal of SAMPLE_DEALS) {
    if (!keyById.has(deal.id)) continue;
    for (const blockerId of deal.blockedBy) {
      if (!keyById.has(blockerId) || !(createdIds.has(deal.id) || createdIds.has(blockerId))) continue;
      if (!linkTypes.blocks) { notes.push('No "Blocks" link type exists: blockers were not linked.'); continue; }
      followUps.push(() => linkIssues(requestJira, linkTypes.blocks, keyById.get(blockerId), keyById.get(deal.id)));
    }
    for (const h of deal.handoffs) {
      if (!keyById.has(h.id) || !(createdIds.has(deal.id) || createdIds.has(h.id))) continue;
      if (!linkTypes.relates) { notes.push('No "Relates" link type exists: handoffs were not linked.'); continue; }
      followUps.push(() => linkIssues(requestJira, linkTypes.relates, keyById.get(h.id), keyById.get(deal.id)));
    }
  }
  for (const c of created) {
    if (c.wanted === 'progress' || c.wanted === 'done') followUps.push(() => moveToCategory(requestJira, c.key, c.wanted));
  }
  const outcomes = await runPool(followUps, 5);
  for (const o of outcomes) if (!o.ok) notes.push(o.note);

  return {
    status: errors.length === 0 ? 'OK' : 'ERROR',
    projectKey: key,
    issueType: type.name,
    created: created.map(({ id, key: issueKey, kind }) => ({ id, key: issueKey, kind })),
    existing,
    notes: [...new Set(notes)],
    errors
  };
}
