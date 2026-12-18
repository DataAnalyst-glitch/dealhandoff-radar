// ============================================================
// Deals and handoffs, read from Jira (the single source of truth).
//
// Data model (uses ONLY standard Jira fields, no custom fields, no project key):
//   - A DEAL    is a Jira issue labelled "deal".
//   - A HANDOFF is a Jira issue labelled "handoff". It belongs to a deal when it
//     is a subtask of the deal OR is linked to the deal with any issue link.
//   - A BLOCKER is an open issue the deal "is blocked by" (link type "Blocks").
//
// Fields used: status (+ status category), assignee, duedate (closing date),
// updated (last activity), statuscategorychangedate (time in current stage),
// issuelinks and parent.
//
// Everything here runs as the CURRENT USER (api.asUser().requestJira), so Jira
// only returns issues that user is allowed to see. The request function is
// injected so the code can be unit-tested without a Forge runtime.
// Every response is labelled "Jira (live)" on success or "Jira (error)" on
// failure; a failure is never replaced by made-up data.
// ============================================================
import { send, normaliseIssueKey, JSON_HEADERS } from './jira.js';

export const JIRA_LIVE_LABEL = 'Jira (live)';
export const JIRA_ERROR_LABEL = 'Jira (error)';

export const DEAL_LABEL = 'deal';
export const HANDOFF_LABEL = 'handoff';

// A deal with no Jira update for this many days counts as stalled.
export const DEFAULT_STALLED_DAYS = 7;
// A deal closing within this many days (and not overdue) is "at risk" if it has other warning signs.
export const CLOSING_SOON_DAYS = 7;

// ---- JQL (exported so tests and the verification table can show them) ----
// Open deals only (status category is not Done).
export const OPEN_DEALS_JQL = `labels = "${DEAL_LABEL}" AND statusCategory != Done ORDER BY created ASC`;
// Every handoff, open or finished (a finished handoff tells us a deal's handoff is complete).
export const HANDOFFS_JQL = `labels = "${HANDOFF_LABEL}" ORDER BY created ASC`;
// Any deal at all, used only to tell "no deals yet" apart from "all deals are closed".
export const ANY_DEAL_JQL = `labels = "${DEAL_LABEL}"`;

// Jira fields requested for every search.
export const ISSUE_FIELDS = [
  'summary',
  'status',
  'assignee',
  'duedate',
  'updated',
  'statuscategorychangedate',
  'issuelinks',
  'parent',
  'labels',
  'project'
];

// Search results are paged (nextPageToken). 10 pages x 100 issues is a safety cap;
// if it is hit the response says `truncated: true` instead of silently dropping deals.
const PAGE_SIZE = 100;
const MAX_PAGES = 10;

const DAY_MS = 24 * 60 * 60 * 1000;

// ------------------------------------------------------------
// Reading from Jira
// ------------------------------------------------------------

// Runs a JQL search and follows nextPageToken until every page is read.
// Returns { status: 'OK', issues, truncated } or { status: 'ERROR', error }.
export async function searchAll(requestJira, jql, fields = ISSUE_FIELDS, maxPages = MAX_PAGES) {
  const issues = [];
  let nextPageToken;
  for (let page = 0; page < maxPages; page++) {
    const result = await send(requestJira, 'search', '/rest/api/3/search/jql', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ jql, fields, maxResults: PAGE_SIZE, ...(nextPageToken ? { nextPageToken } : {}) })
    });
    if (result.status !== 'OK') {
      const detail = (result.jiraMessages || []).join(' ');
      return { status: 'ERROR', error: [result.message, detail].filter(Boolean).join(' ') };
    }
    issues.push(...(result.body?.issues || []));
    nextPageToken = result.body?.nextPageToken;
    if (!nextPageToken) return { status: 'OK', issues, truncated: false };
  }
  return { status: 'OK', issues, truncated: true };
}

// ------------------------------------------------------------
// Mapping Jira JSON -> compact objects
// ------------------------------------------------------------

// Whole days between two instants, never negative.
export function daysBetween(fromIso, now) {
  const from = Date.parse(fromIso);
  if (Number.isNaN(from)) return 0;
  return Math.max(0, Math.floor((now.getTime() - from) / DAY_MS));
}

// Whole days a closing date (YYYY-MM-DD) is in the past. 0 when today or in the future.
export function daysOverdue(dueDate, now) {
  if (typeof dueDate !== 'string') return 0;
  const due = Date.parse(`${dueDate}T00:00:00Z`);
  if (Number.isNaN(due)) return 0;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.max(0, Math.floor((today - due) / DAY_MS));
}

// Whole days until a closing date. Negative when overdue, null without a date.
export function daysUntil(dueDate, now) {
  if (typeof dueDate !== 'string') return null;
  const due = Date.parse(`${dueDate}T00:00:00Z`);
  if (Number.isNaN(due)) return null;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((due - today) / DAY_MS);
}

// The fields shared by deals, handoffs and blockers.
function baseIssue(issue) {
  const f = issue.fields || {};
  return {
    // Numeric Jira issue id (needed to build the Teamwork Graph ARI) and the
    // assignee's accountId (needed to look the person up in Teamwork Graph).
    id: issue.id || null,
    key: issue.key,
    title: f.summary || issue.key,
    project: f.project?.key || null,
    stage: f.status?.name || 'Unknown',
    // Jira groups every status into one of three categories: new (To Do),
    // indeterminate (In Progress) and done.
    statusCategory: f.status?.statusCategory?.key || 'new',
    assignee: f.assignee?.displayName || null,
    assigneeId: f.assignee?.accountId || null,
    labels: Array.isArray(f.labels) ? f.labels : []
  };
}

// Issues this issue points at: its parent plus every issue link.
// For the "Blocks" link type, Jira puts the OTHER issue in `inwardIssue` when this
// issue "is blocked by" it, and in `outwardIssue` when this issue "blocks" it.
export function readRelations(issue) {
  const f = issue.fields || {};
  const related = [];
  if (f.parent?.key) related.push({ key: f.parent.key, kind: 'parent', issue: f.parent });
  for (const link of f.issuelinks || []) {
    const isBlocks = link.type?.name === 'Blocks';
    if (link.inwardIssue) {
      related.push({ key: link.inwardIssue.key, kind: isBlocks ? 'blockedBy' : 'link', issue: link.inwardIssue });
    }
    if (link.outwardIssue) {
      related.push({ key: link.outwardIssue.key, kind: isBlocks ? 'blocks' : 'link', issue: link.outwardIssue });
    }
  }
  return related;
}

function handoffStatusOf(statusCategory) {
  if (statusCategory === 'done') return 'COMPLETED';
  if (statusCategory === 'indeterminate') return 'ACCEPTED';
  return 'AWAITING_ACCEPTANCE';
}

// A handoff issue. `refs` are the keys of every issue it points at; the deal
// matching happens later, once all open deals are known.
export function toHandoff(issue) {
  return {
    ...baseIssue(issue),
    handoffStatus: handoffStatusOf(baseIssue(issue).statusCategory),
    refs: readRelations(issue).map((r) => r.key)
  };
}

// Rolls a deal's handoffs up into one status.
export function rollUpHandoffStatus(handoffs) {
  if (handoffs.length === 0) return 'NO_HANDOFF';
  if (handoffs.some((h) => h.handoffStatus === 'AWAITING_ACCEPTANCE')) return 'AWAITING_ACCEPTANCE';
  if (handoffs.some((h) => h.handoffStatus === 'ACCEPTED')) return 'ACCEPTED';
  return 'COMPLETED';
}

// The reasons a deal counts as stalled (empty list = not stalled).
// Rule: open AND (no Jira update for `threshold` days OR closing date passed).
export function stalledReasons(deal, threshold = DEFAULT_STALLED_DAYS) {
  const reasons = [];
  if (deal.statusCategory === 'done') return reasons;
  if (deal.daysStalled >= threshold) reasons.push(`No update in Jira for ${deal.daysStalled} days`);
  if (deal.daysOverdue > 0) {
    reasons.push(`Closing date passed ${deal.daysOverdue} day${deal.daysOverdue === 1 ? '' : 's'} ago (${deal.dueDate})`);
  }
  return reasons;
}

// One short, deterministic suggestion built only from what Jira says.
export function suggestNextAction(deal) {
  if (deal.statusCategory === 'done') return 'Deal is closed. No action needed.';
  if (!deal.assignee) return `Assign an owner to ${deal.key}.`;
  if (deal.daysOverdue > 0) {
    return `Closing date passed ${deal.daysOverdue} day(s) ago: confirm a new closing date with ${deal.assignee}.`;
  }
  if (deal.blockers.length > 0) return `Resolve blocker ${deal.blockers[0].key}: ${deal.blockers[0].title}.`;
  const waiting = deal.handoffs.find((h) => h.handoffStatus === 'AWAITING_ACCEPTANCE');
  if (waiting) return `Ask ${waiting.assignee || 'the receiving person'} to accept handoff ${waiting.key}.`;
  if (deal.handoffStatus === 'NO_HANDOFF' && deal.statusCategory === 'indeterminate') {
    return `No handoff is linked to ${deal.key}: create one and link it.`;
  }
  if (deal.stalledReasons.length > 0) return `Ask ${deal.assignee} for a status update.`;
  return 'No action needed.';
}

// Classifies an open deal: STALLED, AT_RISK or ON_TRACK (DONE for closed deals).
export function classifyDeal(deal) {
  if (deal.statusCategory === 'done') return 'DONE';
  if (deal.stalledReasons.length > 0) return 'STALLED';
  const closingSoon = deal.daysUntilDue !== null && deal.daysUntilDue <= CLOSING_SOON_DAYS;
  if (!deal.assignee || deal.blockers.length > 0 || deal.handoffStatus === 'AWAITING_ACCEPTANCE' || closingSoon) {
    return 'AT_RISK';
  }
  return 'ON_TRACK';
}

// Builds one deal object from its Jira issue and the handoff objects that point at it.
export function toDeal(issue, handoffs, now) {
  const base = baseIssue(issue);
  const f = issue.fields || {};
  const ownHandoffs = handoffs.filter((h) => h.refs.includes(issue.key));
  // Blockers = issues this deal "is blocked by" that are still open. Handoffs are
  // not blockers (they have their own status), so they are left out.
  const blockers = readRelations(issue)
    .filter((r) => r.kind === 'blockedBy')
    .filter((r) => r.issue.fields?.status?.statusCategory?.key !== 'done')
    .filter((r) => !(r.issue.fields?.labels || []).includes(HANDOFF_LABEL))
    .filter((r) => !handoffs.some((h) => h.key === r.key))
    .map((r) => ({ key: r.key, title: r.issue.fields?.summary || r.key, stage: r.issue.fields?.status?.name || 'Unknown' }));
  const deal = {
    ...base,
    dueDate: f.duedate || null,
    lastActivity: f.updated || null,
    stageSince: f.statuscategorychangedate || null,
    daysStalled: f.updated ? daysBetween(f.updated, now) : 0,
    daysInStage: f.statuscategorychangedate ? daysBetween(f.statuscategorychangedate, now) : 0,
    daysOverdue: daysOverdue(f.duedate, now),
    daysUntilDue: daysUntil(f.duedate, now),
    blockers,
    handoffs: ownHandoffs.map((h) => ({ key: h.key, title: h.title, stage: h.stage, assignee: h.assignee, handoffStatus: h.handoffStatus })),
    handoffStatus: rollUpHandoffStatus(ownHandoffs)
  };
  deal.stalledReasons = stalledReasons(deal);
  deal.status = classifyDeal(deal);
  deal.nextAction = suggestNextAction(deal);
  return deal;
}

// Turns the raw search results into deals and handoffs.
// Pure function: the same Jira JSON and `now` always give the same result.
export function buildPortfolio(dealIssues, handoffIssues, now = new Date()) {
  const handoffs = handoffIssues.map(toHandoff);
  const deals = dealIssues.map((issue) => toDeal(issue, handoffs, now));
  return { deals, handoffs };
}

// Loads every open deal and every handoff the current user can see.
export async function loadPortfolio(requestJira, now = new Date()) {
  const [dealsResult, handoffsResult] = await Promise.all([
    searchAll(requestJira, OPEN_DEALS_JQL),
    searchAll(requestJira, HANDOFFS_JQL)
  ]);
  const failed = [dealsResult, handoffsResult].find((r) => r.status !== 'OK');
  if (failed) {
    return { status: 'ERROR', dataLabel: JIRA_ERROR_LABEL, error: `Could not read deals from Jira: ${failed.error}` };
  }
  return {
    status: 'OK',
    dataLabel: JIRA_LIVE_LABEL,
    jql: { deals: OPEN_DEALS_JQL, handoffs: HANDOFFS_JQL },
    truncated: dealsResult.truncated || handoffsResult.truncated,
    ...buildPortfolio(dealsResult.issues, handoffsResult.issues, now),
    timestamp: now.toISOString()
  };
}

// True when the site has no deal issues at all (open or closed). Reads one issue.
export async function siteHasDeals(requestJira) {
  const result = await searchAll(requestJira, ANY_DEAL_JQL, ['summary'], 1);
  // Only ask for one page; we just need to know whether a first issue exists.
  if (result.status !== 'OK') return result;
  return { status: 'OK', hasDeals: result.issues.length > 0 };
}

// Loads ONE deal by key (open or closed), together with its handoffs.
// If the key is a handoff, its deal is returned instead and `viaHandoff` says so.
export async function loadDealByKey(requestJira, rawKey, now = new Date()) {
  const key = normaliseIssueKey(rawKey);
  if (!key) {
    return { status: 'ERROR', dataLabel: JIRA_ERROR_LABEL, error: `"${rawKey}" is not a Jira issue key such as PROJ-123.` };
  }
  const dealJql = (k) => `key = "${k}" AND labels = "${DEAL_LABEL}"`;
  const handoffJql = (k) => `labels = "${HANDOFF_LABEL}" AND (parent = "${k}" OR issue in linkedIssues("${k}"))`;

  let dealKey = key;
  let viaHandoff = null;
  let found = await searchAll(requestJira, dealJql(dealKey));
  if (found.status === 'OK' && found.issues.length === 0) {
    // Not a deal. Maybe a handoff: if so, follow it to its deal.
    const asHandoff = await searchAll(requestJira, `key = "${key}" AND labels = "${HANDOFF_LABEL}"`);
    if (asHandoff.status === 'OK' && asHandoff.issues.length > 0) {
      const refs = toHandoff(asHandoff.issues[0]).refs.filter((r) => normaliseIssueKey(r));
      if (refs.length > 0) {
        const deals = await searchAll(requestJira, `key in (${refs.map((r) => `"${r}"`).join(', ')}) AND labels = "${DEAL_LABEL}"`);
        if (deals.status === 'OK' && deals.issues.length > 0) {
          viaHandoff = key;
          dealKey = deals.issues[0].key;
          found = { status: 'OK', issues: [deals.issues[0]] };
        }
      }
    } else if (asHandoff.status !== 'OK') {
      found = asHandoff;
    }
  }
  if (found.status !== 'OK') {
    return { status: 'ERROR', dataLabel: JIRA_ERROR_LABEL, error: `Could not read ${key} from Jira: ${found.error}` };
  }
  if (found.issues.length === 0) {
    return {
      status: 'NOT_FOUND',
      dataLabel: JIRA_LIVE_LABEL,
      message: `${key} is not a deal: it has no "${DEAL_LABEL}" label (or you cannot see it).`
    };
  }
  const handoffsResult = await searchAll(requestJira, handoffJql(dealKey));
  if (handoffsResult.status !== 'OK') {
    return { status: 'ERROR', dataLabel: JIRA_ERROR_LABEL, error: `Could not read handoffs from Jira: ${handoffsResult.error}` };
  }
  const handoffs = handoffsResult.issues.map(toHandoff);
  return {
    status: 'OK',
    dataLabel: JIRA_LIVE_LABEL,
    jql: { deal: dealJql(dealKey), handoffs: handoffJql(dealKey) },
    viaHandoff,
    deal: toDeal(found.issues[0], handoffs, now),
    timestamp: now.toISOString()
  };
}

// ------------------------------------------------------------
// Views: the shapes returned to the Control Center and the Rovo agent.
// All are pure functions of a loaded portfolio.
// ------------------------------------------------------------

const labelled = (portfolio, body) => ({
  dataLabel: portfolio.dataLabel,
  jql: portfolio.jql,
  ...(portfolio.truncated ? { truncated: true, note: 'More than the safety cap of issues exist; results are partial.' } : {}),
  timestamp: portfolio.timestamp,
  ...body
});

// Deals that are stalled: no Jira update for `days` days, or closing date passed.
export function stalledDealsView(portfolio, days) {
  const threshold = parseInt(days, 10) || DEFAULT_STALLED_DAYS;
  const deals = portfolio.deals
    .map((d) => ({ deal: d, reasons: stalledReasons(d, threshold) }))
    .filter((x) => x.reasons.length > 0)
    .map(({ deal: d, reasons }) => ({
      dealRef: d.key,
      title: d.title,
      stage: d.stage,
      owner: d.assignee || 'UNASSIGNED',
      daysStalled: d.daysStalled,
      dueDate: d.dueDate,
      stalledReasons: reasons,
      handoffStatus: d.handoffStatus,
      nextAction: d.nextAction
    }));
  return labelled(portfolio, { stalledCount: deals.length, threshold, deals });
}

// Handoffs still waiting to be accepted (status category "To Do"), optionally filtered by stage.
export function pendingHandoffsView(portfolio, stage) {
  const filter = typeof stage === 'string' ? stage.toLowerCase() : '';
  const dealsByKey = new Map(portfolio.deals.map((d) => [d.key, d]));
  let pending = portfolio.handoffs
    .filter((h) => h.handoffStatus === 'AWAITING_ACCEPTANCE')
    .map((h) => {
      const deal = h.refs.map((r) => dealsByKey.get(r)).find(Boolean) || null;
      return { handoff: h, deal, orphan: h.refs.length === 0 };
    })
    // Keep handoffs of open deals, and handoffs not linked to anything at all.
    .filter((x) => x.deal || x.orphan);
  if (filter) pending = pending.filter((x) => (x.deal?.stage || '').toLowerCase().includes(filter));
  return labelled(portfolio, {
    pendingCount: pending.length,
    handoffs: pending.map(({ handoff: h, deal }) => ({
      handoffKey: h.key,
      dealRef: deal ? deal.key : null,
      title: deal ? deal.title : h.title,
      handoffTitle: h.title,
      stage: deal ? deal.stage : h.stage,
      assignee: h.assignee || 'UNASSIGNED',
      handoffStatus: h.handoffStatus,
      blockers: deal ? deal.blockers.map((b) => `${b.key}: ${b.title}`) : [],
      nextAction: deal ? deal.nextAction : `Link ${h.key} to its deal.`
    }))
  });
}

// Open deals per owner (assignee), optionally filtered by name.
export function workloadView(portfolio, ownerName) {
  const filter = typeof ownerName === 'string' ? ownerName.toLowerCase() : '';
  const byOwner = {};
  for (const d of portfolio.deals) {
    const owner = d.assignee || 'Unassigned';
    if (!byOwner[owner]) byOwner[owner] = { active: 0, stalled: 0, atRisk: 0, deals: [] };
    if (d.status === 'STALLED') byOwner[owner].stalled++;
    else if (d.status === 'AT_RISK') byOwner[owner].atRisk++;
    else byOwner[owner].active++;
    byOwner[owner].deals.push(d.key);
  }
  let owners = Object.entries(byOwner).map(([owner, data]) => ({ owner, ...data }));
  if (filter) owners = owners.filter((o) => o.owner.toLowerCase().includes(filter));
  owners.sort((a, b) => a.owner.localeCompare(b.owner));
  return labelled(portfolio, { owners });
}

// The full status of one deal, as returned by loadDealByKey.
export function dealStatusView(loaded) {
  if (loaded.status !== 'OK') return loaded;
  const d = loaded.deal;
  return {
    status: d.status,
    dataLabel: loaded.dataLabel,
    jql: loaded.jql,
    viaHandoff: loaded.viaHandoff,
    dealRef: d.key,
    title: d.title,
    stage: d.stage,
    owner: d.assignee || 'UNASSIGNED',
    dueDate: d.dueDate,
    handoffStatus: d.handoffStatus,
    handoffs: d.handoffs,
    daysStalled: d.daysStalled,
    daysInStage: d.daysInStage,
    stalledReasons: d.stalledReasons,
    blockers: d.blockers.map((b) => `${b.key}: ${b.title}`),
    nextAction: d.nextAction,
    lastActivity: d.lastActivity,
    humanReviewRequired: true,
    timestamp: loaded.timestamp
  };
}
