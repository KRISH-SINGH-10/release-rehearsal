# Release Rehearsal privacy policy

Draft for publisher review

Krish Singh publishes Release Rehearsal, an Atlassian Forge app that helps teams compare a Jira release scenario with a decision recorded in Confluence. For privacy questions or requests, email connecttoks10@gmail.com.

## What the app reads and saves

When you use the issue panel, the app uses your Atlassian permissions to read Jira issue information and the linked Confluence page. It reads the page content to find the named decision and its thresholds. It uses issue details, including assignment information, to evaluate the scenario.

When you connect a decision or save a revision, the app stores the linked page ID, decision name, rules and revision information in Forge storage for that installation. Its history can include the time of the change, the Atlassian account ID of the person who made it, the page version, changed thresholds, Jira issue references and the reason entered by the user. A reason becomes part of the shared work record. Please leave credentials and sensitive personal details out of that field.

## Who can see the information

The app uses this information to show rehearsal results, explain revisions and verify access. People with the required Jira and Confluence access can see the linked decision and its history in the issue panel, including the account identifier recorded for a change. Atlassian provides the hosting, identity and storage services. The app does not send rehearsal data to an external AI provider, use it for advertising or sell it.

## Retention and support

Saved decisions and revision history persist across sessions. The panel shows only recent history. Older entries can remain in storage. After an administrator uninstalls the app, Atlassian manages retention of hosted app data under its [Forge storage lifecycle](https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/). Jira issues and Confluence pages follow their own site's retention settings.

To ask about access, correction or deletion, email the publisher with your site address and the relevant issue key. Please omit API tokens and page contents. The publisher may need to verify your identity and coordinate with your site administrator. If you email support, the publisher uses your email address and message to respond. You may also contact your site administrator about the underlying Jira or Confluence records.
