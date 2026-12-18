#!/usr/bin/env node
// ============================================================
// Seeds a Jira Cloud project with the fictional DealHandoff Radar sample deals.
// It uses the SAME fixture and code as the "Load sample deals" button
// (src/lib/seed.js), so the result is identical and re-running it creates
// nothing new.
//
// Usage (credentials come from the environment, never from files):
//   FORGE_EMAIL=you@example.com FORGE_API_TOKEN=... \
//   node tools/seed-jira.mjs --site your-site.atlassian.net --project KEY
//
// Create an API token at https://id.atlassian.com/manage-profile/security/api-tokens
// ============================================================
import { loadSampleDeals } from '../src/lib/seed.js';

// Reads "--name value" pairs from the command line.
function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

const email = process.env.FORGE_EMAIL;
const token = process.env.FORGE_API_TOKEN;
const site = (arg('site') || '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
const project = arg('project');

if (!email || !token || !site || !project) {
  console.error('Usage: FORGE_EMAIL=... FORGE_API_TOKEN=... node tools/seed-jira.mjs --site <site>.atlassian.net --project <KEY>');
  process.exit(2);
}

const authorization = `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`;

// Same shape as api.asUser().requestJira(path, options) in the app.
const requestJira = (path, options = {}) =>
  fetch(`https://${site}${path}`, { ...options, headers: { Authorization: authorization, ...(options.headers || {}) } });

// The assignee for "me" items is whoever owns the API token.
const me = await requestJira('/rest/api/3/myself', { headers: { Accept: 'application/json' } });
if (!me.ok) {
  console.error(`Could not sign in to ${site} (HTTP ${me.status}). Check FORGE_EMAIL / FORGE_API_TOKEN.`);
  process.exit(1);
}
const { accountId } = await me.json();

const result = await loadSampleDeals(requestJira, { projectKey: project, accountId });
console.log(JSON.stringify(result, null, 2));
process.exit(result.status === 'OK' ? 0 : 1);
