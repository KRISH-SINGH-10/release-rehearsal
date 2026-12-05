import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  DynamicTable,
  Heading,
  Inline,
  Label,
  Link,
  Lozenge,
  RadioGroup,
  SectionMessage,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  Textfield,
  User,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

async function call(op, payload) {
  const res = await invoke('release', { ...payload, op });
  if (res?.error) throw Error(res.error);
  return res;
}

const amount = (value, unit) => `${value} ${String(unit || '').toLowerCase()}`.trim();
const bound = (rule, unit) => `${rule.kind === 'min' ? 'At least' : 'At most'} ${amount(rule.limit, unit)}`;
const when = (iso) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
};
const confluenceLink = (pageId) => '/wiki/pages/viewpage.action?pageId=' + pageId;

function Field({ id, label, value, onChange, helper }) {
  return (
    <Stack space="space.050">
      <Label labelFor={id}>{label}</Label>
      <Textfield id={id} value={value || ''} onChange={(e) => onChange(e.target.value)} />
      {helper && (
        <Text size="small" color="color.text.subtlest">
          {helper}
        </Text>
      )}
    </Stack>
  );
}

// A horizontal scale from 0 to a little past the largest number in play.
// Green is the range every commitment accepts; red is where at least one
// commitment fails. The pointer marks the value being checked.
function RangeBar({ result, value, published, unit }) {
  const limits = result.rows.map((r) => r.limit);
  const top = Math.max(1, value, published ?? 0, ...limits) * 1.15;
  const pct = (n) => Math.max(0, Math.min(100, (n / top) * 100));
  const segment = (width, background, key) =>
    width > 0 ? (
      <Box key={key} xcss={xcss({ width: width + '%', height: '12px', backgroundColor: background })} />
    ) : null;
  const low = pct(result.low);
  const high = result.high === null ? 100 : pct(result.high);
  const bar = result.feasible
    ? [
        segment(low, 'color.background.danger', 'below'),
        segment(high - low, 'color.background.success.bold', 'range'),
        segment(100 - high, 'color.background.danger', 'above'),
      ]
    : [
        segment(high, 'color.background.danger', 'below'),
        segment(low - high, 'color.background.danger.bold', 'gap'),
        segment(100 - low, 'color.background.danger', 'above'),
      ];
  const at = pct(value);
  const label = (text) => (
    <Text size="small" weight="bold">
      {text}
    </Text>
  );
  const pointer =
    at <= 70 ? (
      <Inline space="space.0">
        <Box xcss={xcss({ width: at + '%' })} />
        {label('▲ ' + amount(value, unit))}
      </Inline>
    ) : (
      <Inline space="space.0" alignInline="end">
        {label(amount(value, unit) + ' ▲')}
        <Box xcss={xcss({ width: 100 - at + '%' })} />
      </Inline>
    );
  return (
    <Stack space="space.050">
      <Box xcss={xcss({ backgroundColor: 'color.background.neutral' })}>
        <Inline space="space.0">{bar}</Inline>
      </Box>
      {pointer}
      <Inline spread="space-between">
        <Text size="small" color="color.text.subtlest">
          0
        </Text>
        <Text size="small" color="color.text.subtlest">
          {!result.feasible
            ? 'No value satisfies every commitment'
            : result.high === null
              ? `Every commitment accepts ${amount(result.low, unit)} or more`
              : `Every commitment accepts ${result.low}–${amount(result.high, unit)}`}
        </Text>
        <Text size="small" color="color.text.subtlest">
          {Math.round(top)}
        </Text>
      </Inline>
    </Stack>
  );
}

function Outcome({ view, unit, verified, preview }) {
  const { result, value } = view;
  const failing = result.rows.filter((r) => !r.passes);
  const appearance = result.passes ? 'success' : result.feasible ? 'warning' : 'error';
  const subject = (verified ? 'Published value ' : 'Rehearsal ') + amount(value, unit);
  const title = result.passes
    ? `${subject} meets every commitment`
    : result.feasible
      ? `${subject} needs action from ${failing.length} ${failing.length === 1 ? 'owner' : 'owners'}`
      : `${subject}: the commitments conflict`;
  return (
    <SectionMessage appearance={appearance} title={title}>
      <Stack space="space.150">
        {result.feasible ? (
          !result.passes && (
            <Text>
              The closest value every owner accepts is <Text weight="bold">{amount(result.closest, unit)}</Text>.
            </Text>
          )
        ) : (
          <Text>
            {result.conflict.minimums.join(', ')} need at least {amount(result.low, unit)}, but{' '}
            {result.conflict.maximums.join(', ')} allow at most {amount(result.high, unit)}. No value works
            until one of these commitments changes by {amount(result.conflict.gap, unit)}.
          </Text>
        )}
        <RangeBar result={result} value={value} published={view.published?.value} unit={unit} />
        <DynamicTable
          caption="Result per commitment"
          head={{
            cells: [
              { key: 'issue', content: 'Issue' },
              { key: 'owner', content: 'Owner' },
              { key: 'bound', content: 'Commitment' },
              { key: 'result', content: 'Result' },
            ],
          }}
          rows={result.rows.map((r) => ({
            key: r.id,
            cells: [
              { key: 'issue', content: <Link href={'/browse/' + r.key}>{r.key}</Link> },
              { key: 'owner', content: r.owner },
              { key: 'bound', content: bound(r, unit) },
              {
                key: 'result',
                content: r.passes ? (
                  <Lozenge appearance="success">Passes</Lozenge>
                ) : (
                  <Lozenge appearance="removed">{'Off by ' + amount(r.gap, unit)}</Lozenge>
                ),
              },
            ],
          }))}
        />
        <Text size="small" color="color.text.subtle">
          Binding commitments: {result.binding.join(', ') || 'none'}.
        </Text>
        {verified && preview && <Comparison preview={preview} verified={verified} unit={unit} />}
      </Stack>
    </SectionMessage>
  );
}

// After a verify, explain what moved since the last rehearsal.
function Comparison({ preview, verified, unit }) {
  const changes = verified.rules
    .map((rule) => {
      const before = preview.rules.find((item) => item.id === rule.id);
      if (before?.kind === rule.kind && before.limit === rule.limit) return null;
      return `${rule.key}: ${before ? bound(before, unit) : 'new commitment'} → ${bound(rule, unit)}`;
    })
    .filter(Boolean);
  const removed = preview.rules.filter((r) => !verified.rules.some((v) => v.id === r.id));
  return (
    <Stack space="space.050">
      <Text size="small">
        Rehearsed {amount(preview.value, unit)} against page version {preview.published.version}. Published{' '}
        {amount(verified.value, unit)} at page version {verified.published.version}.
      </Text>
      {changes.map((line) => (
        <Text size="small" key={line}>
          {line}
        </Text>
      ))}
      {removed.map((r) => (
        <Text size="small" key={r.id}>
          {r.key}: commitment removed
        </Text>
      ))}
    </Stack>
  );
}

function CommitmentEditor({ decision, unit, revision, onSaved }) {
  const [form, setForm] = useState({ kind: 'min' });
  const [mode, setMode] = useState('rule');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (value) => setForm({ ...form, [key]: value });
  const existing = decision.rules.find(
    (r) => r.key.toUpperCase() === String(form.issueKey || '').trim().toUpperCase(),
  );
  async function save() {
    setBusy(true);
    setError('');
    try {
      await call(mode, { ...form, decision: decision.name, revision });
      setForm({ kind: 'min' });
      await onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Box xcss={xcss({ padding: 'space.200', backgroundColor: 'color.background.neutral.subtle' })}>
      <Stack space="space.150">
        <Inline space="space.100">
          <Button isSelected={mode === 'rule'} onClick={() => setMode('rule')}>
            Add or revise
          </Button>
          <Button isSelected={mode === 'remove'} onClick={() => setMode('remove')}>
            Remove
          </Button>
        </Inline>
        <Field
          id={'issue-' + decision.name}
          label="Team Jira issue key"
          value={form.issueKey}
          onChange={set('issueKey')}
          helper="The issue's assignee is the accountable owner."
        />
        {mode === 'rule' && (
          <>
            <RadioGroup
              name={'kind-' + decision.name}
              value={form.kind}
              options={[
                { label: 'Minimum (needs at least)', value: 'min' },
                { label: 'Maximum (can allow at most)', value: 'max' },
              ]}
              onChange={(e) => set('kind')(e.target.value)}
            />
            <Field id={'limit-' + decision.name} label={'Threshold (' + unit + ')'} value={form.limit} onChange={set('limit')} />
          </>
        )}
        {(mode === 'remove' || existing) && (
          <Text size="small" color="color.text.subtle">
            {existing
              ? `${existing.key} currently commits to ${bound(existing, unit).toLowerCase()}. `
              : ''}
            {mode === 'remove' ? 'A reason is required.' : 'Revisions need a reason and an evidence issue.'}
          </Text>
        )}
        <Field id={'reason-' + decision.name} label="Reason" value={form.reason} onChange={set('reason')} />
        <Field
          id={'evidence-' + decision.name}
          label="Evidence Jira issue key"
          value={form.evidence}
          onChange={set('evidence')}
          helper="For example, the drill or test that justifies the change."
        />
        {error && (
          <SectionMessage appearance="warning" title="Not saved">
            <Text>{error}</Text>
          </SectionMessage>
        )}
        <Inline>
          <Button appearance="primary" isDisabled={busy} onClick={save}>
            {busy ? 'Saving…' : mode === 'remove' ? 'Remove commitment' : 'Save commitment'}
          </Button>
        </Inline>
      </Stack>
    </Box>
  );
}

function History({ entries }) {
  if (!entries.length) return <Text>No changes recorded yet.</Text>;
  return (
    <DynamicTable
      caption="Recent changes"
      head={{
        cells: [
          { key: 'change', content: 'Change' },
          { key: 'why', content: 'Reason and evidence' },
          { key: 'who', content: 'Who and when' },
        ],
      }}
      rows={entries.map((h) => ({
        key: String(h.revision),
        cells: [
          {
            key: 'change',
            content: (h.decision ? h.decision + ': ' : '') + h.description + ' (page v' + h.pageVersion + ')',
          },
          {
            key: 'why',
            content: (
              <Stack space="space.050">
                {h.reason && <Text>{h.reason}</Text>}
                {h.evidence &&
                  (h.evidence === 'Restricted' ? (
                    <Text>Evidence restricted</Text>
                  ) : (
                    <Link href={'/browse/' + h.evidence}>{h.evidence}</Link>
                  ))}
              </Stack>
            ),
          },
          {
            key: 'who',
            content: (
              <Stack space="space.050">
                <User accountId={h.actor} />
                <Text size="small">{when(h.time)}</Text>
              </Stack>
            ),
          },
        ],
      }))}
    />
  );
}

function Decision({ decision, revision, reload }) {
  const [value, setValue] = useState('');
  const [preview, setPreview] = useState(null);
  const [verified, setVerified] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  if (decision.error)
    return (
      <SectionMessage appearance="warning" title={decision.name + ' is unavailable to you'}>
        <Text>{decision.error}</Text>
      </SectionMessage>
    );
  const unit = decision.unit;
  async function check(op) {
    setBusy(op);
    setError('');
    try {
      const res = await call(op, { decision: decision.name, value });
      if (op === 'preview') {
        setPreview(res);
        setVerified(null);
      } else setVerified(res);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy('');
    }
  }
  const view = verified || preview;
  const stale = preview && !verified && preview.revision !== revision;
  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Text>
          Published in Confluence: <Text weight="bold">{amount(decision.published.value, unit)}</Text>
        </Text>
        <Lozenge>{'Page v' + decision.published.version}</Lozenge>
        <Link href={confluenceLink(decision.pageId)} openNewTab>
          Open page
        </Link>
      </Inline>
      <Inline space="space.100" alignBlock="end" shouldWrap>
        <Box xcss={xcss({ width: '180px' })}>
          <Field id={'value-' + decision.name} label={'Value to rehearse (' + unit + ')'} value={value} onChange={setValue} />
        </Box>
        <Button appearance="primary" isDisabled={!!busy} onClick={() => check('preview')}>
          {busy === 'preview' ? 'Rehearsing…' : 'Rehearse'}
        </Button>
        <Button isDisabled={!!busy} onClick={() => check('verify')}>
          {busy === 'verify' ? 'Reading Confluence…' : 'Verify published decision'}
        </Button>
      </Inline>
      {error && (
        <SectionMessage appearance="warning" title="Check not completed">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {stale && (
        <SectionMessage appearance="information">
          <Text>Commitments changed since this rehearsal. Rehearse again to use the latest set.</Text>
        </SectionMessage>
      )}
      {view && <Outcome view={view} unit={unit} verified={verified} preview={preview} />}
      <Heading size="small">Team commitments</Heading>
      {decision.rules.length ? (
        <DynamicTable
          caption={'Commitments on ' + decision.name}
          head={{
            cells: [
              { key: 'issue', content: 'Issue' },
              { key: 'owner', content: 'Owner' },
              { key: 'bound', content: 'Commitment' },
            ],
          }}
          rows={decision.rules.map((r) => ({
            key: r.id,
            cells: [
              { key: 'issue', content: <Link href={'/browse/' + r.key}>{r.key}</Link> },
              { key: 'owner', content: r.owner },
              { key: 'bound', content: bound(r, unit) },
            ],
          }))}
        />
      ) : (
        <Text>No commitments yet. Add the first team's minimum or maximum below.</Text>
      )}
      <Inline>
        <Button onClick={() => setEditing(!editing)}>
          {editing ? 'Close editor' : 'Add, revise or remove a commitment'}
        </Button>
      </Inline>
      {editing && (
        <CommitmentEditor
          decision={decision}
          unit={unit}
          revision={revision}
          onSaved={async () => {
            setEditing(false);
            await reload();
          }}
        />
      )}
    </Stack>
  );
}

function Connect({ revision, first, defaultPage, onSaved }) {
  const [form, setForm] = useState({ pageId: defaultPage || '', name: first ? 'Rollback window' : '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save() {
    setBusy(true);
    setError('');
    try {
      await call('connect', { ...form, revision });
      await onSaved(form.name.trim());
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Stack space="space.150">
      <Heading size="small">{first ? 'Connect a published decision' : 'Connect another decision'}</Heading>
      <Text>
        Publish a Confluence table whose header row is <Text weight="bold">Decision</Text> and a unit such as{' '}
        <Text weight="bold">Minutes</Text> or <Text weight="bold">Percent</Text>, with one row per decision. Then
        enter the page ID from its URL and the row name.
      </Text>
      <Field id="pageId" label="Confluence page ID" value={form.pageId} onChange={(v) => setForm({ ...form, pageId: v })} />
      <Field id="name" label="Decision row name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
      {error && (
        <SectionMessage appearance="warning" title="Not connected">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      <Inline>
        <Button appearance="primary" isDisabled={busy} onClick={save}>
          {busy ? 'Checking the page…' : 'Connect decision'}
        </Button>
      </Inline>
    </Stack>
  );
}

function App() {
  const [release, setRelease] = useState(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(0);
  const [panel, setPanel] = useState('');
  async function load(select) {
    setError('');
    try {
      const next = await call('load', {});
      setRelease(next);
      if (select) {
        const index = next.decisions?.findIndex((d) => d.name.toLowerCase() === select.toLowerCase());
        if (index >= 0) setSelected(index);
      }
      setPanel('');
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    load();
  }, []);
  if (error)
    return (
      <SectionMessage appearance="warning" title="Release Rehearsal couldn't load">
        <Stack space="space.100">
          <Text>{error}</Text>
          <Inline>
            <Button onClick={() => load()}>Try again</Button>
          </Inline>
        </Stack>
      </SectionMessage>
    );
  if (!release) return <Spinner label="Loading release" />;
  if (!release.decisions) return <Connect first revision={release.revision} onSaved={load} />;
  const decisions = release.decisions;
  const current = Math.min(selected, decisions.length - 1);
  const body = (decision) => (
    <Decision key={decision.name} decision={decision} revision={release.revision} reload={load} />
  );
  return (
    <Stack space="space.200">
      {decisions.length === 1 ? (
        <Stack space="space.100">
          <Heading size="medium">{decisions[0].name}</Heading>
          {body(decisions[0])}
        </Stack>
      ) : (
        <Tabs id="decisions" selected={current} onChange={setSelected}>
          <TabList>
            {decisions.map((d) => (
              <Tab key={d.name}>{d.name}</Tab>
            ))}
          </TabList>
          {decisions.map((d) => (
            <TabPanel key={d.name}>
              <Box xcss={xcss({ paddingTop: 'space.200', width: '100%' })}>{body(d)}</Box>
            </TabPanel>
          ))}
        </Tabs>
      )}
      <Inline space="space.100">
        <Button appearance="subtle" onClick={() => setPanel(panel === 'history' ? '' : 'history')}>
          {panel === 'history' ? 'Hide change history' : 'Change history'}
        </Button>
        {decisions.length < 10 && (
          <Button appearance="subtle" onClick={() => setPanel(panel === 'connect' ? '' : 'connect')}>
            {panel === 'connect' ? 'Cancel' : 'Connect another decision'}
          </Button>
        )}
      </Inline>
      {panel === 'history' && <History entries={release.history || []} />}
      {panel === 'connect' && (
        <Connect
          revision={release.revision}
          defaultPage={decisions.find((d) => d.pageId)?.pageId}
          onSaved={load}
        />
      )}
    </Stack>
  );
}

ForgeReconciler.render(<App />);
