// Resolver definitions shared by the Control Center and the issue panel.
// The Custom UI front end calls these with `invoke('<name>', payload)`.
import * as resolverModule from '@forge/resolver';
import { unwrapDefault } from './interop.js';
import {
  getStalledDeals,
  getPendingHandoffs,
  getSampleTeamWorkload,
  getDealStatus
} from './sample-data.js';
import { fetchMyWorkload, fetchLinkedWork } from './twg.js';

// See interop.js: guarantees we get the Resolver class, not the module object.
const Resolver = unwrapDefault(resolverModule);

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
