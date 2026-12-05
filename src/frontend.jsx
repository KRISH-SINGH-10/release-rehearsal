import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  Heading,
  Stack,
  Text,
  Textfield,
  Label,
  Inline,
  Link,
  SectionMessage,
  RadioGroup,
} from '@forge/react';
import { invoke } from '@forge/bridge';

function App() {
  const [release, setRelease] = useState(null);
  const [form, setForm] = useState({ name: 'Rollback window', kind: 'min' });
  const [preview, setPreview] = useState(null);
  const [verified, setVerified] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState(false);
  async function call(op) {
    const res = await invoke('release', {
      ...form,
      op,
      revision: release?.revision,
    });
    if (res.error) throw Error(res.error);
    return res;
  }
  async function run(op) {
    setBusy(true);
    setError('');
    try {
      if (op === 'preview') {
        setVerified(null);
        setPreview(await call(op));
      } else if (op === 'verify') setVerified(await call(op));
      else {
        if (op !== 'load') await call(op);
        setRelease(await call('load'));
        setEditing(false);
        setVerified(null);
      }
    } catch (e) {
      setError(e.message);
      setVerified(null);
      setPreview(null);
      setRelease(null);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    run('load');
  }, []);
  function field(key, label) {
    return (
      <Stack space="space.050">
        <Label labelFor={key}>{label}</Label>
        <Textfield
          id={key}
          value={form[key] || ''}
          onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        />
      </Stack>
    );
  }
  const button = (label, op) => (
    <Button isDisabled={busy} onClick={() => run(op)}>
      {label}
    </Button>
  );
  const view = verified || preview;
  return (
    <Stack space="space.200">
      {error && (
        <SectionMessage appearance="warning" title="Unable to complete check">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {!release ? (
        button(busy ? 'Loading…' : 'Reload release', 'load')
      ) : !release.name ? (
        <>
          <Heading size="medium">Connect a decision</Heading>
          <Text>
            Use a published Confluence table with headers Decision and Minutes.
            Enter the page ID from its URL.
          </Text>
          {field('pageId', 'Confluence page ID')}
          {field('name', 'Decision row name')}
          {button('Connect decision', 'setup')}
        </>
      ) : (
        <>
          <Heading size="medium">{release.name}</Heading>
          <Text>
            Published · {(verified || release).published.value} minutes ·
            revision {(verified || release).published.version}
          </Text>
          {preview && !verified && preview.revision !== release.revision && (
            <Text>
              Commitments changed since this rehearsal. Rehearse again to use
              the latest revision.
            </Text>
          )}
          {field('value', 'Proposed window in minutes')}
          <Inline space="space.100">
            {button('Rehearse', 'preview')}
            {button('Verify published decision', 'verify')}
          </Inline>
          {view && (
            <SectionMessage
              appearance={
                view.result.closest === view.value ? 'success' : 'warning'
              }
              title={
                (verified ? 'Verified published value' : 'Rehearsal') +
                ' · ' +
                view.value +
                ' min'
              }
            >
              <Text>
                {view.result.closest === null
                  ? 'No feasible window.'
                  : 'Feasible window: ' +
                    view.result.low +
                    ' min to ' +
                    (view.result.high === null
                      ? 'no upper limit'
                      : view.result.high + ' min') +
                    '. Closest feasible value: ' +
                    view.result.closest +
                    ' min.'}
              </Text>
              <Text>
                Binding commitments · {view.result.binding.join(', ') || 'None'}
              </Text>
              {view.result.rows.map((r) => (
                <Text key={r.id}>
                  {r.key} · {r.owner} · {r.kind} {r.limit} min ·{' '}
                  {r.passes ? 'Passes' : 'Needs action'}
                </Text>
              ))}
              {verified && preview && (
                <Text>
                  Rehearsed {preview.value} min at page revision{' '}
                  {preview.published.version}, commitments revision{' '}
                  {preview.revision}. Published {verified.value} min at page
                  revision {verified.published.version}, commitments revision{' '}
                  {verified.revision}.
                </Text>
              )}
              {verified &&
                preview &&
                verified.rules.map((rule) => {
                  const previous = preview.rules.find(
                    (item) => item.id === rule.id,
                  );
                  if (
                    previous?.kind === rule.kind &&
                    previous.limit === rule.limit
                  )
                    return null;
                  return (
                    <Text key={rule.id}>
                      {rule.key} ·{' '}
                      {previous
                        ? previous.kind + ' ' + previous.limit
                        : 'New commitment'}{' '}
                      → {rule.kind} {rule.limit} min
                    </Text>
                  );
                })}
            </SectionMessage>
          )}
          <Heading size="small">Team commitments</Heading>
          {release.rules.map((r) => (
            <Text key={r.id}>
              <Link href={'/browse/' + r.key}>{r.key}</Link> · {r.owner} ·{' '}
              {r.kind} {r.limit} min
            </Text>
          ))}
          <Button onClick={() => setEditing(!editing)}>
            {editing ? 'Close editor' : 'Add or revise commitment'}
          </Button>
          {editing && (
            <Stack space="space.100">
              {field('issueKey', 'Team Jira issue key')}
              <RadioGroup
                name="kind"
                value={form.kind}
                options={[
                  { label: 'Minimum', value: 'min' },
                  { label: 'Maximum', value: 'max' },
                ]}
                onChange={(e) => setForm({ ...form, kind: e.target.value })}
              />
              {field('limit', 'Threshold in minutes')}
              {field('reason', 'Reason for revision')}
              {field('evidence', 'Evidence Jira issue key for revision')}
              {button('Save commitment', 'rule')}
            </Stack>
          )}
          <Button onClick={() => setHistory(!history)}>
            Recent change history
          </Button>
          {history &&
            release.history.map((h, i) => (
              <Text key={i}>
                {h.time} · {h.description} · page v{h.pageVersion} · {h.actor}{' '}
                {h.reason} {h.evidence}
              </Text>
            ))}
        </>
      )}
    </Stack>
  );
}
ForgeReconciler.render(<App />);
