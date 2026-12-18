// Imports every handler EXACTLY as manifest.yml references it ("file.exportName")
// and calls it the way the Forge runtime would. This catches import/constructor
// problems (e.g. "X is not a constructor") that pure-helper tests cannot see.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
const handlers = [...manifest.matchAll(/handler: ([\w-]+)\.(\w+)/g)].map((m) => ({ file: m[1], name: m[2] }));

test('manifest references handlers', () => {
  assert.ok(handlers.length >= 7);
});

// Resolver-based functions (Custom UI backends) receive { call, context }.
const resolverCalls = {
  'jira-admin-page': [
    ['get-dashboard', {}],
    ['list-sample-projects', {}],
    ['get-twg-workload', {}]
  ],
  'jira-issue-panel': [
    ['get-deal-status', { dealRef: 'DH-1' }],
    ['get-twg-linked-work', {}]
  ]
};

for (const [file, calls] of Object.entries(resolverCalls)) {
  test(`${file}.handler is callable and answers every resolver the UI invokes`, async () => {
    const mod = await import(`../src/${file}.js`);
    assert.equal(typeof mod.handler, 'function');
    for (const [functionKey, payload] of calls) {
      const out = await mod.handler({
        call: { functionKey, payload },
        context: { accountId: 'acc-1', cloudId: 'site-1', extension: { issue: { id: '1', key: 'DH-1' } } }
      });
      assert.ok(out && typeof out === 'object', `${file}:${functionKey} returned an object`);
    }
  });
}

test('every Rovo action handler named in the manifest is a function', async () => {
  const actions = handlers.filter((h) => h.file === 'actions');
  assert.equal(actions.length, 9);
  const mod = await import('../src/actions.js');
  for (const { name } of actions) assert.equal(typeof mod[name], 'function', name);
  // Through the real entry point, offline: both Jira and Teamwork Graph calls fail.
  // They must surface as labelled ERRORs, not throw and not fall back to made-up data.
  const out = await mod.getTeamWorkload({}, { principal: { accountId: 'acc-1' } });
  assert.equal(out.teamworkGraph.dataLabel, 'Teamwork Graph (error)');
  assert.equal(out.dealWorkload.dataLabel, 'Jira (error)');
});

test('manifest: jira:issuePanel is wired to a real resource, resolver function and handler', () => {
  const panel = manifest.split('  jira:issuePanel:\n')[1].split('\n  rovo:agent:')[0];
  const field = (name) => (panel.match(new RegExp(`${name}: (.+)`)) || [])[1]?.trim();
  assert.ok(field('key'), 'key');
  assert.ok(field('title'), 'title (shown above the panel)');
  assert.match(field('icon'), /^https:\/\/.+\.svg$/, 'icon is required by Forge');
  // resource -> resources entry -> built HTML file exists
  const [resKey, entryKey] = field('resource').split('/');
  assert.ok(manifest.includes(`- key: ${resKey}`), 'resource key declared');
  const html = (manifest.match(new RegExp(`${entryKey}: (\\S+\\.html)`)) || [])[1];
  assert.ok(html, 'entry maps to an html file');
  assert.ok(existsSync(new URL(`../static/main-custom-ui/build/${html}`, import.meta.url)), 'built html exists');
  // resolver function -> function module -> handler export
  const fn = (panel.match(/function: (\S+)/) || [])[1];
  assert.match(manifest, new RegExp(`- key: ${fn}\\n\\s+handler: jira-issue-panel\\.handler`));
  // No displayConditions: the panel is available on every issue.
  assert.ok(!/displayConditions/.test(panel));
});
