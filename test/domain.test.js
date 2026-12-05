const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  quantity,
  evaluate,
  readDecisions,
  readDecision,
  normalise,
  findDecision,
  issueKey,
} = require('../src/domain');

const rule = (key, kind, limit) => ({ key, kind, limit });
const cellRow = (cells) => ({
  type: 'tableRow',
  content: cells.map((text) => ({
    type: 'tableCell',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  })),
});
const table = (...rows) => ({ type: 'table', content: rows.map(cellRow) });
const doc = (...content) => ({ type: 'doc', content });

test('the demo story: rehearse, conflict, evidence-backed revision', () => {
  const rules = [rule('PAY', 'min', 20), rule('NOT', 'min', 10)];
  const first = evaluate(15, rules);
  assert.equal(first.closest, 20);
  assert.equal(first.passes, false);
  assert.deepEqual(
    first.rows.map((r) => [r.key, r.passes, r.gap]),
    [['PAY', false, 5], ['NOT', true, 0]],
  );

  rules.push(rule('OPS', 'max', 18));
  const conflict = evaluate(18, rules);
  assert.equal(conflict.feasible, false);
  assert.equal(conflict.closest, null);
  assert.deepEqual(conflict.binding, ['PAY', 'OPS']);
  assert.deepEqual(conflict.conflict, { minimums: ['PAY'], maximums: ['OPS'], gap: 2 });

  rules[0] = rule('PAY', 'min', 16);
  const resolved = evaluate(18, rules);
  assert.equal(resolved.passes, true);
  assert.equal(resolved.conflict, null);
  assert.deepEqual([resolved.low, resolved.high], [16, 18]);
});

test('one-sided ranges, ties and clamping', () => {
  assert.equal(evaluate(7, [rule('A', 'min', 7)]).high, null);
  assert.equal(evaluate(3, [rule('A', 'min', 7)]).closest, 7);
  assert.equal(evaluate(0, [rule('B', 'max', 7)]).closest, 0);
  assert.equal(evaluate(9, [rule('B', 'max', 7)]).closest, 7);
  assert.deepEqual(evaluate(7, [rule('A', 'min', 7), rule('B', 'max', 7)]).binding, ['A', 'B']);
  const tie = evaluate(1, [rule('A', 'min', 5), rule('C', 'min', 5), rule('B', 'max', 2)]);
  assert.deepEqual(tie.conflict.minimums, ['A', 'C']);
});

test('decimal units such as percentages', () => {
  const result = evaluate('2.5', [rule('SRE', 'max', '5'), rule('QA', 'min', 1.25)]);
  assert.equal(result.passes, true);
  assert.equal(evaluate(0.1, [rule('QA', 'min', 1.25)]).rows[0].gap, 1.15);
});

test('quantity rejects anything but a plain nonnegative number', () => {
  for (const ok of ['0', '18', ' 30 ', '2.5', '0.125', 18]) assert.doesNotThrow(() => quantity(ok));
  for (const bad of ['', null, undefined, -1, '1e5', '1,000', '2.5555', 'ten', '1.', '.5', '12345678901'])
    assert.throws(() => quantity(bad), /nonnegative number/);
  assert.throws(() => evaluate(3, []), /Add a commitment/);
  assert.throws(() => evaluate(3, [rule('A', 'exact', 3)]), /Invalid/);
});

test('reads decision tables with any unit and ignores other tables', () => {
  const page = doc(
    table(['Owner', 'Minutes'], ['Rollback window', '99']),
    { type: 'panel', content: [table(['Decision', 'Minutes'], ['Rollback window', '18'])] },
    table(['Decision', 'Percent'], ['Canary traffic', '5'], ['', '']),
  );
  assert.deepEqual(
    readDecisions(page).map((d) => [d.name, d.unit, d.raw]),
    [['Rollback window', 'Minutes', '18'], ['Canary traffic', 'Percent', '5']],
  );
  assert.deepEqual(readDecision(page, 'rollback WINDOW'), { value: 18, unit: 'Minutes' });
  assert.deepEqual(readDecision(page, 'Canary traffic'), { value: 5, unit: 'Percent' });
});

test('decision reading explains each failure', () => {
  const page = doc(table(['Decision', 'Minutes'], ['Rollback window', '18'], ['Freeze', 'TBD']));
  assert.throws(() => readDecision(page, 'Unknown'), /No "Unknown" row/);
  assert.throws(() => readDecision(page, 'Freeze'), /not a plain number/);
  page.content.push(table(['Decision', 'Minutes'], ['Rollback window', '12']));
  assert.throws(() => readDecision(page, 'Rollback window'), /appears 2 times/);
});

test('data saved by the single-decision version still reads', () => {
  const legacy = { pageId: '10', name: 'Rollback window', rules: [{ id: '1', kind: 'min', limit: 20 }] };
  const data = normalise(legacy);
  assert.deepEqual(data, { decisions: [legacy] });
  assert.equal(normalise(data), data);
  assert.equal(normalise(undefined), null);
  assert.equal(findDecision(data, ' rollback window '), 0);
  assert.throws(() => findDecision(data, 'Canary'), /connected decision/);
});

test('issue keys are validated before any Jira call', () => {
  assert.equal(issueKey(' pay-12 ', 'team issue'), 'PAY-12');
  assert.equal(issueKey('OPS_2-1', 'team issue'), 'OPS_2-1');
  for (const bad of ['', '12', 'PAY', 'PAY-', 'P-1', '../PAY-1', 'PAY-1?x'])
    assert.throws(() => issueKey(bad, 'team issue'), /Jira key/);
});
