// ============================================================
// Jira REST helpers used by the Rovo actions.
//
// Everything here runs as the CURRENT USER (api.asUser().requestJira), so
// Jira's own permission checks apply: if the user cannot create issues in a
// project or comment on an issue, Jira refuses and we report that refusal.
//
// The request function is injected (`requestJira(path, options)`) so these
// helpers can be unit-tested without a Forge runtime.
//
// WRITES in this app are deliberately tiny:
//   - create ONE Task (create-follow-up-task)
//   - add ONE comment (add-handoff-comment)
// There are no transitions, deletes, or edits to existing fields.
// ============================================================

// Atlassian Jira keys: project keys are letters/digits/underscore starting
// with a letter; issue keys are "<PROJECT>-<number>". Validating strictly also
// guarantees nothing odd is ever placed into a REST path.
const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,9}$/;
const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,9}-\d{1,9}$/;

export const DEFAULT_PROJECT_KEY = 'SCRUM';
export const FOLLOWUP_LABEL = 'dealhandoff';
export const MAX_COMMENT_LENGTH = 2000;
export const MAX_SUMMARY_LENGTH = 200;

// Returns the normalised (trimmed, upper-case) key, or null when invalid.
export function normaliseProjectKey(value) {
  if (value === undefined || value === null || value === '') return DEFAULT_PROJECT_KEY;
  const key = String(value).trim().toUpperCase();
  return PROJECT_KEY_PATTERN.test(key) ? key : null;
}

export function normaliseIssueKey(value) {
  if (typeof value !== 'string') return null;
  const key = value.trim().toUpperCase();
  return ISSUE_KEY_PATTERN.test(key) ? key : null;
}

// Jira Cloud's v3 API wants rich text as Atlassian Document Format (ADF).
// This wraps plain text in the smallest valid ADF document: one paragraph per line.
export function toAdf(text) {
  const paragraphs = String(text)
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '')
    .map((line) => ({ type: 'paragraph', content: [{ type: 'text', text: line }] }));
  return { type: 'doc', version: 1, content: paragraphs };
}

// Standard failure shape: visible to the user and the agent, never thrown.
function failure(action, httpStatus, body) {
  const messages = [
    ...(Array.isArray(body?.errorMessages) ? body.errorMessages : []),
    ...Object.values(body?.errors && typeof body.errors === 'object' ? body.errors : {})
  ]
    .slice(0, 5)
    .map((m) => String(m).slice(0, 300));
  return {
    status: 'ERROR',
    action,
    httpStatus,
    message: `Jira refused the request (HTTP ${httpStatus}). Nothing was changed.`,
    jiraMessages: messages
  };
}

// Sends a request and parses JSON defensively.
async function send(requestJira, action, path, options) {
  try {
    const response = await requestJira(path, options);
    let body = null;
    try {
      body = await response.json();
    } catch (e) {
      body = null; // some successful responses have no body
    }
    if (!response.ok) return failure(action, response.status, body);
    return { status: 'OK', httpStatus: response.status, body };
  } catch (error) {
    return { status: 'ERROR', action, message: `Request failed: ${error.message}. Nothing was changed.` };
  }
}

const JSON_HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };

// READ: looks up the numeric issue id for a key (needed to build the ARI for Teamwork Graph).
export async function lookupIssueId(requestJira, issueKey) {
  const result = await send(requestJira, 'lookup-issue', `/rest/api/3/issue/${issueKey}?fields=summary`, {
    headers: { Accept: 'application/json' }
  });
  if (result.status !== 'OK') return result;
  if (!result.body?.id) return { status: 'ERROR', action: 'lookup-issue', message: 'Jira returned no issue id.' };
  return { status: 'OK', issueId: String(result.body.id), summary: result.body.fields?.summary || null };
}

// WRITE: creates exactly one Task with the dealhandoff label.
export async function createTask(requestJira, { projectKey, summary, description }) {
  const result = await send(requestJira, 'create-follow-up-task', '/rest/api/3/issue', {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({
      fields: {
        project: { key: projectKey },
        issuetype: { name: 'Task' },
        summary: String(summary).slice(0, MAX_SUMMARY_LENGTH),
        description: toAdf(description),
        labels: [FOLLOWUP_LABEL]
      }
    })
  });
  if (result.status !== 'OK') return result;
  return { status: 'CREATED', issueKey: result.body?.key || null, projectKey };
}

// WRITE: adds exactly one comment to an existing issue.
export async function addComment(requestJira, { issueKey, comment }) {
  const result = await send(requestJira, 'add-handoff-comment', `/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ body: toAdf(comment) })
  });
  if (result.status !== 'OK') return result;
  return { status: 'COMMENT_ADDED', issueKey, commentId: result.body?.id || null };
}
