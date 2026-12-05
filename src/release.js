const {
  MAX_DECISIONS,
  MAX_COMMITMENTS,
  quantity,
  evaluate,
  readDecision,
  normalise,
  findDecision,
  issueKey,
} = require('./domain');

const HISTORY_LENGTH = 10;

// Turns an Atlassian REST failure into a message the release lead can act on.
function failure(status, what) {
  if (status === 401 || status === 403) return `You don't have access to ${what}.`;
  if (status === 404) return `Couldn't find ${what}, or you don't have access to it.`;
  if (status === 429) return 'Atlassian is limiting requests right now. Wait a moment and try again.';
  return `Couldn't read ${what} (HTTP ${status}). Try again.`;
}

module.exports = function createReleaseResolver({ api, route, kvs, Filter, FilterConditions }) {
  const entity = kvs.entity('rehearsal');

  // Every read runs as the viewer, so the panel never shows Jira or
  // Confluence content the viewer couldn't open themselves.
  function session() {
    const issues = new Map();
    const pages = new Map();
    async function json(response, what) {
      if (!response.ok) throw Error(failure(response.status, what));
      return response.json();
    }
    function issue(id, what = 'Jira issue ' + id) {
      if (!issues.has(id))
        issues.set(
          id,
          api
            .asUser()
            .requestJira(route`/rest/api/3/issue/${id}?fields=assignee,summary`)
            .then((r) => json(r, what)),
        );
      return issues.get(id);
    }
    function page(pageId) {
      if (!pages.has(pageId))
        pages.set(
          pageId,
          api
            .asUser()
            .requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`)
            .then((r) => json(r, 'Confluence page ' + pageId)),
        );
      return pages.get(pageId);
    }
    async function canEdit(id, what) {
      const result = await json(
        await api
          .asUser()
          .requestJira(route`/rest/api/3/mypermissions?issueId=${id}&permissions=EDIT_ISSUES`),
        what,
      );
      if (!result.permissions?.EDIT_ISSUES?.havePermission)
        throw Error(`You need permission to edit ${what}.`);
    }
    async function source(decision) {
      const body = await page(decision.pageId);
      let doc;
      try {
        doc = JSON.parse(body.body.atlas_doc_format.value);
      } catch {
        throw Error('The published page body could not be read.');
      }
      return { ...readDecision(doc, decision.name), version: body.version.number };
    }
    // Reads one decision's published value and its commitments' owners.
    async function view(decision) {
      const published = await source(decision);
      const rules = await Promise.all(
        decision.rules.map(async (rule) => {
          const item = await issue(rule.id, 'a Jira issue linked to ' + decision.name);
          return {
            ...rule,
            key: item.key,
            owner: item.fields.assignee?.displayName || 'Unassigned',
          };
        }),
      );
      return {
        name: decision.name,
        pageId: decision.pageId,
        unit: published.unit,
        published: { value: published.value, version: published.version },
        rules,
      };
    }
    // Like view, but one unreadable decision doesn't hide the others.
    // Nothing about a restricted decision except its name is returned.
    async function safeView(decision) {
      try {
        return await view(decision);
      } catch (error) {
        return { name: decision.name, error: error.message };
      }
    }
    return { issue, canEdit, source, view, safeView };
  }

  async function history(key, revision, isReadable, s) {
    const entries = [];
    for (let n = revision; n > Math.max(0, revision - HISTORY_LENGTH); n--) {
      const entry = (await entity.get(key + '-' + n))?.data;
      if (!entry) continue;
      if (!isReadable(entry.decision)) continue;
      if (entry.evidence) {
        try {
          entry.evidence = (await s.issue(entry.evidence)).key;
        } catch {
          entry.evidence = 'Restricted';
        }
      }
      entries.push({ ...entry, revision: n });
    }
    return entries;
  }

  // Applies one edit and returns the new data and a history entry.
  async function edit(payload, data, s) {
    if (payload.op === 'setup' || payload.op === 'connect') {
      const pageId = String(payload.pageId ?? '').trim();
      const name = String(payload.name ?? '').trim();
      if (!/^\d+$/.test(pageId)) throw Error('Enter the numeric page ID from the Confluence URL.');
      if (!name || name.length > 100) throw Error('Enter the decision row name.');
      const decisions = data?.decisions || [];
      if (decisions.some((d) => d.name.toLowerCase() === name.toLowerCase()))
        throw Error(`"${name}" is already connected.`);
      if (decisions.length >= MAX_DECISIONS)
        throw Error(`A release can track ${MAX_DECISIONS} decisions.`);
      const decision = { pageId, name, rules: [] };
      await s.source(decision); // Fail now on a wrong page or row name.
      return {
        data: { decisions: [...decisions, decision] },
        change: { decision: name, description: 'Connected published decision' },
      };
    }
    if (!data) throw Error('Connect a decision first.');
    const index = findDecision(data, payload.decision ?? data.decisions[0].name);
    const decision = data.decisions[index];
    const key = issueKey(payload.issueKey, 'team issue');
    let linked;
    try {
      linked = await s.issue(key);
    } catch (error) {
      // A deleted or now-hidden team issue can still be removed by the key
      // it was saved under, so one lost issue never blocks a decision.
      const saved = decision.rules.find((r) => r.key === key);
      if (payload.op !== 'remove' || !saved) throw error;
      linked = { id: saved.id, key };
    }
    const old = decision.rules.find((r) => r.id === linked.id);
    const reason = String(payload.reason ?? '').trim().slice(0, 500);
    let rules;
    let description;
    let evidence;
    if (payload.op === 'remove') {
      if (!old) throw Error(`${linked.key} has no commitment on ${decision.name}.`);
      if (!reason) throw Error('Record why this commitment no longer applies.');
      rules = decision.rules.filter((r) => r.id !== linked.id);
      description = `${linked.key} removed (was ${old.kind} ${old.limit})`;
    } else {
      await s.canEdit(linked.id, linked.key);
      if (!linked.fields.assignee)
        throw Error(`Assign ${linked.key} to its accountable owner first.`);
      if (!['min', 'max'].includes(payload.kind)) throw Error('Choose a minimum or maximum.');
      const rule = { id: linked.id, key: linked.key, limit: quantity(payload.limit), kind: payload.kind };
      if (old && old.kind === rule.kind && old.limit === rule.limit)
        throw Error(`${linked.key} already commits to ${rule.kind} ${rule.limit}.`);
      if (!old && decision.rules.length >= MAX_COMMITMENTS)
        throw Error(`A decision supports ${MAX_COMMITMENTS} commitments.`);
      if (old) {
        if (!reason) throw Error('Record a reason for the revision.');
        if (!String(payload.evidence ?? '').trim())
          throw Error('Enter the evidence Jira issue key for the revision.');
      }
      rules = [...decision.rules.filter((r) => r.id !== linked.id), rule];
      description =
        linked.key + ' ' + (old ? `${old.kind} ${old.limit} → ` : '') + `${rule.kind} ${rule.limit}`;
    }
    if (String(payload.evidence ?? '').trim())
      evidence = await s.issue(issueKey(payload.evidence, 'evidence issue'));
    const decisions = data.decisions.map((d, i) => (i === index ? { ...d, rules } : d));
    return {
      data: { decisions },
      change: { decision: decision.name, description, reason, evidence: evidence?.id || '' },
    };
  }

  return async function release({ payload = {}, context }) {
    try {
      const s = session();
      const id = context.extension.issue.id;
      await s.issue(id, 'this release issue');
      const key = 'release-' + id;
      const record = await entity.get(key);
      const revision = record?.revision || 0;
      const data = normalise(record?.data);

      if (['setup', 'connect', 'rule', 'remove'].includes(payload.op)) {
        await s.canEdit(id, 'this release issue');
        if (revision !== payload.revision)
          throw Error('Someone else changed this release. Reload and try again.');
        const { data: next, change } = await edit(payload, data, s);
        const changed = next.decisions.find((d) => d.name === change.decision);
        const observed = await s.source(changed);
        const conditions = new Filter().and(
          'revision',
          revision ? FilterConditions.equalTo(revision) : FilterConditions.notExists(),
        );
        await kvs
          .transact()
          .set(key, { revision: revision + 1, data: next }, { entityName: 'rehearsal', conditions })
          .set(
            key + '-' + (revision + 1),
            {
              revision: revision + 1,
              data: {
                ...change,
                actor: context.accountId,
                time: new Date().toISOString(),
                pageVersion: observed.version,
              },
            },
            { entityName: 'rehearsal' },
          )
          .execute();
        return { saved: true, revision: revision + 1 };
      }

      if (payload.op === 'load' || !payload.op) {
        if (!data) return { revision };
        const decisions = await Promise.all(data.decisions.map(s.safeView));
        // Entries saved before multi-decision support belong to the first decision.
        const readable = new Set(
          decisions.filter((d) => !d.error).map((d) => d.name.toLowerCase()),
        );
        const isReadable = (name) =>
          readable.has((name || data.decisions[0].name).toLowerCase());
        return { revision, decisions, history: await history(key, revision, isReadable, s) };
      }

      if (payload.op !== 'preview' && payload.op !== 'verify') throw Error('Unknown action.');
      if (!data) throw Error('Connect a decision first.');
      const current = await s.view(
        data.decisions[findDecision(data, payload.decision ?? data.decisions[0].name)],
      );
      const value = payload.op === 'verify' ? current.published.value : quantity(payload.value);
      return { ...current, revision, value, result: evaluate(value, current.rules) };
    } catch (error) {
      return { error: String(error?.message || 'Unable to complete the check.').slice(0, 250) };
    }
  };
};
