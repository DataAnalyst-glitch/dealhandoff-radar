// Resolver definitions shared by the Control Center and the issue panel.
// The Custom UI front end calls these with `invoke('<name>', payload)`.
import Resolver from '@forge/resolver';
import {
  getStalledDeals,
  getPendingHandoffs,
  getSampleTeamWorkload,
  getDealStatus
} from './sample-data.js';
import { fetchMyWorkload, fetchLinkedWork } from './twg.js';

export function createResolver(requestTwg) {
  const resolver = new Resolver();

  // ---- SAMPLE DATA ----
  resolver.define('get-stalled-deals', ({ payload }) => getStalledDeals(payload?.days));
  resolver.define('get-pending-handoffs', ({ payload }) => getPendingHandoffs(payload?.stage));
  resolver.define('get-team-workload', ({ payload }) => getSampleTeamWorkload(payload?.teamName));
  resolver.define('get-deal-status', ({ payload }) => getDealStatus(payload?.dealRef));

  // ---- LIVE Teamwork Graph (runs as the current user) ----
  resolver.define('get-twg-workload', ({ context }) =>
    fetchMyWorkload(requestTwg, context.accountId)
  );
  resolver.define('get-twg-linked-work', ({ context }) =>
    fetchLinkedWork(requestTwg, context.cloudId, context.extension?.issue?.id)
  );

  return resolver;
}
