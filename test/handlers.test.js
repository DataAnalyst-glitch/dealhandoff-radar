// Imports every handler EXACTLY as manifest.yml references it ("file.exportName")
// and calls it the way the Forge runtime would. This catches import/constructor
// problems (e.g. "X is not a constructor") that pure-helper tests cannot see.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
const handlers = [...manifest.matchAll(/handler: ([\w-]+)\.(\w+)/g)].map((m) => ({ file: m[1], name: m[2] }));

test('manifest references handlers', () => {
  assert.ok(handlers.length >= 7);
});

// Resolver-based functions (Custom UI backends) receive { call, context }.
const resolverCalls = {
  'jira-admin-page': [
    ['get-stalled-deals', { days: '5' }],
    ['get-pending-handoffs', {}],
    ['get-team-workload', {}],
    ['get-twg-workload', {}]
  ],
  'jira-issue-panel': [
    ['get-deal-status', { dealRef: 'REOOPS-1' }],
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
        context: { accountId: 'acc-1', cloudId: 'site-1', extension: { issue: { id: '1', key: 'REOOPS-1' } } }
      });
      assert.ok(out && typeof out === 'object', `${file}:${functionKey} returned an object`);
    }
  });
}

test('every Rovo action handler named in the manifest is a function', async () => {
  const actions = handlers.filter((h) => h.file === 'actions');
  assert.equal(actions.length, 5);
  const mod = await import('../src/actions.js');
  for (const { name } of actions) assert.equal(typeof mod[name], 'function', name);
  // Sample payload through the real entry point (TWG call fails offline; it must
  // surface as an ERROR, not throw).
  const out = await mod.getTeamWorkload({}, { principal: { accountId: 'acc-1' } });
  assert.equal(out.sampleDeals.dataLabel, 'SAMPLE DATA');
});
