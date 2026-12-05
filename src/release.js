const { minutes, evaluate, readDecision } = require('./domain');
module.exports = function createReleaseResolver({
  api,
  route,
  kvs,
  Filter,
  FilterConditions,
}) {
  const entity = kvs.entity('rehearsal');
  async function json(response) {
    if (!response.ok)
      throw Error(
        'Unable to verify. Check access to the release, linked issues, and published page.',
      );
    return response.json();
  }
  async function issue(id) {
    return json(
      await api
        .asUser()
        .requestJira(route`/rest/api/3/issue/${id}?fields=assignee,summary`),
    );
  }
  async function canEdit(id) {
    const permissions = await json(
      await api
        .asUser()
        .requestJira(
          route`/rest/api/3/mypermissions?issueId=${id}&permissions=EDIT_ISSUES`,
        ),
    );
    if (!permissions.permissions.EDIT_ISSUES?.havePermission)
      throw Error('Edit permission is required.');
  }
  async function source(pageId, name) {
    const page = await json(
      await api
        .asUser()
        .requestConfluence(
          route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`,
        ),
    );
    return {
      value: readDecision(JSON.parse(page.body.atlas_doc_format.value), name),
      version: page.version.number,
    };
  }
  async function snapshot(data) {
    const published = await source(data.pageId, data.name);
    const rules = await Promise.all(
      data.rules.map(async (rule) => {
        const item = await issue(rule.id);
        return {
          ...rule,
          key: item.key,
          owner: item.fields.assignee?.displayName || 'Unassigned',
        };
      }),
    );
    return { published, rules };
  }
  return async function release({ payload, context }) {
    try {
      const id = context.extension.issue.id;
      await issue(id);
      const key = 'release-' + id;
      const record = await entity.get(key);
      const revision = record?.revision || 0;
      let data = record?.data;
      if (payload.op === 'load' && !data) return { revision };
      if (['setup', 'rule'].includes(payload.op)) {
        await canEdit(id);
        if (revision !== payload.revision)
          throw Error('Another editor changed this release. Reload and retry.');
        let change;
        if (payload.op === 'setup') {
          if (data) throw Error('Release already configured.');
          if (!/^\d+$/.test(payload.pageId) || !payload.name?.trim())
            throw Error('Enter a page ID and decision name.');
          data = {
            pageId: payload.pageId,
            name: payload.name.trim(),
            rules: [],
          };
          change = { description: 'Connected published decision' };
        } else {
          if (!data) throw Error('Connect a decision first.');
          if (!payload.issueKey?.trim())
            throw Error('Enter the team Jira issue key.');
          const linked = await issue(payload.issueKey.trim());
          await canEdit(linked.id);
          if (!linked.fields.assignee)
            throw Error(
              'Assign the Jira issue to its accountable owner first.',
            );
          if (!['min', 'max'].includes(payload.kind))
            throw Error('Choose a minimum or maximum.');
          const rule = {
            id: linked.id,
            limit: minutes(payload.limit),
            kind: payload.kind,
          };
          const old = data.rules.find((r) => r.id === linked.id);
          if (!old && data.rules.length >= 50)
            throw Error('This release supports 50 commitments.');
          let evidence;
          if (old) {
            if (!payload.reason?.trim())
              throw Error('Record a reason for the revision.');
            if (!payload.evidence?.trim())
              throw Error('Enter the evidence Jira issue key.');
            evidence = await issue(payload.evidence.trim());
          }
          change = {
            description:
              linked.key +
              ' ' +
              (old ? old.kind + ' ' + old.limit + ' → ' : '') +
              rule.kind +
              ' ' +
              rule.limit,
            reason: payload.reason?.slice(0, 500) || '',
            evidence: evidence?.id || '',
          };
          data = {
            ...data,
            rules: [...data.rules.filter((r) => r.id !== linked.id), rule],
          };
        }
        const observed = await snapshot(data);
        const conditions = new Filter().and(
          'revision',
          revision
            ? FilterConditions.equalTo(revision)
            : FilterConditions.notExists(),
        );
        await kvs
          .transact()
          .set(
            key,
            { revision: revision + 1, data },
            { entityName: 'rehearsal', conditions },
          )
          .set(
            key + '-' + (revision + 1),
            {
              revision: revision + 1,
              data: {
                ...change,
                actor: context.accountId,
                time: new Date().toISOString(),
                pageVersion: observed.published.version,
              },
            },
            { entityName: 'rehearsal' },
          )
          .execute();
        return { saved: true };
      }
      const current = await snapshot(data);
      if (payload.op === 'load') {
        const history = [];
        for (let n = revision; n > Math.max(0, revision - 10); n--) {
          const entry = (await entity.get(key + '-' + n))?.data;
          if (entry?.evidence) {
            try {
              entry.evidence = (await issue(entry.evidence)).key;
            } catch {
              entry.evidence = 'Restricted';
            }
          }
          if (entry) history.push(entry);
        }
        return {
          revision,
          name: data.name,
          pageId: data.pageId,
          ...current,
          history,
        };
      }
      const value =
        payload.op === 'verify'
          ? current.published.value
          : minutes(payload.value);
      return {
        ...current,
        revision,
        value,
        result: evaluate(value, current.rules),
      };
    } catch (error) {
      return { error: error.message?.slice(0, 250) || 'Unable to verify.' };
    }
  };
};
