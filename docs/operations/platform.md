# Platform operations

## 0.9.7 · Shared handoffs

In an organization, open Tasks or Office as the owner or an administrator. A coordinator assigns each step to an agent. Every subsequent step waits for another manager. Select shared review to require two distinct managers besides the coordinator. A rejection stops the run. Only the coordinator can change direction. Changes invalidate earlier votes. Report blocked or failed steps to move them to the top of the shared list. Devices refresh the open team view every five seconds. This is an in-app escalation. Ordinary members keep their existing task rights.

The same managers can save and run Learning cases and Store blueprints. Shared runs use isolated tasks. Use a personal workspace for chat-linked runs, research batches, document review links, recovery and replay. No manager vote grants tool access.

In Task limits choose a workspace, agent, project or task ID. The lowest applicable per-task value wins. Slots restrict concurrent queue admissions for a workspace, agent or project. Set duration and delegation before first claim. Tool and retry limits can only narrow existing limits. Requests count ordinary task model reservations across attempts. Earlier reported input and output tokens can stop a subsequent request, based on a token threshold or estimated cents at a blended price per million. Unknown prior usage blocks a metered retry. Current attempts may overshoot. This is neither a provider spending cap nor a limit on chat or separate coding requests. Leave fields blank to inherit.

The shared fixture in `scripts/platform.mjs` exercises a real isolated Worker, a foreign account, two independent votes, repeated requests and a deadline.
