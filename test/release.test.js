const test = require('node:test');
const assert = require('node:assert/strict');
const createResolver = require('../src/release');
function site() {
  const records = new Map();
  const permissions = {
    editable: true,
    visible: true,
    published: 30,
    version: 1,
  };
  const reply = (value, ok = true) => ({ ok, json: async () => value });
  const row = (values) => ({
    type: 'tableRow',
    content: values.map((text) => ({ content: [{ text: String(text) }] })),
  });
  const client = {
    requestJira: async (url) => {
      if (url.includes('mypermissions'))
        return reply({
          permissions: {
            EDIT_ISSUES: { havePermission: permissions.editable },
          },
        });
      const id = url.match(/issue\/([^?]+)/)[1];
      return reply({
        id,
        key: id,
        fields: { assignee: { displayName: id + ' owner' } },
      });
    },
    requestConfluence: async () =>
      reply(
        {
          version: { number: permissions.version },
          body: {
            atlas_doc_format: {
              value: JSON.stringify({
                type: 'table',
                content: [
                  row(['Decision', 'Minutes']),
                  row(['Window', permissions.published]),
                ],
              }),
            },
          },
        },
        permissions.visible,
      ),
  };
  const kvs = {
    entity: () => ({ get: async (key) => structuredClone(records.get(key)) }),
    transact: () => {
      const writes = [];
      return {
        set(k, v) {
          writes.push([k, v]);
          return this;
        },
        async execute() {
          for (const [k, v] of writes) records.set(k, structuredClone(v));
        },
      };
    },
  };
  const release = createResolver({
    api: { asUser: () => client },
    route: String.raw,
    kvs,
    Filter: class {
      and() {
        return this;
      }
    },
    FilterConditions: { equalTo: (v) => v, notExists: () => null },
  });
  return {
    permissions,
    call: (payload) =>
      release({
        payload,
        context: { accountId: 'editor', extension: { issue: { id: 'REL-1' } } },
      }),
  };
}
test('configure, rehearse, revise and verify across source versions', async () => {
  const { call, permissions } = site();
  assert.deepEqual(await call({ op: 'load' }), { revision: 0 });
  assert.deepEqual(
    await call({ op: 'setup', revision: 0, pageId: '10', name: 'Window' }),
    { saved: true },
  );
  const rule = {
    op: 'rule',
    issueKey: 'PAY-1',
    kind: 'min',
    limit: 20,
    revision: 1,
  };
  assert.deepEqual(await call(rule), { saved: true });
  assert.equal((await call({ op: 'preview', value: 15 })).result.closest, 20);
  assert.match((await call(rule)).error, /Another editor/);
  assert.match((await call({ ...rule, revision: 2 })).error, /reason/);
  assert.deepEqual(
    await call({
      ...rule,
      limit: 16,
      revision: 2,
      evidence: 'QA-1',
      reason: 'Retested',
    }),
    { saved: true },
  );
  permissions.published = 18;
  permissions.version = 2;
  const verified = await call({ op: 'verify' });
  assert.equal(verified.value, 18);
  assert.equal(verified.result.rows[0].passes, true);
  assert.equal((await call({ op: 'load' })).history[0].evidence, 'QA-1');
  permissions.visible = false;
  assert.deepEqual(Object.keys(await call({ op: 'load' })), ['error']);
});
test('edit permission is checked server-side', async () => {
  const { call, permissions } = site();
  permissions.editable = false;
  assert.match(
    (await call({ op: 'setup', pageId: '10', revision: 0, name: 'Window' }))
      .error,
    /permission/,
  );
  assert.deepEqual(await call({ op: 'load' }), { revision: 0 });
});
