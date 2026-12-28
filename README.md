<h1 align="center">Overdot Community</h1>

<p align="center">
  The official self-hosted edition of <strong><a href="https://overdot.dev">overdot.dev</a></strong>.<br>
  Start with a question. Bring in more tools when you need them.
</p>

<p align="center">
  <strong>Unsigned preview</strong> · Windows and macOS may warn you or block installation. Keep your system protections enabled.
</p>

<p align="center">
  <a href="https://github.com/pablo-cano/overdot/releases/download/v0.11.12/START.html"><img src="docs/images/install-overdot.svg" width="216" height="48" alt="Install Overdot"></a>
</p>

<p align="center">
  <a href="https://github.com/pablo-cano/overdot/releases/tag/v0.11.12"><strong>Downloads · 0.11.12 preview</strong></a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="docs/deployment/INDEX.md">Deployment</a> ·
  <a href="#agent-packs">Agent packs</a> ·
  <a href="LICENSE">MIT license</a>
</p>

## One conversation, two views

**“What can I make for dinner with eggs and potatoes?”** Ask Dot the way you would ask someone at home. If the answer sounds good, try “There are two of us. How much do I need?”

Open the sidebar and choose **Simple view**. With a connected Dot, type your first question, attach a photo or document with **+**, or dictate a message and check the text before sending. If you see the demo, choose **Set up AI** or ask the person who manages your workspace.

![Simple view with a large Dot and a single message box for typing, dictation and attachments](apps/web/public/guide/en/simple.jpg)

Pick up the recipe another day by selecting your Dot and opening **History**. The **+** in the sidebar opens a new chat. The **+** beside the message attaches a file.

Choose **Advanced view** in the sidebar at any time to personalize your Dots, organize projects or follow a task back to its sources. Switching keeps your conversation and draft, and sends nothing. Save important work before reloading. Upgrading keeps your previous view. Simple view is optional in this preview.

[Read the story](https://overdot.dev/news/simple) · [First conversation](https://overdot.dev/docs/simple) · [Voice and photos](https://overdot.dev/docs/voice) · [Weekly tasks](https://overdot.dev/docs/automations)

You choose the model providers, tools and permissions for each agent. Photos and dictation need compatible services. Check what your provider receives and charges before sharing files or audio. Some requests open the full controls for review. Your installation has its own [customizable home page](docs/deployment/access.md), accounts and private store.

## Get a first result without an AI key · 0.11.12 preview

[Try the interactive examples](https://overdot.dev/#first-session) or open the welcome panel in Community. In the weekly report, A has 21 returns out of 24. Change B from 15 to 22, check the source and review the new result. Approve to open the PDF where file storage is enabled.

![Welcome choices in the personal workspace](apps/web/public/guide/en/goal.jpg)

- Continue a question in the chat composer. The word count is local. Connect a model and send when ready.
- Review an invoice with `EUR: 987,65` on its own line. Check the original before confirming, then download the text or choose a project for the note.
- Open **Advanced → Workflow factory**. Design a checkout workflow, assign agents, test the 121 and 79 routes, confirm a run and monitor its progress. Live runs can incur charges.
- Leave a failing test at **2/3**, visit Projects and return in the same tab. Save the workflow and its local cases separately to keep the result after closing the tab.

![Five phases in the workflow factory](apps/web/public/guide/en/phases.jpg)

Optional device drafts expire after seven days and are removed on next access. Anyone with access to that browser profile could read stored text. If another tab saves first, export your edits before restoring. Saved test cases remain until removed.

[Release notes and downloads](https://github.com/pablo-cano/overdot/releases/tag/v0.11.12) · [First session](https://overdot.dev/news/first-steps) · [Guide](https://overdot.dev/docs/simple) · [Workflow details](docs/operations/workflows.md)

### Previous preview · 0.10.28

[Community 0.10.28](https://github.com/pablo-cano/overdot/releases/tag/v0.10.28) added [saved test cases and a quality checklist](https://overdot.dev/news/workflow-quality), run comparisons and recovery for eligible failed steps.

### Previous preview · 0.10.14

[Community 0.10.14](https://github.com/pablo-cano/overdot/releases/tag/v0.10.14) introduced the [checkout exercise](https://overdot.dev/news/workflow-factory), local route examples, invoice reviews and tail latency charts.

### Previous preview · 0.9.30

In [Studio](docs/operations/workflows.md), compare exact text or JSON fields and simulate a workflow locally before starting it. Independent checks use the executed instruction. Review every field before exporting instructions. In [Learning](docs/agent-behavior.md), try an editable case from repeated corrections. Operators can inspect recent Worker samples in [Monitor](docs/operations/platform.md). Read the [upgrade and rollback instructions](docs/deployment/verification.md) before migrating.

[Release notes](https://github.com/pablo-cano/overdot/releases/tag/v0.9.30) · [Invoice walkthrough](https://overdot.dev/news/conditional-invoices) · [Portable workflows](https://overdot.dev/store#blueprints)

### Previous preview · 0.9.23

[Community 0.9.23](https://github.com/pablo-cano/overdot/releases/tag/v0.9.23) combines ten milestones in one unsigned preview. Keep a Studio revision selected during review, reconnect to a task with the SDK and spot stalled work in Office. A personal workflow can use one configured alternative before dispatch.

[Try the ticket example](https://overdot.dev/news/evaluation-batches) to compare up to twelve saved cases in [Learning](https://overdot.dev/docs/evaluations). Check the replies, agent revisions and recorded usage before choosing instructions. A request limit does not guarantee a final price.

The [platform walkthrough](docs/operations/platform.md) covers approvals, recovery and admission limits. [Workflow checks](docs/operations/workflows.md) separate an independent agent verdict from human approval. Optional model routing covers eligible text tasks on a single provider.

### Previous preview · 0.9.13

**What if the connection drops after you submit an invoice?** Your client can send the same data with the same request ID and recover the original task. A team can check the evidence and decide whether to continue.

[Community 0.9.13](https://github.com/pablo-cano/overdot/releases/tag/v0.9.13) combines seven milestones in one unsigned preview. Use Advanced to manage access and reviews. Simple remains available.

| Milestone | What you can do |
| --- | --- |
| 0.9.7 · [Teams](https://overdot.dev/docs/teams) | Set task limits, escalate a blocked step and require independent votes from two managers. |
| 0.9.8 · [API v1](https://overdot.dev/docs/api) | Create a scoped key in Settings, start a task and recover its result after reconnecting. |
| 0.9.9 · [MCP](docs/operations/platform.md#099--external-mcp-client) | Connect over stdio. Enable selected writes explicitly. |
| 0.9.10 · [TypeScript](packages/sdk) | Try the source client or [create a declarative extension](packages/extension-sdk) for Store review. |
| 0.9.11 · [Studio](https://overdot.dev/docs/store) | Check inputs, assigned agents and review points before running a fixed blueprint revision. |
| 0.9.12 · [Experimental Connect](https://overdot.dev/docs/computer) | Pair a device and authorize counts for one local text file. File contents stay on the device. |
| 0.9.13 · [Monitor](https://overdot.dev/docs/monitor) | Inspect requests and decisions, then save an accepted result as a Learning case. |

[Developer walkthrough](docs/operations/platform.md) · [Invoice example](https://overdot.dev/news/connected-workflows) · [See the roadmap](https://overdot.dev/roadmap#history) · [Release notes](https://github.com/pablo-cano/overdot/releases/tag/v0.9.13)

## Try Atlas without a key

Choose **Try Atlas without a key** to start a private example with simulated agents. Follow **Data**, **Review** and **Report**. When the comparison is ready, **Go to decision** moves keyboard focus to the choices and leaves the decision open. Compare two small samples, inspect Leo’s review and decide whether to create a PDF. Change B from 15 to 22 out of 24 and run it again. The lead changes from A to B. The previous report stays available and the new result needs its own review. You can reuse this comparison with a small table of your own or remove the example.

[The Atlas story](https://overdot.dev/news/atlas) · [Walkthrough](https://overdot.dev/#atlas) · [Atlas guide](https://overdot.dev/docs/atlas) · [Repeat a comparison](https://overdot.dev/docs/reuse)

## See why the result changed

Open **What changed?** on the second Atlas comparison. At 21/24 the two markets would tie. One more return puts B ahead. Jump to the evidence to check the figures before deciding whether to approve the report.

You can make a silent video locally in a compatible browser, practice comparing the rates in a short lesson or rotate the experimental 3D view. For close results, use the fractions. Review exported videos before sharing.

[Interactive example](https://overdot.dev/#visual-atlas) · [Visual guide](https://overdot.dev/docs/visuals) · [Visual features in 0.5.16](https://overdot.dev/news/visuals)

## Check whether a change helped

In **Learning**, load the example with 20 tickets. Three are open. Does the agent report 17 closed? Compare two configurations, or test one agent with and without its assigned skills. Inspect the replies, skill versions, reported tokens and elapsed time. The text check can flag a regression. Read the underlying work before trusting the result. Both runs count toward usage.

Enable suggestions to review a repeated miss. You can edit a proposed skill and save it to your library. Assignment is a separate choice. Compare two revisions under **Agents → Versions**. Restoring one keeps current permissions, limits and skills.

## Follow a task through an interruption

Use the column shortcuts on narrow screens or press Tab to reach them on the board. Open a card and check its latest attempt. After an interruption, a saved result can be recovered. Check the destination before retrying an action with an uncertain outcome. Protected tools check the approver’s permissions again before execution.

Chat and tasks share the project’s request limit. When only one request remains, a single reservation can succeed. Open **System monitor** to compare waiting time and overlapping attempts across UTC days.

If an independent review needs another attempt, open the recovered task in **Office**. Follow its source to the result chosen for that step. The task board counts all matches and loads the six most recent cards per column.

**Upgrading to 0.11.12?** Finish active work, keep your current installer and verify an encrypted backup on the original version and platform. Test a restore into a fresh profile. On a server, back up the database and files together. Keep provider keys separately. The 0.10.28, 0.10.14 and 0.9.30 schemas need no new migrations. An upgrade from 0.9.23 applies migrations 0075 through 0077. Restore the earlier backup with the original build to roll back.

[Tasks](https://overdot.dev/docs/tasks) · [Protected actions](https://overdot.dev/docs/approvals) · [System monitor](https://overdot.dev/docs/monitor) · [Comparison guide](https://overdot.dev/docs/evaluations) · [Review a suggestion](https://overdot.dev/docs/signals) · [Installation and recovery](https://overdot.dev/docs/installation)

## Bring your own numbers to Atlas

Name a metric and two teams. Paste two rows with the number of cases resolved on time and the total eligible in each team. Check the rates and approve the PDF. Repeat the comparison next week. Every revision needs its own review. A pasted table is a snapshot. For project notes, check the cited version to see whether a source has changed.

Use **Tasks** to prioritize the queue and give two to four agents different assignments. In a personal chat, review a plan before starting it and approve each subsequent step. Open **System Monitor** for seven days of outcomes and concurrency. Set agent and project request limits under **Settings → Usage**. They count model reservations for chat, tasks and coding, including unsuccessful attempts. Voice and other services are separate.

[Weekly report guide](https://overdot.dev/docs/reuse) · [What’s new in 0.5.24](https://overdot.dev/news/reuse) · [Roadmap](https://overdot.dev/roadmap)

## Follow the work

Select an agent in **Office** to find the latest handoff and next action. Follow a time segment in **System Monitor** to its event or [replay recorded steps](https://overdot.dev/docs/replay) without starting another run. **Explain this** turns completed answers into excerpts linked to the original. [Learning](https://overdot.dev/docs/evaluations) shows expected and observed evaluation results together with the evidence.

Open **Tasks → Office** to see which agents are working, waiting for another task or asking for your decision. Select an agent card to see its tasks or use the compact view. Open a run to play its recorded events and compare attempts. Playback is read-only. Older runs can have gaps.

In chat, choose **Automatic**, **Always** or **Off** to follow recorded work without an extra planning request. Under **Settings → Model usage**, check reported tokens by agent and identify incomplete counts. Installation operators can see a combined total in their personal workspace. The figures do not determine an invoice.

[Office](https://overdot.dev/docs/office) · [Run history](https://overdot.dev/docs/replay) · [Chat plans](https://overdot.dev/docs/plan) · [Usage](https://overdot.dev/docs/consumption) · [System Monitor](https://overdot.dev/docs/monitor)

Use **System Monitor** to see how long tasks spent in the queue, running, retrying or waiting for a decision. A report can cover several model reservations. Individual usage may be unknown. In [Learning](https://overdot.dev/docs/signals), opt in to suggestions about repeated evaluation misses and pending Atlas decisions. You decide what to change.

## Supervise a workflow

Open **Tasks** in your personal workspace to assign each step to an agent, pause before a handoff or request an independent review. **Decisions** shows what needs your input. Inspect a step’s result and retry just that step if it fails.

In **Learning**, give two agents the same example and check their responses for an expected phrase. Review any suggested changes before saving a new profile revision. Restoring an earlier profile preserves current permissions and limits.

[Supervise a workflow](https://overdot.dev/docs/supervision) · [Compare agents and restore a profile](https://overdot.dev/docs/evaluations)

## Quick start

Windows setup opens in English. Use the language menu to switch languages, review the MIT notice and choose a folder. To reinstall without your saved session, back up your workspace, then [remove the local profile](docs/deployment/windows.md#remove-or-reinstall) during uninstall. External databases are unaffected.

1. [Download the setup assistant](https://github.com/pablo-cano/overdot/releases/download/v0.11.12/START.html) and open `START.html` in your browser. Choose your language.
2. Select **On this computer** for an offline workspace, **On several devices** for personal hosting or **I already have an invitation** for a team website.
3. For a local installation, open the suggested package and choose **On this computer** in the app. Create your account and keep the recovery code somewhere safe. The demo needs no cloud account or model key.

If your browser blocks HTML downloads, open the [release page](https://github.com/pablo-cano/overdot/releases/tag/v0.11.12) for direct downloads. Quit Overdot and back up your complete workspace before upgrading. The schema is unchanged from 0.10.28, 0.10.14 and 0.9.30. Upgrading from 0.9.23 applies migrations 0075–0077. Earlier versions may need additional migrations. To roll back, stop the new build and restore your pre-upgrade backup into a fresh profile on the original platform with the original build. Never point an older build at an upgraded profile. The in-app update check only reads release metadata. Compare the downloaded file with **SHA256SUMS** before installing. Keep the matching pre-upgrade backup if you need to return to the previous version.

[Desktop](docs/deployment/desktop.md) · [Docker Desktop and hosting](docs/deployment/personal.md) · [Guides in six languages](https://github.com/pablo-cano/overdot/releases/download/v0.11.12/Overdot-Guides.zip) · [Checksums](https://github.com/pablo-cano/overdot/releases/download/v0.11.12/SHA256SUMS)

Already have a hosted workspace? Open its HTTPS address and choose **Install Overdot** on the home page, at sign-in or in account settings. See [web app installation](docs/deployment/access.md#install-the-web-app) for phone and tablet instructions.

Find your version under **Settings → About Overdot**. Operators can check for updates or opt into daily checks. [Review the upgrade steps](docs/deployment/desktop.md#check-for-updates) and back up your data before installing a newer build.

For a personal Render trial use the hosting ZIP. The root Blueprint selects paid resources.

### Full installation

Try a complete task without a model key. The built-in demonstration agent gives deterministic results. For live AI responses, [connect a model provider](docs/operations/community.md#optional-providers-and-research).

Use a Linux account with UID 1000, Node.js 22.13 or later in the 22.x series, Docker Engine and Compose v2. Choose a fresh configuration directory, an unused project name and a free port.

```sh
git clone https://github.com/pablo-cano/overdot.git overdot-community
cd overdot-community
git checkout --detach 56c59ffd38ce0bb73366abbe17eaebea8dad27ac
node deployment/community/install.mjs install "$HOME/.overdot-community" overdot_local 3230
```

1. Open [your workspace](http://127.0.0.1:3230/) and create your first account.
2. Visit [initial setup](http://127.0.0.1:3230/workspace/setup). Enter the token stored in `$HOME/.overdot-community/setup-token`. Keep that file private.
3. Save a recovery code in **Settings → Account recovery**. Open the [local product guide](http://127.0.0.1:3230/docs) to try your first project.

[Docker guide](docs/deployment/docker.md) · [Other hosting options](docs/deployment/INDEX.md) · [Troubleshooting](docs/deployment/troubleshooting.md)

## Follow a report back to its sources

In the context map example pictured below, Vega created `Atlas.pdf`. Select **Compare markets** in the context map to see the conversation that started the task, the launch criteria Vega retrieved and the exact revision of the skill used to check the figures.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/context-map-dark.png">
  <img src="docs/images/context-map-light.png" width="100%" alt="The Compare markets task connects Vega, the Market entry conversation, Launch criteria, the Check figures skill and Atlas.pdf.">
</picture>

[Explore the map guide locally](http://127.0.0.1:3230/docs/map) · [Learn how project memory works](docs/operations/community.md#project-learning-and-recall)

## Agent packs

A pack installs an agent with its own skills. **Release readiness** pairs a pull request review with an interface audit. **Weekly operations** turns meeting notes and spending records into a decision log and budget review.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/packs-dark.png">
  <img src="docs/images/packs-light.png" width="100%" alt="Three Overdot store packs with their assigned skills and JSON download options for release readiness, weekly operations and customer response.">
</picture>

Choose **Store → Import JSON** to review a downloaded template and save a private copy. When the official catalog is available, **Browse Overdot** fetches it on demand. Installed copies stay under your control. MCP connections start disabled.

[Install templates](docs/operations/community.md#install-official-templates) · [Share on your server](docs/operations/community.md#store-moderation) · [Connect an MCP server](docs/operations/community.md#manual-mcp-connections)

## Documentation

| I want to… | Start here |
| --- | --- |
| Understand the components | [Architecture](docs/deployment/architecture.md) · [Environment variables](docs/deployment/environment-variables.md) |
| Choose a hosting provider | [Deployment comparison](docs/deployment/INDEX.md) · [Render](docs/deployment/render.md) · [Railway](docs/deployment/railway.md) · [Vercel web tier](docs/deployment/vercel.md) |
| Run a shared workspace | [Access and recovery](docs/deployment/access.md) · [Shared spaces](docs/operations/community.md#shared-spaces-and-remote-mcp) |
| Protect my data | [Backups, restore and upgrades](docs/deployment/backups.md) · [Security reporting](SECURITY.md) |
| Work on the code | [Task index](docs/README.md) · [Agent instructions](AGENTS.md) · [Contributing](CONTRIBUTING.md) |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dots-dark.png">
  <img src="docs/images/dots-light.png" width="100%" alt="Three Overdot Dots in violet, mint and amber illustrate agent skills, connected documents and account recovery.">
</picture>

<p align="center">
  <strong>Overdot on the web</strong><br>
  <a href="https://overdot.dev">overdot.dev</a> ·
  <a href="https://overdot.dev/docs">Guides</a> ·
  <a href="https://overdot.dev/store">Store</a> ·
  <a href="https://overdot.dev/news">News</a> ·
  <a href="https://overdot.dev/roadmap">Roadmap</a>
</p>

The portal is in preview. The [repository guides](docs/README.md) and local product guide are available independently.

## Preview access

Issues and pull requests are closed during the initial preview.

[Contribution policy](CONTRIBUTING.md) · [Release checks](docs/deployment/releases.md) · [Security reports](SECURITY.md)

## License

Overdot Community is distributed under the [MIT License](LICENSE). Keep the copyright and permission notice with redistributed copies. See [project notices](NOTICE.md) and [third-party licenses](THIRD_PARTY_NOTICES.md).
