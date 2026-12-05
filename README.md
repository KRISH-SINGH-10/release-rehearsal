# Release Rehearsal

Release Rehearsal is a Jira issue panel built on Atlassian Forge. A release lead uses it to try out a numeric release decision before anyone commits to it. Examples are a rollback window, a canary traffic share or a change-freeze length. The panel checks the value against the minimum or maximum that each team has committed to on its own Jira issue. It then shows which owners would need to act, the range every owner accepts and, when no value works, which commitments conflict and by how much. After a person publishes the decision in Confluence, the panel reads the published page back and checks the real value.

The app uses no AI model. Every result comes from plain arithmetic on data the viewer is already allowed to see, so the same inputs always give the same, explainable answer.

## What it does

| Step | What happens |
| --- | --- |
| Connect | Link a row of a Confluence **Decision** table, such as *Rollback window, 30* under the header *Decision, Minutes*. The panel reads the page before it saves the link, so a wrong page ID or row name fails straight away. |
| Commit | Each team records a minimum ("we need at least 20 minutes") or a maximum ("we can allow at most 18") on an assigned Jira issue. The assignee is the accountable owner. |
| Rehearse | Enter a value. The panel shows a pass or *off by N* result for each commitment, a range bar with the band every owner accepts, the binding commitments and the closest workable value. |
| Resolve | Revising or removing a commitment needs a reason. A revision also needs an evidence issue, such as the drill that proved a faster rollback. Every change is kept with its author, its time and the page version it was made against. |
| Verify | After the decision is published, **Verify published decision** re-reads Confluence. It checks the live value against the current commitments and lists what changed since the rehearsal. |

One release issue can track up to 10 decisions, each in its own tab, with up to 50 commitments each. The second header cell of a decision table names the unit, so one page can hold several decisions:

| Decision | Minutes |
| --- | --- |
| Rollback window | 18 |

| Decision | Percent |
| --- | --- |
| Canary traffic | 5 |

## How it works

- **Frontend.** `src/frontend.jsx` is a native UI Kit panel. It contains the range bar (built from Box primitives), the results and commitments tables, the tabs for each decision and the change history.
- **Resolver.** `src/release.js` makes every Jira and Confluence call with `asUser()`, so nobody sees an issue, page or value they couldn't open themselves. If one decision's page or issue is restricted, only that decision is hidden; its history entries are hidden too. Error messages say what could not be read and why: no access, not found or rate-limited.
- **Domain.** `src/domain.js` holds the pure logic. It evaluates commitments, parses decision tables from Confluence's document format and validates input. It has no Forge imports.
- **Storage.** Forge hosted storage holds one record per release issue and one record per change. Writes are transactional and conditional on the revision, so two editors cannot overwrite each other silently. Data saved by the earlier single-decision version is read as-is, without migration.
- **Scopes.** `read:jira-work`, `read:jira-user`, `read:page:confluence` and `storage:app`. The app writes to app storage only. People still edit and publish Jira and Confluence themselves.

## Develop

```powershell
npm ci
npm test
npx forge login
npx forge lint
npx forge deploy -e development
npx forge install list
```

The manifest already holds the registered app ID. Do not run `forge register`. The tests in `test/` cover the decision logic and the resolver against a simulated Jira, Confluence and storage. They include permissions, restricted pages, conflicts, write failures and data saved by older versions.

## Try it

See [docs/codegeist-submission.md](docs/codegeist-submission.md#instructions-for-judges) for the judge walkthrough. It runs the complete story: a failed rehearsal, a conflict between two teams, an evidence-backed revision and verification of the published value.

## Status and limits

- This is a hackathon build. The single-decision version was tested end to end on one developer site. This version is covered by the automated tests and still needs the same live run. It has not been piloted with independent teams, so this README makes no claims about time saved or incidents avoided.
- Commitments are numeric minimums and maximums. Other kinds of constraint, such as "one of" or dependencies between decisions, are out of scope.
- If a linked team issue is deleted or hidden, its decision shows an error until someone removes that commitment by its issue key. Commitments saved before this version are matched by issue ID only, so they need the issue to be readable.

[Privacy policy](docs/privacy-policy.md) · [Terms of service](docs/terms-of-service.md)
