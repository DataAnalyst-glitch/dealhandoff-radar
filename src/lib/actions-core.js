// ============================================================
// Rovo action handlers (framework-free).
//
// A Forge Rovo action function is called as `handler(payload, context)`:
//   - `payload` holds the action inputs by name (e.g. payload.days)
//   - `context.principal.accountId` is the user talking to the agent
//   - `context.cloudId` MAY identify the Jira site, but Rovo does not reliably
//     send it; see cloud-id.js for the fallback chain
// It does NOT use @forge/resolver, so there is no `functionKey`.
//
// Three groups of actions:
//   READ      get-stalled-deals, get-pending-handoffs, get-team-workload,
//             get-deal-status (all read Jira: deals are issues labelled "deal",
//             handoffs are issues labelled "handoff"), get-linked-work (Teamwork Graph)
//   ANALYSIS  analyze-deal-risk, analyze-handoff-bottlenecks
//             (read-only and deterministic; they read Jira and Teamwork Graph)
//   WRITE     create-follow-up-task (actionVerb CREATE),
//             add-handoff-comment   (actionVerb UPDATE)
//             Rovo asks the user to confirm these before they run.
//             They only create one Task / add one comment, as the user.
// ============================================================
import {
  loadPortfolio,
  loadDealByKey,
  stalledDealsView,
  pendingHandoffsView,
  workloadView,
  dealStatusView
} from './deals.js';
import { fetchMyWorkload, fetchLinkedWork, TWG_ERROR_LABEL } from './twg.js';
import { resolveCloudId } from './cloud-id.js';
import { buildTeamInsights } from './team-graph.js';
import { scoreDealRisk, countHolds, groupByStatus } from './analysis.js';
import {
  normaliseProjectKey,
  normaliseIssueKey,
  lookupIssueId,
  createTask,
  addComment,
  MAX_COMMENT_LENGTH
} from './jira.js';

// Simple validation failure; nothing is sent to Jira.
const invalid = (message) => ({ status: 'ERROR', message: `${message} Nothing was changed.` });

// Resolves a Jira issue key to its Teamwork Graph work items.
// Steps: find the site's cloudId (Rovo does not reliably pass it), look up the
// issue's numeric id, then query the graph. Any failed step returns an
// "(error)" result with the reason; nothing is ever faked.
async function linkedWorkForKey(requestTwg, requestJira, issueKey, context) {
  const site = await resolveCloudId(context, requestJira);
  if (!site.cloudId) {
    return { dataLabel: TWG_ERROR_LABEL, status: 'ERROR', error: site.reason };
  }
  const lookup = await lookupIssueId(requestJira, issueKey);
  if (lookup.status !== 'OK') {
    return {
      dataLabel: TWG_ERROR_LABEL,
      status: 'ERROR',
      error: `Could not look up ${issueKey} in Jira: ${lookup.message}`,
      httpStatus: lookup.httpStatus
    };
  }
  return fetchLinkedWork(requestTwg, site.cloudId, lookup.issueId);
}

// Team-aware picture for Rovo: teams from Teamwork Graph with their stalled deals,
// pending handoffs, blockers and the least-loaded teammate. Returns an
// "(error)" object (never made-up data) when Jira could not be read.
async function teamInsightsFor(requestTwg, requestJira, portfolio, context) {
  if (portfolio.status !== 'OK') return { dataLabel: TWG_ERROR_LABEL, status: 'ERROR', error: 'Deals could not be read from Jira, so teams cannot be matched to them.' };
  const site = await resolveCloudId(context, requestJira);
  return buildTeamInsights(requestTwg, portfolio, site.cloudId);
}

// `requestTwg(query, variables)` and `requestJira(path, options)` are injected
// so tests can pass fakes; in production both run as the current user.
export function createActions(requestTwg, requestJira) {
  return {
    // ---------------- READ ----------------
    // The first three read every deal/handoff the user can see from Jira.
    // If Jira fails the error is returned as it is; nothing is invented.
    getStalledDeals: async (payload = {}) => {
      const portfolio = await loadPortfolio(requestJira);
      return portfolio.status === 'OK' ? stalledDealsView(portfolio, payload.days) : portfolio;
    },

    getPendingHandoffs: async (payload = {}) => {
      const portfolio = await loadPortfolio(requestJira);
      return portfolio.status === 'OK' ? pendingHandoffsView(portfolio, payload.stage) : portfolio;
    },

    // Two clearly separated parts: the caller's real teams and assigned work from
    // Teamwork Graph, and the open deals per owner from Jira.
    getTeamWorkload: async (payload = {}, context = {}) => {
      const [teamworkGraph, portfolio] = await Promise.all([
        fetchMyWorkload(requestTwg, context?.principal?.accountId),
        loadPortfolio(requestJira)
      ]);
      // Team-aware part: same graph helpers as the Control Center "Team Bottleneck" tab.
      const teamInsights = await teamInsightsFor(requestTwg, requestJira, portfolio, context);
      return {
        teamworkGraph,
        teamInsights,
        dealWorkload: portfolio.status === 'OK' ? workloadView(portfolio, payload.teamName) : portfolio
      };
    },

    getDealStatus: async (payload = {}) => dealStatusView(await loadDealByKey(requestJira, payload.dealRef)),

    // Live: work linked to, blocking or blocked by a Jira issue.
    getLinkedWork: async (payload = {}, context = {}) => {
      const issueKey = normaliseIssueKey(payload.issueKey);
      if (!issueKey) return invalid('issueKey must look like PROJ-123.');
      const linked = await linkedWorkForKey(requestTwg, requestJira, issueKey, context);
      return { issueKey, ...linked };
    },

    // ---------------- ANALYSIS (read-only) ----------------
    analyzeDealRisk: async (payload = {}, context = {}) => {
      const loaded = await loadDealByKey(requestJira, payload.dealId);
      if (loaded.status !== 'OK') return loaded;
      const deal = loaded.deal;
      // Optional live input from Teamwork Graph. A failure is reported, never hidden,
      // and never blocks the analysis.
      const linkedWork = await linkedWorkForKey(requestTwg, requestJira, deal.key, context);
      const risk = scoreDealRisk(deal, linkedWork);
      return {
        dealRef: deal.key,
        title: deal.title,
        riskLevel: risk.level,
        riskScore: risk.score,
        reasons: risk.reasons,
        suggestedNextStep: deal.nextAction,
        humanReviewRequired: true,
        sources: {
          deal: { dataLabel: loaded.dataLabel, jql: loaded.jql },
          linkedWork:
            linkedWork.status === 'OK'
              ? { dataLabel: linkedWork.dataLabel, items: linkedWork.items }
              : { dataLabel: linkedWork.dataLabel, status: 'ERROR', error: linkedWork.error || linkedWork.message }
        }
      };
    },

    analyzeBottlenecks: async (payload = {}, context = {}) => {
      const [twg, portfolio] = await Promise.all([
        fetchMyWorkload(requestTwg, context?.principal?.accountId),
        loadPortfolio(requestJira)
      ]);
      const live =
        twg.assignedWork?.status === 'OK'
          ? {
              dataLabel: twg.dataLabel,
              assignedWorkCount: twg.assignedWork.items.length,
              byStatus: groupByStatus(twg.assignedWork.items)
            }
          : { dataLabel: twg.dataLabel, status: 'ERROR', error: twg.error || twg.assignedWork?.error || 'Assigned work unavailable.' };
      let jiraDeals = portfolio;
      if (portfolio.status === 'OK') {
        const byOwner = countHolds(portfolio.deals, (d) => d.assignee);
        const byStage = countHolds(portfolio.deals, (d) => d.stage);
        jiraDeals = {
          dataLabel: portfolio.dataLabel,
          jql: portfolio.jql,
          openDeals: portfolio.deals.length,
          topOwner: byOwner[0] || null,
          topStage: byStage[0] || null,
          byOwner,
          byStage
        };
      }
      // Which TEAM is the bottleneck, and what blocks its stalled deals (Teamwork Graph).
      const teamInsights = await teamInsightsFor(requestTwg, requestJira, portfolio, context);
      return { jiraDeals, teamworkGraph: live, teamInsights };
    },

    // ---------------- WRITE (Rovo confirms first) ----------------
    // Creates ONE Jira Task labelled `dealhandoff`, described by the deal's
    // suggested next step. Runs as the user, so Jira enforces their permissions.
    // Without a named project the task goes into the deal's own project.
    createFollowUpTask: async (payload = {}) => {
      const loaded = await loadDealByKey(requestJira, payload.dealRef);
      if (loaded.status !== 'OK') return invalid(loaded.message || loaded.error || `"${payload.dealRef}" is not a deal.`);
      const deal = loaded.deal;
      const projectKey = payload.projectKey ? normaliseProjectKey(payload.projectKey) : deal.project;
      if (!projectKey) return invalid('projectKey must be a Jira project key such as OPS.');
      const summary =
        typeof payload.summary === 'string' && payload.summary.trim()
          ? payload.summary.trim()
          : `Follow up: ${deal.key} - ${deal.title}`;
      const description = [
        `Suggested next step: ${deal.nextAction}`,
        `Deal: ${deal.key} (${deal.stage}, handoff ${deal.handoffStatus}).`,
        'Created by DealHandoff Radar after the user confirmed it.'
      ].join('\n');
      const result = await createTask(requestJira, { projectKey, summary, description });
      return { ...result, dealRef: deal.key };
    },

    // Adds ONE comment to an existing Jira issue, as the user.
    addHandoffComment: async (payload = {}) => {
      const issueKey = normaliseIssueKey(payload.issueKey);
      if (!issueKey) return invalid('issueKey must look like PROJ-123.');
      const comment = typeof payload.comment === 'string' ? payload.comment.trim() : '';
      if (!comment) return invalid('comment is required.');
      if (comment.length > MAX_COMMENT_LENGTH) {
        return invalid(`comment is longer than ${MAX_COMMENT_LENGTH} characters.`);
      }
      return addComment(requestJira, { issueKey, comment });
    }
  };
}
