// ============================================================
// Rovo action handlers (framework-free).
//
// A Forge Rovo action function is called as `handler(payload, context)`:
//   - `payload` holds the action inputs by name (e.g. payload.days)
//   - `context.principal.accountId` is the user talking to the agent
// It does NOT use @forge/resolver, so there is no `functionKey`.
//
// Every action is READ-ONLY. create-followup-task only returns a draft.
// ============================================================
import {
  getStalledDeals,
  getPendingHandoffs,
  getSampleTeamWorkload,
  getDealStatus,
  draftFollowupTask
} from './sample-data.js';
import { fetchMyWorkload } from './twg.js';

// `requestTwg` is injected so tests can pass a fake.
export function createActions(requestTwg) {
  return {
    getStalledDeals: async (payload = {}) => getStalledDeals(payload.days),

    getPendingHandoffs: async (payload = {}) => getPendingHandoffs(payload.stage),

    // TWG-backed: the caller's real teams and assigned work, plus the
    // clearly labelled sample deal workload.
    getTeamWorkload: async (payload = {}, context = {}) => ({
      teamworkGraph: await fetchMyWorkload(requestTwg, context?.principal?.accountId),
      sampleDeals: getSampleTeamWorkload(payload.teamName)
    }),

    getDealStatus: async (payload = {}) => getDealStatus(payload.dealRef),

    createFollowupTask: async (payload = {}) => draftFollowupTask(payload)
  };
}
