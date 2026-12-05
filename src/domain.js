function minutes(value) {
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)))
    throw Error('Enter whole, nonnegative minutes.');
  return Number(value);
}
function evaluate(value, rules) {
  const candidate = minutes(value);
  if (!rules.length) throw Error('Add a commitment before rehearsing.');
  const rows = rules.map((rule) => {
    const limit = minutes(rule.limit);
    if (!['min', 'max'].includes(rule.kind)) throw Error('Invalid commitment.');
    return {
      ...rule,
      passes: rule.kind === 'min' ? candidate >= limit : candidate <= limit,
    };
  });
  const low = Math.max(
    0,
    ...rows.filter((r) => r.kind === 'min').map((r) => r.limit),
  );
  const high = Math.min(
    Infinity,
    ...rows.filter((r) => r.kind === 'max').map((r) => r.limit),
  );
  return {
    rows,
    low,
    high: Number.isFinite(high) ? high : null,
    closest: low <= high ? Math.max(low, Math.min(high, candidate)) : null,
    binding: rows
      .filter((r) => r.limit === (r.kind === 'min' ? low : high))
      .map((r) => r.key),
  };
}
function readDecision(doc, name) {
  const plain = (node) => node.text ?? (node.content || []).map(plain).join('');
  const matches = [];
  function visit(node) {
    if (node.type === 'table') {
      const rows = node.content.map((row) =>
        row.content.map((cell) => plain(cell).trim()),
      );
      if (rows[0]?.join('|') === 'Decision|Minutes')
        matches.push(...rows.slice(1).filter((row) => row[0] === name));
    } else (node.content || []).forEach(visit);
  }
  visit(doc);
  if (matches.length !== 1)
    throw Error(
      'Expected one matching decision row in a Decision / Minutes table.',
    );
  return minutes(matches[0][1]);
}
module.exports = { minutes, evaluate, readDecision };
