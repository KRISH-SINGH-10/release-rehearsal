# Release Rehearsal
## Elevator pitch
Try a rollback window in Jira, see which team commitments it breaks, and verify the decision your team actually publishes in Confluence.
## Category and technology
Apps for Software Teams. Built with Atlassian Forge, UI Kit, React, JavaScript, Jira Cloud, Confluence Cloud and Forge hosted storage.
## Project description
A release lead has a decision to make. Payments needs at least 20 minutes to roll back. Operations can hold the window open for at most 18. Both teams can have an owner and a completed Jira ticket, yet their commitments still cannot work together. Changing the number on the release page leaves that conflict unresolved.
Release Rehearsal puts that conversation inside the Jira release issue. The lead connects a named decision in a published Confluence table and records each team's minimum or maximum against an assigned Jira issue. The panel tests a proposed window, shows which owners need to act, and calculates the closest feasible value. When the bounds conflict, it reports that no window works.
A new Payments drill changes the decision. The lead can revise the minimum to 16 minutes, attach the evidence issue and record why. A window of 16 to 18 minutes now satisfies both teams. Once a human publishes the decision in Confluence, the lead verifies the actual value and page revision from Jira. The change history preserves the reasoning behind the revised commitment.
## Implementation and testing
A native Forge Jira issue panel calls a resolver that reads Jira and published Confluence content with the viewer's permissions. Forge storage holds the linked decision, commitment revisions and change history. Each rehearsal evaluates the current inputs. The release lead stays in control of publishing.
We tested the live Jira-to-Confluence workflow, checked that a Jira user lacking access to the linked Confluence space could not see the protected decision, and installed production version 2 on a fresh site through the judge link. Forge confirmed both product connections.
## Instructions for judges
1. As a site admin, open the production judge installation link, select a site with Jira and Confluence already provisioned, select the optional Confluence checkbox and install. Use a test project where you can edit issues and a Confluence space where you can publish.
2. Create a release issue and three assigned issues for Payments, Notifications and Operations. Create an evidence issue describing a successful 16-minute Payments drill. Note their issue keys.
3. Publish a Confluence page with a native two-column table headed **Decision** and **Minutes**, with one row containing **Rollback window** and **30**. Copy the numeric page ID from its URL.
4. On the Jira release issue, open **Release Rehearsal**, enter the page ID and row name, and select **Connect decision**. Under **Add or revise commitment**, add Payments as a minimum of 20 and Notifications as a minimum of 10. Rehearse 15. The closest feasible value is 20.
5. Add Operations as a maximum of 18 and rehearse again. No window satisfies all three. Revise Payments to a minimum of 16 with the evidence issue key and a reason. Rehearse 18. The feasible range is 16–18.
6. Change the Confluence table to 18 and publish. Back in the same Jira panel, select **Verify published decision**. Check the page revision and owner-level results. Rehearse 17 and then 19 to see how Operations' limit changes the result.
## Submission fields to complete
Use the tested signed installation URL from Forge Distribution. Insert the public YouTube URL after uploading the reviewed recording. No bonus prize is claimed in this draft.

