// Tests for reading deals and handoffs from Jira: JQL, mapping, stalled-days logic, views.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OPEN_DEALS_JQL, HANDOFFS_JQL, ANY_DEAL_JQL, ISSUE_FIELDS,
  searchAll, daysBetween, daysOverdue, daysUntil, buildPortfolio, loadPortfolio, loadDealByKey, siteHasDeals,
  stalledReasons, stalledDealsView, pendingHandoffsView, workloadView, dealStatusView
} from '../src/lib/deals.js';
import { NOW, ok, fail, issue, isBlockedBy, blocks, relatesTo, fakeSearch } from './support/jira-fixtures.js';

// ---- JQL ----
test('JQL: deals and handoffs are found by label only (no project key, no custom fields)', () => {
  assert.equal(OPEN_DEALS_JQL, 'labels = "deal" AND statusCategory != Done ORDER BY created ASC');
  assert.equal(HANDOFFS_JQL, 'labels = "handoff" ORDER BY created ASC');
  assert.equal(ANY_DEAL_JQL, 'labels = "deal"');
  for (const jql of [OPEN_DEALS_JQL, HANDOFFS_JQL, ANY_DEAL_JQL]) assert.ok(!/project|customfield/i.test(jql));
  // Only standard Jira fields are requested.
  assert.deepEqual(ISSUE_FIELDS.filter((f) => f.startsWith('customfield')), []);
  for (const f of ['status', 'assignee', 'duedate', 'updated', 'statuscategorychangedate', 'issuelinks', 'parent']) {
    assert.ok(ISSUE_FIELDS.includes(f), f);
  }
});

test('searchAll follows nextPageToken until the last page', async () => {
  const bodies = [];
  const pages = [
    { issues: [{ key: 'A-1' }], nextPageToken: 't1' },
    { issues: [{ key: 'A-2' }], nextPageToken: 't2' },
    { issues: [{ key: 'A-3' }] }
  ];
  const r = await searchAll(async (path, o) => { bodies.push(JSON.parse(o.body)); return ok(pages[bodies.length - 1]); }, 'x');
  assert.deepEqual(r.issues.map((i) => i.key), ['A-1', 'A-2', 'A-3']);
  assert.equal(r.truncated, false);
  assert.deepEqual(bodies.map((b) => b.nextPageToken), [undefined, 't1', 't2']);
});

test('searchAll reports truncation at the page cap and Jira errors honestly', async () => {
  const endless = await searchAll(async () => ok({ issues: [{ key: 'A-1' }], nextPageToken: 'more' }), 'x', ISSUE_FIELDS, 2);
  assert.equal(endless.truncated, true);
  assert.equal(endless.issues.length, 2);
  const bad = await searchAll(async () => fail(400, { errorMessages: ['bad jql'] }), 'x');
  assert.equal(bad.status, 'ERROR');
  assert.match(bad.error, /bad jql/);
});

// ---- stalled-days logic ----
test('daysBetween counts whole days since the last Jira update', () => {
  assert.equal(daysBetween('2026-12-18T09:00:00.000+0000', NOW), 0);
  assert.equal(daysBetween('2026-12-11T12:00:00.000+0000', NOW), 7);
  assert.equal(daysBetween('2026-12-11T12:00:01.000+0000', NOW), 6);
  assert.equal(daysBetween('not a date', NOW), 0);
  assert.equal(daysBetween('2027-01-01T00:00:00Z', NOW), 0, 'never negative');
});

test('daysOverdue / daysUntil compare the closing date with today (UTC dates)', () => {
  assert.equal(daysOverdue('2026-12-15', NOW), 3);
  assert.equal(daysOverdue('2026-12-18', NOW), 0);
  assert.equal(daysOverdue('2026-12-25', NOW), 0);
  assert.equal(daysOverdue(null, NOW), 0);
  assert.equal(daysUntil('2026-12-25', NOW), 7);
  assert.equal(daysUntil('2026-12-15', NOW), -3);
  assert.equal(daysUntil(undefined, NOW), null);
});

test('a deal is stalled after 7 days without an update, or once its closing date has passed', () => {
  const idle7 = issue('D-1', 'Idle', { category: 'indeterminate', assignee: 'Ann', updated: '2026-12-11T12:00:00.000+0000' });
  const idle6 = issue('D-2', 'Fresh', { category: 'indeterminate', assignee: 'Ann', updated: '2026-12-12T12:00:00.000+0000' });
  const late = issue('D-3', 'Late', { category: 'indeterminate', assignee: 'Ann', due: '2026-12-17' });
  const closed = issue('D-4', 'Closed', { category: 'done', assignee: 'Ann', updated: '2026-11-01T00:00:00.000+0000', due: '2026-11-02' });
  const { deals } = buildPortfolio([idle7, idle6, late, closed], [], NOW);
  const byKey = Object.fromEntries(deals.map((d) => [d.key, d]));
  assert.equal(byKey['D-1'].status, 'STALLED');
  assert.match(byKey['D-1'].stalledReasons[0], /No update in Jira for 7 days/);
  assert.notEqual(byKey['D-2'].status, 'STALLED');
  assert.equal(byKey['D-3'].status, 'STALLED');
  assert.match(byKey['D-3'].stalledReasons[0], /Closing date passed 1 day ago/);
  assert.equal(byKey['D-4'].status, 'DONE');
  assert.deepEqual(byKey['D-4'].stalledReasons, [], 'a finished deal is never stalled');
  // The threshold is adjustable.
  assert.equal(stalledReasons(byKey['D-2'], 5).length, 1);
  assert.equal(stalledReasons(byKey['D-2'], 7).length, 0);
});

// ---- mapping ----
const deal1 = issue('DH-1', 'Plot 42', {
  category: 'indeterminate', assignee: 'Priya', due: '2026-12-15',
  links: [isBlockedBy('DH-9', 'new', 'KYC pending'), isBlockedBy('DH-8', 'done', 'Old blocker'), relatesTo('DH-5')]
});
const deal2 = issue('DH-2', 'Flat 304', { category: 'indeterminate', assignee: 'Rahul', due: '2026-12-30' });
const deal3 = issue('DH-3', 'Plot 18', { category: 'new', due: '2027-02-01' });
const handoffLinked = issue('DH-5', 'Handoff to Legal', { category: 'new', assignee: 'Lena', labels: ['handoff'], links: [relatesTo('DH-1')] });
const handoffSub = issue('DH-6', 'Handoff subtask', { category: 'indeterminate', labels: ['handoff'], parent: 'DH-2' });
const handoffDone = issue('DH-7', 'Old handoff', { category: 'done', labels: ['handoff'], links: [relatesTo('DH-9999')] });
const handoffLoose = issue('DH-10', 'Loose handoff', { category: 'new', labels: ['handoff'] });

test('mapping: blockers come from "is blocked by" links to open issues only', () => {
  const { deals } = buildPortfolio([deal1], [], NOW);
  assert.deepEqual(deals[0].blockers.map((b) => b.key), ['DH-9']);
  assert.equal(deals[0].assignee, 'Priya');
  assert.equal(deals[0].daysOverdue, 3);
});

test('mapping: a handoff belongs to a deal by issue link OR by being its subtask', () => {
  const { deals } = buildPortfolio([deal1, deal2, deal3], [handoffLinked, handoffSub], NOW);
  const byKey = Object.fromEntries(deals.map((d) => [d.key, d]));
  assert.deepEqual(byKey['DH-1'].handoffs.map((h) => h.key), ['DH-5']);
  assert.equal(byKey['DH-1'].handoffStatus, 'AWAITING_ACCEPTANCE');
  assert.deepEqual(byKey['DH-2'].handoffs.map((h) => h.key), ['DH-6']);
  assert.equal(byKey['DH-2'].handoffStatus, 'ACCEPTED');
  assert.equal(byKey['DH-3'].handoffStatus, 'NO_HANDOFF');
});

test('classification and next action are derived from Jira data only', () => {
  const { deals } = buildPortfolio([deal1, deal2, deal3], [handoffLinked, handoffSub], NOW);
  const byKey = Object.fromEntries(deals.map((d) => [d.key, d]));
  assert.equal(byKey['DH-1'].status, 'STALLED');
  assert.match(byKey['DH-1'].nextAction, /Closing date passed 3 day\(s\) ago/);
  assert.equal(byKey['DH-2'].status, 'ON_TRACK', 'owned, no blockers, handoff accepted, closing in 12 days');
  assert.equal(byKey['DH-3'].status, 'AT_RISK', 'no owner');
  // Closing within 7 days makes an otherwise healthy deal at risk.
  const soon = issue('DH-4', 'Soon', { category: 'indeterminate', assignee: 'Ann', due: '2026-12-22' });
  assert.equal(buildPortfolio([soon], [], NOW).deals[0].status, 'AT_RISK');
});

// ---- views ----
function portfolio() {
  const built = buildPortfolio([deal1, deal2, deal3], [handoffLinked, handoffSub, handoffDone, handoffLoose], NOW);
  return { status: 'OK', dataLabel: 'Jira (live)', jql: { deals: OPEN_DEALS_JQL, handoffs: HANDOFFS_JQL }, timestamp: NOW.toISOString(), ...built };
}

test('stalled view lists stalled deals with reasons and honours the threshold', () => {
  const v = stalledDealsView(portfolio());
  assert.equal(v.dataLabel, 'Jira (live)');
  assert.deepEqual(v.deals.map((d) => d.dealRef), ['DH-1']);
  assert.equal(v.deals[0].owner, 'Priya');
  assert.equal(v.threshold, 7);
  assert.equal(stalledDealsView(portfolio(), '30').deals.length, 1, 'overdue deals stay listed with any threshold');
});

test('pending-handoffs view: To Do handoffs of open deals, plus unlinked ones; done handoffs are left out', () => {
  const v = pendingHandoffsView(portfolio());
  assert.deepEqual(v.handoffs.map((h) => h.handoffKey).sort(), ['DH-10', 'DH-5']);
  const linked = v.handoffs.find((h) => h.handoffKey === 'DH-5');
  assert.equal(linked.dealRef, 'DH-1');
  assert.equal(linked.assignee, 'Lena');
  assert.deepEqual(linked.blockers, ['DH-9: KYC pending']);
  assert.equal(v.handoffs.find((h) => h.handoffKey === 'DH-10').dealRef, null);
  assert.equal(pendingHandoffsView(portfolio(), 'nothing matches').pendingCount, 0);
});

test('workload view counts open deals per assignee', () => {
  const v = workloadView(portfolio());
  const byOwner = Object.fromEntries(v.owners.map((o) => [o.owner, o]));
  assert.equal(byOwner.Priya.stalled, 1);
  assert.equal(byOwner.Rahul.atRisk + byOwner.Rahul.active, 1);
  assert.equal(byOwner.Unassigned.deals[0], 'DH-3');
  assert.deepEqual(workloadView(portfolio(), 'rah').owners.map((o) => o.owner), ['Rahul']);
});

// ---- loading from Jira ----
test('loadPortfolio sends exactly the two documented JQL searches, labelled Jira (live)', async () => {
  const { requestJira, calls } = fakeSearch({ [OPEN_DEALS_JQL]: [deal1], [HANDOFFS_JQL]: [handoffLinked] });
  const p = await loadPortfolio(requestJira, NOW);
  assert.equal(p.status, 'OK');
  assert.equal(p.dataLabel, 'Jira (live)');
  assert.deepEqual(calls.map((c) => c.body.jql).sort(), [HANDOFFS_JQL, OPEN_DEALS_JQL].sort());
  assert.ok(calls.every((c) => c.method === 'POST' && c.path === '/rest/api/3/search/jql'), 'reads only');
  assert.equal(p.deals[0].handoffs[0].key, 'DH-5');
});

test('loadPortfolio reports a Jira failure as (error), never as empty or sample data', async () => {
  const p = await loadPortfolio(async () => fail(500), NOW);
  assert.equal(p.status, 'ERROR');
  assert.equal(p.dataLabel, 'Jira (error)');
  assert.ok(!p.deals);
});

test('siteHasDeals distinguishes "no deals at all" from "no open deals"', async () => {
  assert.equal((await siteHasDeals(fakeSearch({ [ANY_DEAL_JQL]: [] }).requestJira)).hasDeals, false);
  assert.equal((await siteHasDeals(fakeSearch({ [ANY_DEAL_JQL]: [deal1] }).requestJira)).hasDeals, true);
});

test('loadDealByKey finds a deal (open or closed) with its handoffs', async () => {
  const handoffJql = 'labels = "handoff" AND (parent = "DH-1" OR issue in linkedIssues("DH-1"))';
  const { requestJira } = fakeSearch({ 'key = "DH-1" AND labels = "deal"': [deal1], [handoffJql]: [handoffLinked] });
  const r = await loadDealByKey(requestJira, 'dh-1', NOW);
  assert.equal(r.status, 'OK');
  assert.equal(r.deal.key, 'DH-1');
  assert.equal(r.deal.handoffStatus, 'AWAITING_ACCEPTANCE');
  const view = dealStatusView(r);
  assert.equal(view.dataLabel, 'Jira (live)');
  assert.equal(view.owner, 'Priya');
  assert.deepEqual(view.blockers, ['DH-9: KYC pending']);
});

test('loadDealByKey follows a handoff to its deal', async () => {
  const { requestJira } = fakeSearch({
    'key = "DH-5" AND labels = "deal"': [],
    'key = "DH-5" AND labels = "handoff"': [handoffLinked],
    'key in ("DH-1") AND labels = "deal"': [deal1],
    'labels = "handoff" AND (parent = "DH-1" OR issue in linkedIssues("DH-1"))': [handoffLinked]
  });
  const r = await loadDealByKey(requestJira, 'DH-5', NOW);
  assert.equal(r.status, 'OK');
  assert.equal(r.viaHandoff, 'DH-5');
  assert.equal(r.deal.key, 'DH-1');
});

test('loadDealByKey: not a deal, bad key, Jira error', async () => {
  const none = fakeSearch({ 'key = "DH-3" AND labels = "deal"': [], 'key = "DH-3" AND labels = "handoff"': [] });
  const nf = await loadDealByKey(none.requestJira, 'DH-3', NOW);
  assert.equal(nf.status, 'NOT_FOUND');
  assert.match(nf.message, /no "deal" label/);
  assert.equal((await loadDealByKey(none.requestJira, 'x" OR 1=1', NOW)).status, 'ERROR');
  assert.equal(none.calls.length, 2, 'a malformed key never reaches JQL');
  const err = await loadDealByKey(async () => fail(403), 'DH-3', NOW);
  assert.equal(err.dataLabel, 'Jira (error)');
});
