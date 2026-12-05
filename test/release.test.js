const test = require('node:test');
const assert = require('node:assert/strict');
const createResolver = require('../src/release');

// A fake Jira and Confluence site with Forge storage held in memory.
function site() {
  const records = new Map();
  const reply = (value, status = 200) => ({
    ok: status < 400,
    status,
    json: async () => value,
  });
  const cell = (text) => ({ type: 'tableCell', content: [{ type: 'text', text: String(text) }] });
  const state = {
    editable: new Set(['REL-1', 'PAY-1', 'NOT-1', 'OPS-1', 'CAN-1']),
    hidden: new Set(),
    unassigned: new Set(),
    pages: {
      10: { version: 1, status: 200, rows: [['Decision', 'Minutes'], ['Window', 30]] },
      20: { version: 4, status: 200, rows: [['Decision', 'Percent'], ['Canary', '5']] },
    },
    calls: 0,
    failNextWrite: false,
  };
  const client = {
    requestJira: async (url) => {
      state.calls++;
      const permission = url.match(/mypermissions\?issueId=([^&]+)/);
      if (permission)
        return reply({
          permissions: { EDIT_ISSUES: { havePermission: state.editable.has(permission[1]) } },
        });
      const id = url.match(/issue\/([^?]+)/)[1];
      if (state.hidden.has(id)) return reply({}, 404);
      return reply({
        id,
        key: id,
        fields: { assignee: state.unassigned.has(id) ? null : { displayName: id + ' owner' } },
      });
    },
    requestConfluence: async (url) => {
      const page = state.pages[url.match(/pages\/(\d+)/)[1]];
      if (!page) return reply({}, 404);
      return reply(
        {
          version: { number: page.version },
          body: {
            atlas_doc_format: {
              value: JSON.stringify({
                type: 'doc',
                content: [{ type: 'table', content: page.rows.map((r) => ({ type: 'tableRow', content: r.map(cell) })) }],
              }),
            },
          },
        },
        page.status,
      );
    },
  };
  const kvs = {
    entity: () => ({ get: async (key) => structuredClone(records.get(key)) }),
    transact: () => {
      const writes = [];
      return {
        set(k, v, options) {
          writes.push([k, v, options]);
          return this;
        },
        async execute() {
          if (state.failNextWrite) {
            state.failNextWrite = false;
            throw Error('Transaction conflict');
          }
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
    state,
    records,
    call: (payload) =>
      release({ payload, context: { accountId: 'editor', extension: { issue: { id: 'REL-1' } } } }),
  };
}

const saved = (revision) => ({ saved: true, revision });

test('configure, rehearse, revise and verify across page versions', async () => {
  const { call, state } = site();
  assert.deepEqual(await call({ op: 'load' }), { revision: 0 });
  assert.deepEqual(await call({ op: 'setup', revision: 0, pageId: '10', name: 'Window' }), saved(1));
  const rule = { op: 'rule', decision: 'Window', issueKey: 'PAY-1', kind: 'min', limit: 20, revision: 1 };
  assert.deepEqual(await call(rule), saved(2));
  const preview = await call({ op: 'preview', decision: 'Window', value: 15 });
  assert.equal(preview.result.closest, 20);
  assert.equal(preview.unit, 'Minutes');
  assert.equal(preview.rules[0].owner, 'PAY-1 owner');
  assert.match((await call(rule)).error, /Someone else changed/);
  assert.match((await call({ ...rule, revision: 2 })).error, /already commits/);
  assert.match((await call({ ...rule, limit: 16, revision: 2 })).error, /reason/);
  assert.match((await call({ ...rule, limit: 16, revision: 2, reason: 'Drill' })).error, /evidence/);
  assert.deepEqual(
    await call({ ...rule, limit: 16, revision: 2, evidence: 'qa-1', reason: 'Retested' }),
    saved(3),
  );
  state.pages[10].rows[1][1] = 18;
  state.pages[10].version = 2;
  const verified = await call({ op: 'verify', decision: 'Window' });
  assert.equal(verified.value, 18);
  assert.equal(verified.published.version, 2);
  assert.equal(verified.result.rows[0].passes, true);
  const loaded = await call({ op: 'load' });
  assert.equal(loaded.history[0].evidence, 'QA-1');
  assert.equal(loaded.history[0].description, 'PAY-1 min 20 → min 16');
  assert.equal(loaded.history[0].pageVersion, 1);
  assert.deepEqual(loaded.history.map((h) => h.revision), [3, 2, 1]);
});

test('several decisions with their own units and commitments', async () => {
  const { call } = site();
  await call({ op: 'setup', revision: 0, pageId: '10', name: 'Window' });
  assert.deepEqual(await call({ op: 'connect', revision: 1, pageId: '20', name: 'canary' }), saved(2));
  assert.match(
    (await call({ op: 'connect', revision: 2, pageId: '20', name: 'Canary' })).error,
    /already connected/,
  );
  await call({ op: 'rule', revision: 2, decision: 'Canary', issueKey: 'CAN-1', kind: 'max', limit: '2.5' });
  await call({ op: 'rule', revision: 3, decision: 'Window', issueKey: 'PAY-1', kind: 'min', limit: 20 });
  const loaded = await call({ op: 'load' });
  assert.deepEqual(
    loaded.decisions.map((d) => [d.name, d.unit, d.published.value, d.rules.map((r) => r.key)]),
    [['Window', 'Minutes', 30, ['PAY-1']], ['canary', 'Percent', 5, ['CAN-1']]],
  );
  const canary = await call({ op: 'verify', decision: 'CANARY' });
  assert.equal(canary.result.passes, false);
  assert.equal(canary.result.rows[0].gap, 2.5);
  assert.match((await call({ op: 'preview', decision: 'Nope', value: 1 })).error, /connected decision/);
});

test('connecting checks the published page before saving', async () => {
  const { call, records } = site();
  assert.match((await call({ op: 'setup', revision: 0, pageId: 'abc', name: 'Window' })).error, /numeric page ID/);
  assert.match((await call({ op: 'setup', revision: 0, pageId: '10', name: ' ' })).error, /row name/);
  assert.match((await call({ op: 'setup', revision: 0, pageId: '99', name: 'Window' })).error, /Couldn't find Confluence page 99/);
  assert.match((await call({ op: 'setup', revision: 0, pageId: '10', name: 'Freeze' })).error, /No "Freeze" row/);
  assert.equal(records.size, 0);
});

test('commitments need an assigned, editable, well-formed issue', async () => {
  const { call, state } = site();
  await call({ op: 'setup', revision: 0, pageId: '10', name: 'Window' });
  const base = { op: 'rule', revision: 1, decision: 'Window', kind: 'min', limit: 5 };
  assert.match((await call({ ...base, issueKey: 'pay 1' })).error, /Jira key/);
  assert.match((await call({ ...base, issueKey: 'PAY-1', kind: 'exact' })).error, /minimum or maximum/);
  assert.match((await call({ ...base, issueKey: 'PAY-1', limit: -3 })).error, /nonnegative/);
  state.unassigned.add('NOT-1');
  assert.match((await call({ ...base, issueKey: 'NOT-1' })).error, /Assign NOT-1/);
  state.editable.delete('OPS-1');
  assert.match((await call({ ...base, issueKey: 'OPS-1' })).error, /permission to edit OPS-1/);
  state.hidden.add('GHO-1');
  assert.match((await call({ ...base, issueKey: 'GHO-1' })).error, /Couldn't find Jira issue GHO-1/);
  assert.match((await call({ ...base, issueKey: 'PAY-1', evidence: 'nope' })).error, /evidence issue/);
});

test('removing a commitment needs a reason and is recorded', async () => {
  const { call } = site();
  await call({ op: 'setup', revision: 0, pageId: '10', name: 'Window' });
  await call({ op: 'rule', revision: 1, decision: 'Window', issueKey: 'OPS-1', kind: 'max', limit: 18 });
  const remove = { op: 'remove', revision: 2, decision: 'Window', issueKey: 'OPS-1' };
  assert.match((await call(remove)).error, /Record why/);
  assert.match((await call({ ...remove, issueKey: 'PAY-1', reason: 'x' })).error, /no commitment/);
  assert.deepEqual(await call({ ...remove, reason: 'Ops moved to blue-green' }), saved(3));
  const loaded = await call({ op: 'load' });
  assert.deepEqual(loaded.decisions[0].rules, []);
  assert.equal(loaded.history[0].description, 'OPS-1 removed (was max 18)');
  assert.equal(loaded.history[0].reason, 'Ops moved to blue-green');
  assert.match((await call({ op: 'preview', decision: 'Window', value: 3 })).error, /Add a commitment/);
});

test('a deleted team issue can still be removed by its saved key', async () => {
  const { call, state } = site();
  await call({ op: 'setup', revision: 0, pageId: '10', name: 'Window' });
  await call({ op: 'rule', revision: 1, decision: 'Window', issueKey: 'OPS-1', kind: 'max', limit: 18 });
  state.hidden.add('OPS-1');
  assert.match((await call({ op: 'load' })).decisions[0].error, /linked to Window/);
  assert.match(
    (await call({ op: 'rule', revision: 2, decision: 'Window', issueKey: 'OPS-1', kind: 'max', limit: 9 })).error,
    /Couldn't find Jira issue OPS-1/,
  );
  assert.deepEqual(
    await call({ op: 'remove', revision: 2, decision: 'Window', issueKey: 'ops-1', reason: 'Issue deleted' }),
    saved(3),
  );
  assert.deepEqual((await call({ op: 'load' })).decisions[0].rules, []);
});

test('a restricted decision stays hidden without hiding the others', async () => {
  const { call, state } = site();
  await call({ op: 'setup', revision: 0, pageId: '10', name: 'Window' });
  await call({ op: 'connect', revision: 1, pageId: '20', name: 'Canary' });
  await call({ op: 'rule', revision: 2, decision: 'Window', issueKey: 'PAY-1', kind: 'min', limit: 20 });
  state.pages[10].status = 403;
  const loaded = await call({ op: 'load' });
  assert.deepEqual(loaded.decisions[0], { name: 'Window', error: "You don't have access to Confluence page 10." });
  assert.equal(loaded.decisions[1].published.value, 5);
  assert.deepEqual(loaded.history.map((h) => h.decision), ['Canary']);
  assert.deepEqual(Object.keys(await call({ op: 'verify', decision: 'Window' })), ['error']);
  state.pages[10].status = 200;
  state.hidden.add('PAY-1');
  assert.match((await call({ op: 'load' })).decisions[0].error, /linked to Window/);
});

test('release-level failures and permissions', async () => {
  const { call, state, records } = site();
  state.editable.delete('REL-1');
  assert.match(
    (await call({ op: 'setup', pageId: '10', revision: 0, name: 'Window' })).error,
    /permission to edit this release issue/,
  );
  assert.deepEqual(await call({ op: 'load' }), { revision: 0 });
  assert.match((await call({ op: 'preview', value: 3 })).error, /Connect a decision/);
  assert.match((await call({ op: 'delete' })).error, /Unknown action/);
  state.hidden.add('REL-1');
  assert.match((await call({ op: 'load' })).error, /this release issue/);
  assert.equal(records.size, 0);
});

test('a failed storage write saves nothing and reports the error', async () => {
  const { call, state, records } = site();
  state.failNextWrite = true;
  assert.match((await call({ op: 'setup', revision: 0, pageId: '10', name: 'Window' })).error, /conflict/);
  assert.equal(records.size, 0);
});

test('data saved by the single-decision version keeps working', async () => {
  const { call, records } = site();
  records.set('release-REL-1', {
    revision: 2,
    data: { pageId: '10', name: 'Window', rules: [{ id: 'PAY-1', kind: 'min', limit: 20 }] },
  });
  records.set('release-REL-1-2', {
    revision: 2,
    data: { description: 'PAY-1 min 20', reason: '', evidence: '', actor: 'a', time: 't', pageVersion: 1 },
  });
  const loaded = await call({ op: 'load' });
  assert.equal(loaded.decisions[0].rules[0].key, 'PAY-1');
  assert.equal(loaded.history.length, 1);
  assert.equal((await call({ op: 'preview', value: 15 })).result.closest, 20);
  assert.deepEqual(
    await call({ op: 'rule', revision: 2, issueKey: 'NOT-1', kind: 'min', limit: 10 }),
    saved(3),
  );
  assert.equal(records.get('release-REL-1').data.decisions[0].rules.length, 2);
});

test('rate limits get a clear message', async () => {
  const { call, state } = site();
  await call({ op: 'setup', revision: 0, pageId: '10', name: 'Window' });
  state.pages[10].status = 429;
  assert.match((await call({ op: 'load' })).decisions[0].error, /limiting requests/);
});
