// ============================================================
// Teamwork Graph (TWG) helpers.
//
// TWG is Atlassian's graph of people, teams and work. Forge apps query it
// over GraphQL with `api.asUser().requestTeamworkGraph(query, variables)`.
// Calls always run as the CURRENT USER, so results are filtered by that
// user's own permissions.
//
// These helpers take the request function as an argument (dependency
// injection) so they can be unit-tested without a Forge runtime.
// ============================================================

export const TWG_LIVE_LABEL = 'Teamwork Graph (live)';
// Used when a Teamwork Graph call failed, so a failure is never labelled "live".
export const TWG_ERROR_LABEL = 'Teamwork Graph (error)';

// Teamwork Graph REQUIRES every query to have an operation name shaped
// `company_operation` (company >= 3 chars, operation >= 4 chars, max 100).
// Ours all start with `dealhandoff_`.
//
// JiraWorkItem fields come from the TWG object-type docs (key, summary,
// status { name }); `title` does NOT exist on JiraWorkItem.

// Scopes required (declared in manifest.yml):
//   read:graph:issue:jira, read:graph:user:atlassian, read:graph:team:atlassian

// Work items assigned to a user. Curated root field; `first` is capped at 25.
export const ASSIGNED_WORK_QUERY = `
  query dealhandoff_assignedWork($userId: ID!) {
    atlassianUserAssignedJiraWorkItems(userId: $userId, first: 25) {
      edges {
        node {
          __typename
          ... on JiraWorkItem { id key summary status { name } }
        }
      }
      pageInfo { hasNextPage }
    }
  }
`;

// Teams a user belongs to.
export const USER_TEAMS_QUERY = `
  query dealhandoff_userTeams($userId: ID!) {
    atlassianUserInTeams(userId: $userId, first: 25) {
      edges {
        node {
          __typename
          ... on AtlassianTeam { id displayName }
        }
      }
      pageInfo { hasNextPage }
    }
  }
`;

// Members of one team. `teamAri` is the team's id as returned by USER_TEAMS_QUERY.
// The node is a union, so the user fields sit behind `... on AtlassianUser`
// (shape checked live on the dev site: AtlassianUser has accountId and name).
export const TEAM_MEMBERS_QUERY = `
  query dealhandoff_teamMembers($teamAri: ID!) {
    atlassianTeamMembers(teamAri: $teamAri, first: 25) {
      edges {
        node {
          __typename
          ... on AtlassianUser { accountId name }
        }
      }
      pageInfo { hasNextPage }
    }
  }
`;

// Work related to one Jira work item (linked, blocking, blocked by, and also
// parent/child). We deliberately pass NO `kinds` filter: a multi-value filter
// (`kinds: [BLOCKS, BLOCKED_BY, LINKED]`) failed on one site with
// "In evaluation not implemented yet". Unfiltered is the simplest supported shape.
export const LINKED_WORK_QUERY = `
  query dealhandoff_linkedWork($workItemAri: ID!) {
    jiraWorkItemHierarchy(id: $workItemAri, first: 25) {
      edges {
        node {
          __typename
          ... on JiraWorkItem { id key summary status { name } }
        }
      }
      pageInfo { hasNextPage }
    }
  }
`;

// TWG expects an ARI (Atlassian Resource Identifier), not a bare accountId.
export function buildUserAri(accountId) {
  if (!accountId || typeof accountId !== 'string') return null;
  return `ari:cloud:identity::user/${accountId}`;
}

// ARI of a Jira work item, built from the site's cloudId and the issue id.
export function buildIssueAri(cloudId, issueId) {
  if (!cloudId || !issueId) return null;
  return `ari:cloud:jira:${cloudId}:issue/${issueId}`;
}

// Pulls the node list out of a connection response, e.g.
// data.atlassianUserInTeams.edges[].node
export function extractNodes(data, rootField) {
  const edges = data?.[rootField]?.edges;
  if (!Array.isArray(edges)) return [];
  return edges.map((e) => e && e.node).filter(Boolean);
}

// Runs ONE TWG query and returns a plain, visible result. Never throws and
// never substitutes sample data: failures come back as status "ERROR" with
// the message so the UI and agent can show them.
export async function runTwgQuery(requestTwg, query, variables, rootField) {
  try {
    const response = await requestTwg(query, variables);
    const httpStatus = response.status;
    let body = null;
    try {
      body = await response.json();
    } catch (e) {
      return {
        status: 'ERROR',
        httpStatus,
        error: `Teamwork Graph returned a non-JSON response (HTTP ${httpStatus}).`
      };
    }
    if (!response.ok) {
      return { status: 'ERROR', httpStatus, error: `HTTP ${httpStatus}`, errors: summariseErrors(body?.errors) };
    }
    if (Array.isArray(body?.errors) && body.errors.length > 0) {
      return {
        status: 'ERROR',
        httpStatus,
        error: 'Teamwork Graph returned GraphQL errors.',
        errors: summariseErrors(body.errors)
      };
    }
    const nodes = extractNodes(body?.data, rootField);
    return {
      status: 'OK',
      httpStatus,
      nodes,
      hasMore: Boolean(body?.data?.[rootField]?.pageInfo?.hasNextPage)
    };
  } catch (error) {
    return { status: 'ERROR', error: `Request failed: ${error.message}` };
  }
}

// Keeps only the message and path of each GraphQL error (no stack traces).
function summariseErrors(errors) {
  if (!Array.isArray(errors)) return [];
  return errors.slice(0, 5).map((e) => ({
    message: String(e?.message || 'Unknown error').slice(0, 300),
    path: Array.isArray(e?.path) ? e.path.join('.') : undefined
  }));
}

// Maps TWG work-item nodes to the compact shape the UI and Rovo use.
export function toWorkItems(nodes) {
  return nodes
    .filter((n) => n.__typename === 'JiraWorkItem')
    .map((n) => ({
      id: n.id,
      key: n.key || null,
      title: n.summary || n.key || 'Untitled',
      status: n.status?.name || 'Unknown'
    }));
}

export function toTeams(nodes) {
  return nodes
    .filter((n) => n.__typename === 'AtlassianTeam')
    .map((n) => ({ id: n.id, name: n.displayName || 'Unnamed team' }));
}

export function toMembers(nodes) {
  return nodes
    .filter((n) => n.__typename === 'AtlassianUser' && n.accountId)
    .map((n) => ({ accountId: n.accountId, name: n.name || 'Unknown user' }));
}

// The current user's teams and assigned work, straight from Teamwork Graph.
export async function fetchMyWorkload(requestTwg, accountId) {
  const userId = buildUserAri(accountId);
  if (!userId) {
    return { dataLabel: TWG_ERROR_LABEL, status: 'ERROR', error: 'No signed-in user (accountId) in context.' };
  }
  const [teams, work] = await Promise.all([
    runTwgQuery(requestTwg, USER_TEAMS_QUERY, { userId }, 'atlassianUserInTeams'),
    runTwgQuery(requestTwg, ASSIGNED_WORK_QUERY, { userId }, 'atlassianUserAssignedJiraWorkItems')
  ]);
  const allOk = teams.status === 'OK' && work.status === 'OK';
  return {
    dataLabel: allOk ? TWG_LIVE_LABEL : TWG_ERROR_LABEL,
    status: allOk ? 'OK' : 'ERROR',
    teams: teams.status === 'OK' ? { status: 'OK', items: toTeams(teams.nodes), hasMore: teams.hasMore } : teams,
    assignedWork:
      work.status === 'OK' ? { status: 'OK', items: toWorkItems(work.nodes), hasMore: work.hasMore } : work,
    note:
      'Results are filtered by your own permissions. An empty list can mean no data, or that a graph scope has not been granted for this site.',
    timestamp: new Date().toISOString()
  };
}

// Work linked to, blocking or blocked by one Jira issue, from Teamwork Graph.
export async function fetchLinkedWork(requestTwg, cloudId, issueId) {
  const workItemAri = buildIssueAri(cloudId, issueId);
  if (!workItemAri) {
    return { dataLabel: TWG_ERROR_LABEL, status: 'ERROR', error: 'No Jira issue (cloudId/issueId) in context.' };
  }
  const result = await runTwgQuery(requestTwg, LINKED_WORK_QUERY, { workItemAri }, 'jiraWorkItemHierarchy');
  if (result.status !== 'OK') return { dataLabel: TWG_ERROR_LABEL, ...result };
  return {
    dataLabel: TWG_LIVE_LABEL,
    status: 'OK',
    items: toWorkItems(result.nodes),
    hasMore: result.hasMore,
    timestamp: new Date().toISOString()
  };
}
