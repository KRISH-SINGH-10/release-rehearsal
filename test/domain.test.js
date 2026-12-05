const { test } = require('node:test');
const assert = require('node:assert/strict');
const { minutes, evaluate, readDecision } = require('../src/domain');
const rule = (key, kind, limit) => ({ key, kind, limit });
test('rehearsal, conflict, resolution and published value', () => {
  const rules = [rule('PAY', 'min', 20), rule('NOT', 'min', 10)];
  assert.equal(evaluate(15, rules).closest, 20);
  rules.push(rule('OPS', 'max', 18));
  assert.deepEqual(evaluate(18, rules).binding, ['PAY', 'OPS']);
  assert.equal(evaluate(18, rules).closest, null);
  rules[0].limit = 16;
  assert.equal(
    evaluate(18, rules).rows.every((r) => r.passes),
    true,
  );
});
test('ties, one-sided ranges, invalid and incomplete inputs', () => {
  assert.equal(evaluate(7, [rule('A', 'min', 7)]).high, null);
  assert.equal(evaluate(0, [rule('B', 'max', 7)]).closest, 0);
  assert.deepEqual(
    evaluate(7, [rule('A', 'min', 7), rule('B', 'max', 7)]).binding,
    ['A', 'B'],
  );
  for (const value of ['', null, -1, '1.5', '1e5'])
    assert.throws(() => minutes(value));
  assert.throws(() => evaluate(3, []));
});
test('decision table accepts one matching published row', () => {
  const row = (cells) => ({
    type: 'tableRow',
    content: cells.map((text) => ({
      type: 'tableCell',
      content: [{ type: 'text', text }],
    })),
  });
  const table = {
    type: 'table',
    content: [row(['Decision', 'Minutes']), row(['Rollback window', '18'])],
  };
  assert.equal(readDecision(table, 'Rollback window'), 18);
  assert.throws(() => readDecision(table, 'Unknown'));
  table.content.push(row(['Rollback window', '12']));
  assert.throws(() => readDecision(table, 'Rollback window'));
});
