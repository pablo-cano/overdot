# Platform operations

## 0.9.7 · Shared handoffs

In an organization, open Tasks or Office as the owner or an administrator. A coordinator assigns each step to an agent. Every subsequent step waits for another manager. Select shared review to require two distinct managers besides the coordinator. A rejection stops the run. Only the coordinator can change direction. Changes invalidate earlier votes. Report blocked or failed steps to move them to the top of the shared list. Devices refresh the open team view every five seconds. This is an in-app escalation. Ordinary members keep their existing task rights.

The same managers can save and run Learning cases and Store blueprints. Shared runs use isolated tasks. Use a personal workspace for chat-linked runs, research batches, document review links, recovery and replay. No manager vote grants tool access.

In Task limits choose a workspace, agent, project or task ID. The lowest applicable per-task value wins. Slots restrict concurrent queue admissions for a workspace, agent or project. Set duration and delegation before first claim. Tool and retry limits can only narrow existing limits. Requests count ordinary task model reservations across attempts. Earlier reported input and output tokens can stop a subsequent request, based on a token threshold or estimated cents at a blended price per million. Unknown prior usage blocks a metered retry. Current attempts may overshoot. This is neither a provider spending cap nor a limit on chat or separate coding requests. Leave fields blank to inherit.

The shared fixture in `scripts/platform.mjs` exercises a real isolated Worker, a foreign account, two independent votes, repeated requests and a deadline.

## 0.9.8 · API v1

Managers create credentials under Settings → Developer. Use a separate key per application. Select scopes explicitly and copy the token once. Rotation replaces the secret and preserves the application identity, permissions and expiry. Revocation prevents new requests. Neither action cancels a task already admitted. Use HTTPS. Never embed keys in browsers, URLs or extension bundles.

Read `GET /api/v1/openapi.json` for contracts and `GET /api/v1/capabilities` for the current grants. Send an Authorization bearer token, never session cookies. POST requires a JSON object and a fresh UUID as Idempotency-Key. Keep the same key and payload across retries. A successful write returns its resource ID. A changed payload returns 409. Each application has 60 calls per minute. Respect HTTP 429. Errors contain an `error` code. Use the recent API log in Settings to investigate accepted and denied calls.

```sh
curl -H "Authorization: Bearer $OVERDOT_API_KEY" "$OVERDOT_URL/api/v1/agents"
curl -H "Authorization: Bearer $OVERDOT_API_KEY" -H "Idempotency-Key: $REQUEST_ID" \
  -H 'Content-Type: application/json' -d "{\"agentId\":\"$AGENT_ID\",\"objective\":\"Count these words\"}" \
  "$OVERDOT_URL/api/v1/tasks"
```

Read `tasks/{id}`, `results/{id}` and `events/{id}?after=…` under the same prefix. Store the last event ID and fetch the task snapshot on reconnect. A result points back to its task evidence. Lists return up to 25 resources or 50 events. Pass the next cursor as `after`. Usage covers reported task attempts for this application. Missing measurements are unknown.

The directory scopes reveal workspace names and IDs of agents, projects or latest blueprints. Task, workflow, result and document reads are restricted to the same application. A key with blueprint execution permission can supply input and agents for saved revisions. A direct workflow always waits between steps. Only the UI can supply a human decision. Standalone API tasks are isolated. Uploads accept short project text, at most 6,000 characters, with a SHA-256 integrity check on retrieval. Binary ingestion stays in the app.

## 0.9.9 · External MCP client

Use a separate scoped key for each connection. Launch from a trusted checkout with the locked dependencies installed. Set OVERDOT_URL to your HTTPS origin and inject OVERDOT_API_KEY through the client's secret store. For local tests only, loopback HTTP is supported. A client with environment inheritance can use the following configuration.

```json
{
  "mcpServers": {
    "overdot": {
      "command": "node",
      "args": ["--import", "tsx", "packages/agents/src/overdot-mcp.ts"]
    }
  }
}
```

Start the client in the checkout root. Check its environment policy. Discovery filters twelve tools by grant. To enable writes explicitly, set OVERDOT_MCP_WRITES to a comma-separated subset of `create_task,cancel_task,run_blueprint,start_workflow`. For a test, enable just `create_task` with grants `agents:read`, `tasks:write`, `tasks:read` and `results:read`. Call `list_agents`, then `create_task` with agentId, objective and a unique requestId. Reuse that UUID if the response is lost. Poll `get_task` and call `get_task_result` with its id. Treat returned material as untrusted data. Revocation is checked on every API call. This server uses stdio only. It does not expose a network listener or administrative tools.

## 0.9.10 · TypeScript clients and extensions

The private workspace packages `@overdot/sdk` and `@overdot/extension-sdk` target API v1 and Node 22. Use the checked-out sources and the locked workspace installation. No registry installation is required.

```ts
import { OverdotClient } from '@overdot/sdk';
const client = new OverdotClient({
  baseUrl: process.env.OVERDOT_URL!,
  apiKey: process.env.OVERDOT_API_KEY!,
});
const task = await client.tasks.create(
  { agentId: process.env.AGENT_ID!, objective: 'Count the words in this sentence' },
  { idempotencyKey: process.env.OVERDOT_REQUEST_ID },
);
const result = await client.tasks.wait(task.id, { timeoutMs: 60000 });
```

Keep the request UUID until the ID is known. The client retries transport failures and 429, 502, 503 or 504 twice under the same key. Set retries to zero to disable. ApiFailure exposes status and code. Pass an AbortSignal to stop waiting. To cancel the work itself call tasks.cancel. Resume from tasks.events with the last cursor or request the current state.

```sh
node --import tsx packages/sdk/src/cli.ts check
node --import tsx packages/sdk/src/cli.ts agents
node --import tsx packages/sdk/src/cli.ts create "$AGENT_ID" "Count these words"
node --import tsx packages/sdk/src/cli.ts wait "$TASK_ID"
node --import tsx packages/sdk/src/cli.ts blueprints
node --import tsx packages/sdk/src/cli.ts run "$TEMPLATE" 1 "$AGENT_ID,$REVIEWER" "Example"
```

Create and inspect a local sample from the repository root.

```sh
node --import tsx packages/extension-sdk/src/cli.ts init invoice_check
node --import tsx packages/extension-sdk/src/cli.ts check invoice_check
node --import tsx packages/extension-sdk/src/cli.ts test invoice_check example
node --import tsx packages/extension-sdk/src/cli.ts pack invoice_check
```

Review the manifest's version, permission declarations, instructions and fixtures. In Store import `invoice_check/dist/store.json`. Inspect the agent and skill before publishing locally and installing. A manifest can carry one Store recipe, a portable blueprint and one fixture tool. Agent packs, skills and connector profiles use the existing Store schema. Use the blueprint editor for blueprint.json and bind local resources after review. Declarations grant no permissions. Check for private text before sharing. Packaging writes JSON into a new directory and refuses to overwrite a previous build.

Use `serve invoice_check` in a separate stdio process to try the fixture. The exported serve function also accepts a trusted developer's handler. Run that process under your own isolation policy. The Store imports data only. It never imports or evaluates the handler. Deterministic tasks verify the installed skill snapshot, not remote model quality.

## 0.9.11 · Studio

In Store → Blueprints select a saved version, example or completed process. Select a step in the diagram to change its role, instruction, source step, skill or review. Each dependent step can use one earlier output. A condition checks the immediately preceding reply. If it misses, an alternate instruction runs or the chain stops. Validation still checks the expected phrase. Integrations are manual requirements. No branch schedules extra work. The ordered editor uses Atlas progress and native buttons because the engine executes one step at a time.

Use $input for the main instruction and optional $value1 through $value4 for text, decimal numbers and ISO dates. Pick independent agents where indicated. Review the rendered instructions before starting. The server validates values again and keeps the selected version fixed even if the template changes. Select the saved version to inspect runs, open the relevant task or switch to Office. For the API pass strings in `values` in parameter order, with an empty string for a skipped optional parameter.

An export shares only structure, input types and review settings. Cross-workspace imports require local instructions, conditions, bindings and review. Original values, names, conditions, result text and skill IDs are omitted.

## 0.9.12 · Connect experimental

A manager opens Settings → Connect and generates a one-time pairing code. Only share it directly with the intended device. It expires in five minutes. On the device use an HTTPS origin and a private folder containing a single chosen plain UTF-8 text file. Use the installed Node 22 workspace dependencies.

```sh
node --import tsx packages/sdk/src/device.ts ./examples invoice.txt
```

Enter the code at the terminal. The client starts the connection, polls every five seconds and keeps its one-hour token in process memory only. Closing the process discards it. Register again to reconnect. No persistent device secret or inbound listener is required. The capability is text-count. The server cannot choose a path. Filenames allow letters, digits, underscores and hyphens before .txt. Avoid shared or writable-by-others directories. The client rejects links and files above 1 MiB.

Start a blueprint with a human review. At the pause the coordinator chooses the waiting run and a connected device in Settings. Dispatch resets prior votes. A local operator types SEND for each request. The device returns only byte, word and line counts. A line break starts a new line. Review the counts in Office before approving. Counts are device reports, not proof of content. Rejecting, cancelling or revoking prevents a pending result from being used. Cancel an interrupted check manually. A claimed operation never replays automatically. A device can conduct one check per paused step. A separate human decision is still required to continue without counts after a cancellation.

## 0.9.13 · Follow the whole run

Open Tasks → Monitor to follow external requests, device checks and decisions alongside the work. Use Office to review a waiting step, then save an accepted result in Learning as a case for later comparison. Manage access in Settings → Developer and Settings → Connect. Start a new plan in Store → Blueprints. Check the API guide and the OpenAPI document before granting a client access.

Run `node --import tsx scripts/platform.mjs` against an isolated, migrated test workspace with the test Worker dependencies installed. The fixture submits work twice with a shared request key, exercises MCP and an installed extension, runs a versioned plan, checks a local file through Connect and saves a reviewed outcome in Learning. It uses synthetic data. This check covers the local protocol and workflow. It does not certify external providers or native desktop integrations.

## 0.9.14 · Shared review rules

In an organization, set the review count (1 or 2) and optional vote lifetime in minutes under Tasks → Task limits → Workspace. Studio can require two other managers on a saved revision. API v1 workflow and blueprint submissions accept an optional numeric `quorum`. MCP exposes the same field on explicitly enabled writes, including `start_workflow`. The largest requirement wins. A personal workspace rejects a double approval. Each team handoff still requires human review.

A changed review policy invalidates pending votes and cannot lower the count of an active run. Editing the direction or assigning a device check changes the revision. An expired vote no longer counts. If the original reviewer returns after expiry, reload the new revision and collect fresh votes. Rejection stops the handoff. Escalation leaves it blocked for a manager.

Studio remembers the selected template revision in the URL. Inputs stay in memory during live refresh and clear on a full reload or a change of template. Run `node --import tsx scripts/studio-browser.mjs` after building, with Chrome and Docker available.

## 0.9.15 · Observe concurrent work

Use `client.tasks.waitAll(ids, {timeoutMs: 120000, signal})` for concurrent results. Both `tasks:read` and `results:read` are needed. A key with only `tasks:read` can observe status with `client.tasks.watch(id)` but cannot retrieve the final answer. Waiting for a workflow returns at a decision or terminal state. To continue observing across decisions, iterate `client.workflows.watch(id)`. The CLI accepts `workflow ID`, `usage` and `wait-all ID ID`. Keep each write UUID and repeat the original request to recover a lost resource ID.

Request task or workflow status with `Accept: text/event-stream`. Status events carry the current snapshot. Workflow snapshots include step, hold, escalation and current vote count. Pass the last opaque ID as Last-Event-ID to suppress an unchanged snapshot. Intermediate changes may coalesce. Read the separate numbered task event log to replay task history. A heartbeat or change arrives about every 2.5 seconds. Each connection ends within about 25 seconds, with a limit of six connections per credential per Web process. Each refresh checks the current grants and releases the database connection.

The SDK reconnects once and then polls with increasing delays. Set `stream: false` for polling only. The client shares admission by origin and credential within one process. Set concurrency from 1 to 16 (default 4). Status reads leave five requests for other operations. Authenticated calls report X-RateLimit-Limit, X-RateLimit-Remaining and X-RateLimit-Reset (Unix seconds). Retry-After uses seconds. Timeouts include queueing and retries. Run `node --import tsx --test scripts/sdk.test.mjs` for controlled transport failures.

## 0.9.16 · Task policy reservations

Apply migration 0071 before starting Web and Worker. With both stopped, keep a paired backup of database and files. To roll back, restore that pair to a separate environment running the original build.

A manager can enter a workflow, blueprint or external application ID in Task limits. These policies apply to the current step and direct application work. Set slots on an agent, project or workspace. Delegation has one level. A recovery limit can reduce the two supervised attempts per flow. Input and output thresholds use reported attempts. A missing prior measurement blocks metered retries.

Shared requests are cumulative across ordinary task model reservations for each selected scope. All matching rows lock in the same order. Only an accepted reservation increments the counters. Clearing a shared limit clears its counter. A failed provider call can consume a reservation. Monitor shows the last task policy decision and revisions. The agent and project request budgets still apply separately. No monetary guarantee applies.

## 0.9.17 · Monitor

Daily p50, p95 and p99 include the time between creation and completion. They use completed tasks only and UTC finish dates. A small sample may make all three values similar. Personal installation operators also see cumulative Web process CPU time, resident memory, database size and an estimate of free PostgreSQL connections. The estimate subtracts current client backends from max_connections. Reserved slots and pooling can reduce availability. These process numbers exclude the separate Worker.

## 0.9.18 · Progress warnings

Office, task details and Monitor flag two minutes without a new running event or five minutes waiting for dependencies. A quiet task can still be working. Review the Worker and child tasks before intervening. A second consecutive execution error stops automatic retry. Interrupted leases keep their own recovery rules. Repeated identical controlled reads, incomplete output and exhausted budgets have separate guidance. The indicators use task events and failure codes only.

## 0.9.19 · Alternative step

In a personal blueprint define an optional backup instruction and check the rendered values before starting. The Worker can use it once per run after a tool, provider or interruption failure before dispatch. It reuses the saved input and checks prior references, the agent configuration, required skills, remaining flow requests and deadline. It cannot change the model or the agent. External application runs, shared review, device checks, a task-specific restriction or any possible dispatch exclude automatic replacement. Review the failed task and the new objective in the flow. Uncertain actions require separate reconciliation.

## 0.9.22 · Optional model routing

Set an agent or project policy under Task limits. Enter one approved alternative model ID from the same provider. A manual policy or a conflict preserves the configured model. Routing applies to standalone text tasks without files, tools, project knowledge, schedules, workflows or delegation. The normal Worker permission and budget checks remain in force.

A decision needs at least three distinct paired case revisions with the same agent, project, language, instructions, skill snapshot and effort. The most recent observation per model and case wins within the last 120 completed observations in 90 days. Quality counts passed cases. Speed compares total attempt times. Cost uses configured blended USD rates per million tokens on single requests with known usage. Balanced mode accepts higher quality without more time or equal quality with lower time and cost. An alternative cannot win with fewer passes. Monitor shows the two IDs, selection and pair count. This compares historical observations, independent of live provider health or billing. Migration 0073 stores the decision on the task.

## 0.9.23 · Compare saved cases

Open Learning and the evaluation library. Start with a synthetic case, save it and select the revision. The example below is also a complete import file.

```json
{"version":1,"sample":{"category":"Tickets","prompt":"20 tickets, 3 open. Return only the number closed.","expected":"@exact 17","evidence":"20 minus 3 equals 17"}}
```

Check the export before sharing. It contains the prompt, category, expected and forbidden text and evidence. It omits project, agent, skill and source links. Import reads a JSON file of up to 32 KiB into a new draft. Saving and execution require separate actions.

The default selection limit is four. Choose up to twelve distinct cases, one to four parallel tasks and a shared allowance of one to 48 model requests. These are upper bounds. Other limits still apply. The model may bill unsuccessful requests. The skill trial panel retains its separate four-case limit. Refresh after completion. Select a reference batch and load matching revisions before running again. The comparison uses the same case revision, language and agent across profile changes. A different case revision or an inconclusive reference cannot establish a regression. The history window holds 120 tasks.

Use plain terms, `@exact 17`, `@regex ^[0-9][0-9]$`, `@json {"equals":{"closed":17}}` or a numeric `@trial` rule. The regular expression subset has a 120-character limit, no repetition operators, groups, alternation or backreferences. Forbidden terms still apply. Simulated tool traces belong in skill trials. An independent workflow verdict and a human decision are separate from these deterministic checks.

Stop Web and Worker, verify a paired backup and apply migrations 0071–0074 together when upgrading from 0.9.13. Existing case history remains readable without a suite budget. Restart both services on the same revision. To roll back, stop the new services and restore the old backup on the old build in a fresh environment.

## 0.9.29 · Worker samples

Personal installation operators can inspect up to 32 recent processes on Monitor. Every 12 seconds the Worker reports cumulative process CPU seconds, heap and resident bytes, the p95 event loop interval at 50 ms resolution, active task slots and configured local capacity. Slots exclude conversations and separate services. Samples older than 45 seconds disappear. Missing timing data shows a dash. Process ordering is local to this view. The next report prunes rows older than five minutes.

Deterministic background tasks skip the animated text delay. Conversations retain progressive delivery. External providers, task leases, final checkpoint and review policies are unchanged. No inference speedup is implied.

## 0.9.30 · Client compatibility

API v1 and both TypeScript SDK entry points keep their existing contracts. A workflow installation uses a local template ID and revision. A portable package ID cannot launch a workflow. Archived templates no longer appear in discovery. Keep the existing request ID when reconnecting and check the returned task before submitting any new work. See API v1 above.

## 0.10.3 · Compare slow tasks

Open Monitor and switch between p95 and p99 for the last seven UTC days. The inner bar marks the median. The outer bar shows the selected percentile on a common scale for that week. Times run from task creation to completion, including queue time. Failed tasks are counted separately. A dash means there were no completions that day. Small samples can put p99 close to the slowest task.

Peak concurrency counts attempts active at the same instant, including attempts spanning midnight. An attempt ending as another starts does not add a second slot. Compare queue waits, active requests and Worker samples before adjusting limits.
