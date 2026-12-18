// Helpers that build Jira REST JSON for tests (not a test file itself).
export const NOW = new Date('2026-12-18T12:00:00Z');
export const ok = (body, status = 200) => ({ ok: true, status, json: async () => body });
export const fail = (status, body = {}) => ({ ok: false, status, json: async () => body });

const category = (key) => ({ key, name: key });
const STATUS = {
  new: { name: 'To Do', statusCategory: category('new') },
  indeterminate: { name: 'In Progress', statusCategory: category('indeterminate') },
  done: { name: 'Done', statusCategory: category('done') }
};

// A Jira issue as returned by POST /rest/api/3/search/jql with our field list.
export function issue(key, summary, o = {}) {
  return {
    id: o.id || String(10000 + Number(key.split('-')[1])),
    key,
    fields: {
      summary,
      project: { key: key.split('-')[0] },
      status: STATUS[o.category || 'new'],
      assignee: o.assignee ? { displayName: o.assignee, accountId: o.accountId || `acc-${o.assignee}` } : null,
      duedate: o.due ?? null,
      updated: o.updated || '2026-12-18T09:00:00.000+0000',
      statuscategorychangedate: o.since || o.updated || '2026-12-18T09:00:00.000+0000',
      labels: o.labels || [],
      parent: o.parent ? { key: o.parent } : undefined,
      issuelinks: o.links || []
    }
  };
}

// Link entries as they appear on the issue that holds them.
export const isBlockedBy = (key, category = 'new', summary = 'A blocker') => ({
  type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
  inwardIssue: { key, fields: { summary, status: STATUS[category] } }
});
export const blocks = (key) => ({
  type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
  outwardIssue: { key, fields: { summary: 'x', status: STATUS.new } }
});
export const relatesTo = (key) => ({
  type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
  outwardIssue: { key, fields: { summary: 'x', status: STATUS.new } }
});

// A fake requestJira that answers POST /search/jql from a table { exactJql: issues[] }
// and records every call.
export function fakeSearch(table) {
  const calls = [];
  const requestJira = async (path, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ path, method: options.method || 'GET', body });
    if (path === '/rest/api/3/search/jql') {
      const issues = table[body.jql];
      if (!issues) return fail(400, { errorMessages: [`unexpected JQL: ${body.jql}`] });
      return ok({ issues, isLast: true });
    }
    return fail(404);
  };
  return { requestJira, calls };
}
