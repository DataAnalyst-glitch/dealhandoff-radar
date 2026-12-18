// Resolver definitions shared by the Control Center and the issue panel.
// The Custom UI front end calls these with `invoke('<name>', payload)`.
// Everything runs as the signed-in user (api.asUser()), so Jira and Teamwork
// Graph apply that user's own permissions.
import * as resolverModule from '@forge/resolver';
import { unwrapDefault } from './interop.js';
import {
  loadPortfolio,
  loadDealByKey,
  siteHasDeals,
  stalledDealsView,
  pendingHandoffsView,
  workloadView,
  dealStatusView,
  JIRA_ERROR_LABEL
} from './deals.js';
import { listCreateProjects, loadSampleDeals } from './seed.js';
import { fetchMyWorkload, fetchLinkedWork, TWG_ERROR_LABEL } from './twg.js';
import { buildTeamInsights } from './team-graph.js';

// See interop.js: guarantees we get the Resolver class, not the module object.
const Resolver = unwrapDefault(resolverModule);

// `requestTwg(query, variables)` and `requestJira(path, options)` are injected so tests can pass fakes.
export function createResolver(requestTwg, requestJira) {
  const resolver = new Resolver();

  // ---- Jira (deals = issues labelled "deal", handoffs = issues labelled "handoff") ----

  // One call that feeds all three Control Center tabs, so Jira is searched once.
  // `empty` is true only when the site has NO deal issues at all (open or closed):
  // the UI then offers to load sample deals.
  resolver.define('get-dashboard', async ({ payload }) => {
    const portfolio = await loadPortfolio(requestJira);
    if (portfolio.status !== 'OK') return portfolio;
    let empty = false;
    if (portfolio.deals.length === 0 && portfolio.handoffs.length === 0) {
      const any = await siteHasDeals(requestJira);
      if (any.status !== 'OK') return { status: 'ERROR', dataLabel: JIRA_ERROR_LABEL, error: any.error };
      empty = !any.hasDeals;
    }
    return {
      status: 'OK',
      dataLabel: portfolio.dataLabel,
      empty,
      stalled: stalledDealsView(portfolio, payload?.days),
      handoffs: pendingHandoffsView(portfolio, payload?.stage),
      workload: workloadView(portfolio, payload?.teamName)
    };
  });

  // Team Bottleneck tab + inline "why stalled" / "who has capacity".
  // Loaded separately from get-dashboard so the Jira tabs appear first; the
  // Teamwork Graph calls (capped and batched in team-graph.js) follow.
  resolver.define('get-team-insights', async ({ context }) => {
    const portfolio = await loadPortfolio(requestJira);
    if (portfolio.status !== 'OK') {
      return { dataLabel: TWG_ERROR_LABEL, status: 'ERROR', error: portfolio.error };
    }
    return buildTeamInsights(requestTwg, portfolio, context.cloudId);
  });

  // Deal Intelligence panel: the deal (or the deal of a handoff) behind one issue key.
  resolver.define('get-deal-status', async ({ payload }) =>
    dealStatusView(await loadDealByKey(requestJira, payload?.dealRef))
  );

  // ---- "Load sample deals" (only runs when the user presses the button and confirms) ----
  resolver.define('list-sample-projects', () => listCreateProjects(requestJira));
  resolver.define('seed-sample-deals', ({ payload, context }) =>
    loadSampleDeals(requestJira, { projectKey: payload?.projectKey, accountId: context.accountId })
  );

  // ---- Teamwork Graph (runs as the current user) ----
  resolver.define('get-twg-workload', ({ context }) =>
    fetchMyWorkload(requestTwg, context.accountId)
  );
  resolver.define('get-twg-linked-work', ({ context }) =>
    fetchLinkedWork(requestTwg, context.cloudId, context.extension?.issue?.id)
  );

  return resolver;
}
