// Backend for the "Real Estate Operations Hub" admin page (Control Center).
import * as forgeApi from '@forge/api';
import { unwrapDefault } from './lib/interop.js';
import { createResolver } from './lib/resolver-definitions.js';

// See lib/interop.js: guarantees we get the `api` object, not the module object.
const api = unwrapDefault(forgeApi);

// `assumeTrustedRoute` is a named export, so read it from the namespace (or its default).
const assumeTrustedRoute = forgeApi.assumeTrustedRoute || forgeApi.default?.assumeTrustedRoute;

// Paths passed in are constants or built only from keys validated by lib/jira.js
// (strict PROJ-123 patterns), so marking them trusted is safe.
const requestJira = (path, options) => api.asUser().requestJira(assumeTrustedRoute(path), options);

const resolver = createResolver(
  (query, variables) => api.asUser().requestTeamworkGraph(query, variables),
  requestJira
);

export const handler = resolver.getDefinitions();
