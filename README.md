# Release Rehearsal

A Jira issue panel for rehearsing one numeric decision published in Confluence. Each commitment uses the assignee of an existing Jira issue as its owner. The app records edits in Forge and leaves publication to the Confluence editor.

## Developer setup

Run `npm ci` and `npm test`. Authenticate locally with `npm run forge -- login`. For the initial setup run `npm run forge -- register` to replace the manifest's placeholder app ID. Run `npm run forge -- lint`, deploy to development, and install on your Jira site using the CLI. Connect Confluence on the same site. For judges, deploy to production, enable sharing in the developer console, and test the installation link with a separate site administrator.

## Judge walkthrough

1. Create a Jira release issue and three assigned issues for Payments, Notifications and Operations. Create an evidence issue documenting a successful 16-minute Payments rehearsal. Use a test project and editable release issue.
2. Publish a Confluence page containing this **native two-column table**. Copy its numeric page ID from the URL.

| Decision        | Minutes |
| --------------- | ------- |
| Rollback window | 30      |

3. Open Release Rehearsal from the release issue's apps menu. Connect the page ID and decision row name. Add Payments as a minimum of 20 and Notifications as a minimum of 10. Rehearse 15. Payments fails and the closest feasible value is 20.
4. Add Operations as a maximum of 18. Rehearse 15 again. Payments and Operations have incompatible bounds.
5. Revise Payments to a minimum of 16. Supply a reason and the evidence issue key. Rehearse 18. The feasible range is 16–18.
6. Edit the Confluence table to 18 and publish. Click **Verify published decision**. Inspect the page revision, individual results and history. Try 17 or change another commitment to exercise an independent scenario.

## Pilot

Ask release leads to identify the affected owners in two comparable past changes, one using their normal tools and one using the panel. Alternate task order across participants. Record setup time separately from decision time and record missed owners, sample size, and whether participants would use the app again. Use observed results in the submission.

## Submission

Category: Apps for Software Teams. Provide the production installation link and walkthrough, an English project description, and a public YouTube demo under five minutes. Show a real preview, conflicting owners, an evidence-backed change and verification of the published value.
