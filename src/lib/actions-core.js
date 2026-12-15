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
//             get-deal-status, get-linked-work
//   ANALYSIS  analyze-deal-risk, analyze-handoff-bottlenecks
//             (read-only, deterministic, no outside calls)
//   WRITE     create-follow-up-task (actionVerb CREATE),
//             add-handoff-comment   (actionVerb UPDATE)
//             Rovo asks the user to confirm these before they run.
//             They only create one Task / add one comment, as the user.
// ============================================================
import {
  SAMPLE_DEALS,
  SAMPLE_LABEL,
  SAMPLE_DISCLAIMER,
  getStalledDeals,
  getPendingHandoffs,
  getSampleTeamWorkload,
  getDealStatus,
  findDeal
} from './sample-data.js';
import { fetchMyWorkload, fetchLinkedWork, TWG_ERROR_LABEL } from './twg.js';
import { resolveCloudId } from './cloud-id.js';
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

// `requestTwg(query, variables)` and `requestJira(path, options)` are injected
// so tests can pass fakes; in production both run as the current user.
export function createActions(requestTwg, requestJira) {
  return {
    // ---------------- READ ----------------
    getStalledDeals: async (payload = {}) => getStalledDeals(payload.days),

    getPendingHandoffs: async (payload = {}) => getPendingHandoffs(payload.stage),

    // TWG-backed: the caller's real teams and assigned work, plus the
    // clearly labelled sample deal workload.
    getTeamWorkload: async (payload = {}, context = {}) => ({
      teamworkGraph: await fetchMyWorkload(requestTwg, context?.principal?.accountId),
      sampleDeals: getSampleTeamWorkload(payload.teamName)
    }),

    getDealStatus: async (payload = {}) => getDealStatus(payload.dealRef),

    // Live: work linked to, blocking or blocked by a Jira issue.
    getLinkedWork: async (payload = {}, context = {}) => {
      const issueKey = normaliseIssueKey(payload.issueKey);
      if (!issueKey) return invalid('issueKey must look like PROJ-123.');
      const linked = await linkedWorkForKey(requestTwg, requestJira, issueKey, context);
      return { issueKey, ...linked };
    },

    // ---------------- ANALYSIS (read-only) ----------------
    analyzeDealRisk: async (payload = {}, context = {}) => {
      const deal = findDeal(payload.dealId);
      if (!deal) {
        return {
          status: 'NOT_FOUND',
          dataLabel: SAMPLE_LABEL,
          message: `No sample deal matches "${payload.dealId}". Sample deals: ${SAMPLE_DEALS.map((d) => d.id).join(', ')}.`
        };
      }
      // Optional live input. Sample deal ids are not real Jira issues, so this
      // often errors; that is reported, never hidden, and never blocks the analysis.
      const linkedWork = await linkedWorkForKey(requestTwg, requestJira, deal.id, context);
      const risk = scoreDealRisk(deal, linkedWork);
      return {
        dealRef: deal.id,
        title: deal.title,
        riskLevel: risk.level,
        riskScore: risk.score,
        reasons: risk.reasons,
        suggestedNextStep: deal.nextAction,
        humanReviewRequired: true,
        sources: {
          deal: { dataLabel: SAMPLE_LABEL, disclaimer: SAMPLE_DISCLAIMER },
          linkedWork:
            linkedWork.status === 'OK'
              ? { dataLabel: linkedWork.dataLabel, items: linkedWork.items }
              : { dataLabel: linkedWork.dataLabel, status: 'ERROR', error: linkedWork.error || linkedWork.message }
        }
      };
    },

    analyzeBottlenecks: async (payload = {}, context = {}) => {
      const twg = await fetchMyWorkload(requestTwg, context?.principal?.accountId);
      const live =
        twg.assignedWork?.status === 'OK'
          ? {
              dataLabel: twg.dataLabel,
              assignedWorkCount: twg.assignedWork.items.length,
              byStatus: groupByStatus(twg.assignedWork.items)
            }
          : { dataLabel: twg.dataLabel, status: 'ERROR', error: twg.error || twg.assignedWork?.error || 'Assigned work unavailable.' };
      const byTeam = countHolds(SAMPLE_DEALS, (d) => d.team);
      const byStage = countHolds(SAMPLE_DEALS, (d) => d.stage);
      return {
        sampleDeals: {
          dataLabel: SAMPLE_LABEL,
          disclaimer: SAMPLE_DISCLAIMER,
          topTeam: byTeam[0] || null,
          topStage: byStage[0] || null,
          byTeam,
          byStage
        },
        teamworkGraph: live
      };
    },

    // ---------------- WRITE (Rovo confirms first) ----------------
    // Creates ONE Jira Task labelled `dealhandoff`, described by the deal's
    // suggested next step. Runs as the user, so Jira enforces their permissions.
    createFollowUpTask: async (payload = {}) => {
      const deal = findDeal(payload.dealRef);
      if (!deal) return invalid(`No sample deal matches "${payload.dealRef}".`);
      const projectKey = normaliseProjectKey(payload.projectKey);
      if (!projectKey) return invalid('projectKey must be a Jira project key such as SCRUM.');
      const summary =
        typeof payload.summary === 'string' && payload.summary.trim()
          ? payload.summary.trim()
          : `Follow up: ${deal.id} - ${deal.title}`;
      const description = [
        `Suggested next step: ${deal.nextAction}`,
        `Deal: ${deal.id} (${deal.stage}, handoff ${deal.handoffStatus}).`,
        `${SAMPLE_LABEL}: the deal details come from fictional sample data.`
      ].join('\n');
      const result = await createTask(requestJira, { projectKey, summary, description });
      return { ...result, dealRef: deal.id };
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
