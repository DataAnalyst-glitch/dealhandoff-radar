// Entry points referenced by the `function` modules in manifest.yml that back
// the Rovo actions. Each export is a plain function (payload, context).
import api from '@forge/api';
import { createActions } from './lib/actions-core.js';

// Calls Teamwork Graph as the user who is chatting with the agent.
const actions = createActions((query, variables) =>
  api.asUser().requestTeamworkGraph(query, variables)
);

export const getStalledDeals = actions.getStalledDeals;
export const getPendingHandoffs = actions.getPendingHandoffs;
export const getTeamWorkload = actions.getTeamWorkload;
export const getDealStatus = actions.getDealStatus;
export const createFollowupTask = actions.createFollowupTask;
