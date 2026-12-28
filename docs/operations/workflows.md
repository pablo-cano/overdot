# Reviewed workflows

## Starting without a provider

Use the weekly example in the personal welcome panel. Correct B from 15 to 22 out of 24, review the comparison and approve it to produce the report. The example uses synthetic records. PDF access depends on file storage. A live answer requires a configured model and an explicit send. Continuing a question only prepares the composer. For a sample invoice, put `EUR: 987,65` on a separate line, inspect the source, confirm the amount and download the text or save a project note. Creating a project is a separate action.

## Five phases

1. **Design** opens the work order. Create a draft or open a template. Expand a step to edit instructions, sources and rules.
2. **Assign** shows eligible agents after saving. Check individual assignments even when using suggestions.
3. **Test** opens a transition. Use the quality list to jump to a failing step. Save the definition and the local test cases separately.
4. **Run** shows input, parameters, assignments and confirmation. Rehearsal does not authorize a live request.
5. **Monitor** shows runs and comparisons. All phases opens the expanded editor used by Store links.

## Recovering work

Unsaved test cases follow this tab within the same workspace. Reopen the same editor and revision before closing the tab. Local case files persist until you remove them. A device draft is a separate opt-in snapshot for chat text, replies, agent instructions, time zone, a valid field review or a valid process definition. Save again after editing. Attachments, passwords and provider keys are outside these snapshots. A browser profile can expose stored text to other people using it. Avoid shared profiles. Copies expire after seven days and are removed on next access to that slot. Restore or delete in the original account and workspace.

If another tab saved first, export your pending text or test file before loading the current version. When the browser refuses storage, leave the editor open while you export. A device draft does not replace a database backup.

## Rehearse a workflow

Open **Advanced → Workflow factory** in Community 0.11.12. Managers can also open **Store → Process blueprints**. Pick a checkout bug, a receipt with the wrong total or a support queue. The sample input, goal and expected number are editable. A local rehearsal checks the reply you supply. It does not evaluate code, read files or ask a model to solve the task.

1. For the checkout, keep 121 as the expected total. Try 79 to see the correction route. Create the draft and inspect the three roles. The first step must return JSON with a numeric `result`. The next instruction depends on that value. A final step reports the outcome. Both transitions require approval.
2. Follow the map from the original input to the consumers of each result. Try an exact match, required value, number, date or currency in the rule editor. Inspect which result is being checked before changing the condition.
3. In the route lab, compare the expected and observed outcome for each example. With the original checkout, `{"result":121}` takes the main route, `{"result":79}` asks for a correction and `{}` fails the required output check. A valid mismatch with no alternative stops the workflow. A matching test means the route behaved as expected, even when the expected outcome was a block.
4. Save the draft, compare it with a revision and review changes to approvals, request limits, skills and instructions. Check any suggested local agents manually. A suitable assignment may require an independent reviewer. Download the text review sheet to read the instructions and checks together. Inspect the text for private information before sharing it.
5. Starting a run sends work to the configured agents and may incur charges. Check what each agent can access. Inspect the recorded steps, selected branch, requests and pending decisions before continuing. A failed result needs attention even when a rehearsal passed.

Keep up to 12 cases per transition. Save the workflow first, then save custom cases explicitly on this device or download them. Browser storage is shared with anyone using this browser profile. Delete local copies when finished. When steps move, review the new input before accepting cases. The test file contains replies and expected routes, separate from the workflow and assignments. Use synthetic data. The version 1 JSON file accepts up to 256 KiB and nonblank replies up to 4,000 characters. Allowed expectations are `primary`, `otherwise`, `blocked` and `stopped`.

```json
{"version":1,"cases":[{"reply":"{\"result\":79}","expected":"otherwise"},{"reply":"{}","expected":"blocked"}]}
```

## Review a process before launch

Use the process library to start a separate copy or open a saved revision. A copy needs its own assignments. Compare changes by role and filter changes to approvals, skills and limits. Inspect every field before exporting full instructions. Save the revision first. Repeated exports of that revision retain the same public package ID. A saved copy receives its own ID.

Open the quality centre to find untested transitions. Click a transition to open the route lab. A demo score of 3/3 contributes no custom test coverage. Change a reply, save the cases separately, reload and verify that the failing result is still visible. Download the checklist for review. It includes the process name and roles. It cannot certify code, privileges or release readiness.

Choose the option to pause before every handoff and save the revision. Review the agent list and request cap before launch. The board shows up to 64 recent runs with active work first. Open a numbered task to read its result and use Tasks for approval. Retrying an eligible failed step requires an explicit instruction and may incur charges. Limits, ownership, previous results and the current revision are checked again.

Compare two runs of a process to inspect the recorded paths and request counts. Load the replies to view the current task in each run. For cost estimates, enter USD per million input and output tokens for each agent and model. The panel covers the tasks in recent runs. A dash means usage or prices are missing. Discounts and other provider charges can change the invoice.

## Review an invoice

When a currency or thousands group is in an adjacent column, compare the complete line with the PDF and enter the full amount and currency. Recreate older reviews flagged as ambiguous before reuse. Use the invoice preset, check the subtotal and total comparison and follow the field counter. Grouped amounts copied from a PDF may contain nonbreaking spaces. Confirm the currency against the source. A total below its minimum or amounts with conflicting explicit currencies need correction before handoff. Recheck older saved documents before starting another run.

## Check a document

1. Open a project PDF and select a page with text. Run local OCR first for an image page where available. Read the original alongside the extracted lines.
2. Name the layout and define up to 16 labels. Start each row with a label. Select the numbered value column after it. Use a table separator or two spaces between values. To check a total against a subtotal, choose the subtotal field as the minimum.
3. Compare a repeated total such as `1090` and `109O` with the page. Enter a correction, confirm the fields and save. Use ISO dates for ambiguous day and month pairs. Missing evidence needs a matching label. An OCR pass alone never verifies a value.
4. Reapply the layout on another page to start with unchecked fields. Download JSON for the complete record, or CSV or XLSX for a table with evidence. Evidence includes a file identifier, digest, page, line and extraction method. The preview retains up to four matching lines per label.
5. Choose the first agent, the next agent and their instructions. The first step gets the reviewed values. The next step receives the previous result after your approval. Supported agents can use project knowledge on the first step if you select it.

## Inspect the context

Use the project map to prefer up to three notes, exclude notes or set a reference budget. The budget counts serialized reference bytes. It excludes other input, generated tokens and billing. The default is 24,000 bytes. Selection keeps at most seven distinct excerpts. Equal titles with different excerpts are a reason to compare the sources.

Open the map from a chat or task. Check the prepared selections, page coverage, skill versions and request count. A prepared reference alone does not establish that the model received or relied on it. Recheck a changed note before selecting its newer version.

## Compare answers

In Learning, select a completed task or reply. Remove private data, edit the standalone prompt, record the correction and name the category. Include the facts the agent will need. A case stores the prompt and grading criteria independently of the original session. Runs do not reopen attachments, call external tools or import project memory.

The default batch holds four cases. Choose up to twelve current cases, set the shared request allowance and parallelism, check the selected agent and confirm. See [the batch example](platform.md#0923--compare-saved-cases) for import and grading rules. Use separate lines for required phrases and a vertical bar for alternatives. A regression requires a previous pass and a new miss on the same case version. Review the evidence yourself before editing an agent or skill. A missing answer is inconclusive.

In Learning or System Monitor, compare equivalent observations for one agent, case revision, language and configuration. Separate local simulations from provider runs. Cost needs both rates in USD per million tokens and complete usage for single requests. A tie, missing data or a lack of comparable models can leave the recommendation blank. The comparison itself never changes the model. An administrator can separately opt into [model routing](platform.md#0922--optional-model-routing) for eligible text tasks.

## Resume or reuse a process

From a finished isolated workflow, pick a step after the first. Inspect the retained prefix, edit the new objective and add input if needed. The new chain links to the original. Changes in sources, agent settings or skill versions may prevent reuse. Use the existing review path for specialized Atlas runs and conversation-linked work. Reconcile uncertain external actions at the destination before any retry.

In Store, start a blueprint from a completed linear chain or one of four examples. Remove old inputs. Add `$input` to the prompts that should use new data. Choose roles, previous results, skill requirements, approval points, the requested output format and a request cap. Save a version, bind agents and review the resolved steps. Manual integration requirements need user-supplied data.

A local version keeps the edited prompts. Portable JSON retains only the topic, format, cap and step structure. Import restores example text and review gates. Review and rebind everything locally. Importing never runs a task, grants permissions or enables an integration.

## 0.9.20 · Acceptance criteria

Use plain text for the original case-insensitive match. Enter `@exact 1090 EUR` to require the entire trimmed reply. A JSON check can use `@json {"dates":["date"],"sum":{"parts":["net","tax"],"total":"gross"},"sources":"refs"}`. Use integer minor units. Dates are ISO calendar dates. Source lists need nonempty strings. A reference does not prove its contents. The quantity, page and winner rules from [Learning](../agent-behavior.md) also work on replies.

Choose a separate reviewer in Studio and require a reasoned decision. The reviewer gets the selected task result, executed objective, original plan and criterion. Only a structured accept verdict with a reason and evidence can pass this check. A correction request or rejection blocks the flow. Inspect the response and use the bounded recovery form if appropriate. An agent verdict is probabilistic. Approval of a human handoff remains a separate decision.

## 0.9.24 · Conditional steps

Test the previous completed reply with up to six typed rules. Select all or any. A blank path compares the full string. A dotted path selects JSON properties. Text comparisons are case sensitive. Dates use YYYY-MM-DD. JSON numbers and booleans require native values. Missing or null values fail existence. Null, blank text and empty arrays count as empty. A missing comparison operand, invalid JSON or incompatible type stops both branches, even in an any group. Legacy contains remains case insensitive. An empty alternative stops the chain. Source selection changes the handoff input independently of the test.

Save and bind the plan, enter input and expand the local simulation. Supply each sample result in order. No task or vote is sent. The simulation cannot predict runtime failures, credentials or remaining quotas. An independent verdict needs a complete checkpoint within 4,000 characters. Check the original task if review is blocked. A historical verdict without complete provenance cannot advance a new handoff.

## 0.9.25 · Exchange a blueprint

The default v1 export still contains only structure. Open the instruction preview to review every field before confirming a v2 export. Keep the package private until you have removed identifying details. The SHA-256 digest detects changes, not author identity. A package carries a separate exchange ID and required skill revision numbers. Verify the local skills yourself. Only manual integration data is supported. Import creates a draft. Saving, mapping agents and starting work are separate actions.

Compare stored definitions before restoring a prior version as a draft on the latest revision. Migration 0075 lets managers archive all local revisions. This prevents new launches while running chains retain their pinned definitions and task history.

## 0.9.26 · First goal

In a personal workspace without configured models, open the setup assistant. Choose a question to try the local word counter, or document analysis to change the amount on a sample invoice. Neither example sends text to a model. Other goals lead to projects, recurring work, reports, team setup or Atlas. Skip and reopen to resume the selected goal in this browser. Reset clears that choice. Example edits are temporary. Switching views continues to use the same conversation and composer.

## 0.9.28 · Structured checks

Use `@json {"ranges":{"total":[0,500]},"currencies":["unit"],"enums":{"status":["paid","due"]}}`. Ranges include both limits. Currency codes follow the runtime currency list. Check up to 200 nonempty rows with `@json {"rows":{"field":"lines","required":["net","id"]}}`. Types include string, number, boolean, object and array. These bounded Zod rules run identically on client and server. They implement a subset of common constraints without interpreting arbitrary schemas. Recheck source identity and contents separately.

Amount review recognizes accounting parentheses, Unicode minus, narrow spaces and won. Check the original page for OCR substitutions and competing amounts. Learning separates ungraded answers from quality. A model comparison with incomplete observations has no recommendation.
