# Release Rehearsal — Codegeist 2026 submission draft

## Elevator pitch

Test a release number, such as a rollback window or a canary percentage, against every team's commitment before you publish it. Find out who has to act or which teams conflict, then check the value Confluence actually published.

## Category

Apps for Software Teams. No bonus prize is claimed.

## The problem

Release decisions are often a single number on a Confluence page: "Rollback window: 30 minutes", "Canary traffic: 5%". Behind each number are constraints that belong to different teams. Payments can only roll back in 20 minutes or more. Operations can only hold the window open for 18 minutes at most. Those constraints live in tickets, chat threads and people's heads. Nobody checks them together until a change is already published, or until a rollback is under way.

Editing the page doesn't fix this. If Payments needs at least 20 and Operations allows at most 18, no number on the page works. Someone has to change a commitment, and that change should come with evidence.

**Who it's for:** release leads, engineering managers and SREs who publish release parameters in Confluence and track team work in Jira.

## What it does

Release Rehearsal is a panel on the Jira release issue.

1. **Connect** a row from a Confluence table whose header is *Decision* and a unit, such as *Minutes* or *Percent*. The panel reads the published page before it saves anything.
2. **Commit.** Each team records a minimum or a maximum on its own assigned Jira issue. The assignee is the accountable owner.
3. **Rehearse** a value. Each commitment shows *Passes* or *Off by N*. A range bar shows the band every owner accepts and where the proposed value sits. The panel names the binding commitments and suggests the closest value that works. When no value works, it says which minimum clashes with which maximum, and by how much.
4. **Resolve.** Revising a commitment needs a reason and an evidence issue, such as the drill that proved a faster rollback. Removing one needs a reason. Every change records its author, its time and the page version it was made against.
5. **Verify.** After a person publishes the decision, *Verify published decision* reads Confluence again. It checks the live value against the current commitments and lists what changed since the rehearsal.

One release issue can track up to 10 decisions, such as a rollback window, canary traffic and a change-freeze length, each in its own tab.

## How it meets the technology requirement

It is a Forge app with a native UI Kit `jira:issuePanel` and a Forge resolver function. It reads Jira (issues, assignees and edit permissions) and Confluence (published page content through the v2 pages API) as the current user. It stores data in Forge hosted storage using a custom entity and transactional, revision-checked writes.

## How we built it

- **Permission-aware by construction.** Every product call uses `asUser()`. A viewer who can't open a linked page or issue doesn't see that decision's value, commitments or history. Other decisions on the same release stay usable.
- **Deterministic, explainable logic.** There is no AI model in the loop. The feasible range, the binding commitments, the conflict gap and each owner's shortfall are plain arithmetic in a pure module. The same inputs always produce the same answer, and the panel shows its working.
- **Safe concurrent editing.** Each change is one Forge storage transaction, conditional on the revision the editor loaded. The change and its history entry are saved together or not at all.
- **Backward compatible.** Releases saved by the earlier single-decision version load and keep working without a migration.
- **Tested.** 19 automated tests run the resolver against a simulated Jira, Confluence and storage. They cover the full demo story, multiple decisions and units, restricted pages and issues, removed and deleted issues, rate limits, failed writes and legacy data.

## What's new about it

Most release tooling tracks whether tasks are done. Release Rehearsal checks whether the numbers those tasks depend on are compatible. It treats a release parameter as a small constraint problem, with one named owner for each constraint. It explains every answer in terms a release lead can act on: which team, how far off, and what would have to change. It also closes the loop that dashboards usually leave open, because it verifies what was actually published rather than what was planned.

## Potential impact

The problem is specific: a published release number conflicts with a team's real capability, and nobody notices until a rollback or an incident. The app makes that conflict visible before publication. It names the person who has to act, and it leaves a record of why a commitment changed.

We have not measured impact. The demo uses one developer site, and its three team issues are assigned to the same person, so it is not a pilot with independent teams. A fair evaluation would ask release leads to find the affected owners for two comparable past changes, once with their usual tools and once with the panel. It would then compare missed owners and decision time.

## Instructions for judges

1. As a site admin, open the judge installation link. Choose a site that has Jira and Confluence, tick the optional Confluence checkbox, and install. Use a Jira project where you can edit issues and a Confluence space where you can publish.
2. In Jira, create a release issue and three issues assigned to yourself, named for Payments, Notifications and Operations. Create a fourth issue that describes a successful 16-minute Payments drill. Note all five issue keys.
3. In Confluence, publish a page with a native table whose header row is **Decision | Minutes**, with one row **Rollback window | 30**. Copy the numeric page ID from the page URL.
4. Open the release issue and select **Release Rehearsal**. Enter the page ID, keep the row name *Rollback window*, and select **Connect decision**.
5. Select **Add, revise or remove a commitment**. Add Payments as a minimum of 20, then Notifications as a minimum of 10. Enter 15 and select **Rehearse**. Payments is off by 5, and the closest workable value is 20.
6. Add Operations as a maximum of 18 and rehearse 15 again. The panel reports that Payments needs at least 20 while Operations allows at most 18, a gap of 2.
7. Revise Payments to a minimum of 16. Enter a reason and the drill issue key as evidence. Rehearse 18. Every commitment passes, and the green band covers 16–18.
8. Change the Confluence value to 18 and publish the page. Back in Jira, select **Verify published decision**. Check the page version, the results for each commitment and the list of changes since the rehearsal. Open **Change history** to see the reason and evidence.
9. Optional: add a second table to the page, headed **Decision | Percent**, with the row **Canary traffic | 5**. Select **Connect another decision** to track it in a second tab with its own commitments.

## Submission fields to complete

- Installation link: the signed production link from Forge distribution, tested from a separate site.
- Video: a public YouTube link, under five minutes, added once the recording is approved.
- Repository: https://github.com/KRISH-SINGH-10/release-rehearsal
- App ID: `a454b58c-be38-4d1b-9641-ec6c9a3acc37`
