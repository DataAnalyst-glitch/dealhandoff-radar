// Entry points referenced by the `function` modules in manifest.yml that back
// the Rovo actions. Each export is a plain function (payload, context).
import * as forgeApi from '@forge/api';
import { unwrapDefault } from './lib/interop.js';
import { createActions } from './lib/actions-core.js';

// See lib/interop.js: guarantees we get the `api` object, not the module object.
const api = unwrapDefault(forgeApi);

// `assumeTrustedRoute` is a named export, so read it from the namespace (or its default).
const assumeTrustedRoute = forgeApi.assumeTrustedRoute || forgeApi.default?.assumeTrustedRoute;

// Both clients run as the user who is chatting with the agent, so Jira and
// Teamwork Graph apply that user's own permissions.
const requestTwg = (query, variables) => api.asUser().requestTeamworkGraph(query, variables);

// Paths passed in are built only from keys validated by lib/jira.js
// (strict PROJ-123 patterns), so marking them trusted is safe.
const requestJira = (path, options) => api.asUser().requestJira(assumeTrustedRoute(path), options);

const actions = createActions(requestTwg, requestJira);

export const getStalledDeals = actions.getStalledDeals;
export const getPendingHandoffs = actions.getPendingHandoffs;
export const getTeamWorkload = actions.getTeamWorkload;
export const getDealStatus = actions.getDealStatus;
export const getLinkedWork = actions.getLinkedWork;
export const analyzeDealRisk = actions.analyzeDealRisk;
export const analyzeBottlenecks = actions.analyzeBottlenecks;
export const createFollowUpTask = actions.createFollowUpTask;
export const addHandoffComment = actions.addHandoffComment;
