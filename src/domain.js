// Pure decision logic. No Forge imports, so every rule here is unit tested.

const MAX_DECISIONS = 10;
const MAX_COMMITMENTS = 50;

// A decision value: a nonnegative number with at most three decimals,
// written plainly (no exponent, sign or thousands separator).
function quantity(value) {
  const text = String(value ?? '').trim();
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(text))
    throw Error('Enter a nonnegative number, such as 18 or 2.5.');
  return Number(text);
}

const round = (n) => Math.round(n * 1000) / 1000;

// Evaluates a candidate value against minimum and maximum commitments.
// Returns each commitment's result and shortfall, the feasible range, the
// binding commitments, the closest feasible value and, when the bounds
// cannot all hold, which commitments conflict and by how much.
function evaluate(value, rules) {
  const candidate = quantity(value);
  if (!rules.length) throw Error('Add a commitment before rehearsing.');
  const rows = rules.map((rule) => {
    if (!['min', 'max'].includes(rule.kind)) throw Error('Invalid commitment.');
    const limit = quantity(rule.limit);
    const passes = rule.kind === 'min' ? candidate >= limit : candidate <= limit;
    return { ...rule, limit, passes, gap: passes ? 0 : round(Math.abs(candidate - limit)) };
  });
  const mins = rows.filter((r) => r.kind === 'min');
  const maxes = rows.filter((r) => r.kind === 'max');
  const low = Math.max(0, ...mins.map((r) => r.limit));
  const high = Math.min(Infinity, ...maxes.map((r) => r.limit));
  const feasible = low <= high;
  return {
    rows,
    low,
    high: Number.isFinite(high) ? high : null,
    feasible,
    passes: rows.every((r) => r.passes),
    closest: feasible ? Math.max(low, Math.min(high, candidate)) : null,
    binding: rows
      .filter((r) => r.limit === (r.kind === 'min' ? low : high))
      .map((r) => r.key),
    conflict: feasible
      ? null
      : {
          minimums: mins.filter((r) => r.limit === low).map((r) => r.key),
          maximums: maxes.filter((r) => r.limit === high).map((r) => r.key),
          gap: round(low - high),
        },
  };
}

// Lists every row of every decision table in a Confluence ADF document.
// A decision table's header row starts with "Decision"; its second header
// cell names the unit, such as Minutes, Percent or Hours.
function readDecisions(doc) {
  const plain = (node) => node.text ?? (node.content || []).map(plain).join('');
  const found = [];
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'table') {
      const rows = (node.content || []).map((row) =>
        (row.content || []).map((cell) => plain(cell).trim()),
      );
      const header = rows[0] || [];
      if (header[0]?.toLowerCase() === 'decision' && header[1])
        for (const row of rows.slice(1))
          if (row[0]) found.push({ name: row[0], unit: header[1], raw: row[1] ?? '' });
    } else (node.content || []).forEach(visit);
  }
  visit(doc);
  return found;
}

// Reads one named decision. Exactly one row may match, case-insensitively.
function readDecision(doc, name) {
  const wanted = String(name).trim().toLowerCase();
  const matches = readDecisions(doc).filter((row) => row.name.toLowerCase() === wanted);
  if (!matches.length)
    throw Error(`No "${name}" row in a Decision table on the published page.`);
  if (matches.length > 1)
    throw Error(`"${name}" appears ${matches.length} times on the published page. Keep one row.`);
  let value;
  try {
    value = quantity(matches[0].raw);
  } catch {
    throw Error(`The published "${name}" value is not a plain number.`);
  }
  return { value, unit: matches[0].unit };
}

// Data saved before multi-decision support held one decision at the top
// level. Both shapes read as { decisions: [...] }; nothing is rewritten.
function normalise(data) {
  if (!data) return null;
  if (Array.isArray(data.decisions)) return data;
  return { decisions: [{ pageId: data.pageId, name: data.name, rules: data.rules || [] }] };
}

function findDecision(data, name) {
  const wanted = String(name ?? '').trim().toLowerCase();
  const index = data.decisions.findIndex((d) => d.name.toLowerCase() === wanted);
  if (index < 0) throw Error('Choose a connected decision.');
  return index;
}

function issueKey(value, label) {
  const key = String(value ?? '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(key))
    throw Error(`Enter the ${label} as a Jira key, such as PAY-12.`);
  return key;
}

module.exports = {
  MAX_DECISIONS,
  MAX_COMMITMENTS,
  quantity,
  evaluate,
  readDecisions,
  readDecision,
  normalise,
  findDecision,
  issueKey,
};
