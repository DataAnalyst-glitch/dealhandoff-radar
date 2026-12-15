// Backend for the "Real Estate Operations Hub" admin page (Control Center).
import api from '@forge/api';
import { createResolver } from './lib/resolver-definitions.js';

const resolver = createResolver((query, variables) =>
  api.asUser().requestTeamworkGraph(query, variables)
);

export const handler = resolver.getDefinitions();
