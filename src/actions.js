// Entry points referenced by the `function` modules in manifest.yml that back
// the Rovo actions. Each export is a plain function (payload, context).
import * as forgeApi from '@forge/api';
import { unwrapDefault } from './lib/interop.js';
import { createActions } from './lib/actions-core.js';

// See lib/interop.js: guarantees we get the `api` object, not the module object.
const api = unwrapDefault(forgeApi);

// Calls Teamwork Graph as the user who is chatting with the agent.
const actions = createActions((query, variables) =>
  api.asUser().requestTeamworkGraph(query, variables)
);

export const getStalledDeals = actions.getStalledDeals;
export const getPendingHandoffs = actions.getPendingHandoffs;
export const getTeamWorkload = actions.getTeamWorkload;
export const getDealStatus = actions.getDealStatus;
export const createFollowupTask = actions.createFollowupTask;
