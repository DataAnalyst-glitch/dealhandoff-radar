// Backend for the "Real Estate Operations Hub" admin page (Control Center).
import * as forgeApi from '@forge/api';
import { unwrapDefault } from './lib/interop.js';
import { createResolver } from './lib/resolver-definitions.js';

// See lib/interop.js: guarantees we get the `api` object, not the module object.
const api = unwrapDefault(forgeApi);

const resolver = createResolver((query, variables) =>
  api.asUser().requestTeamworkGraph(query, variables)
);

export const handler = resolver.getDefinitions();
