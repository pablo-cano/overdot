# Agent behavior and data ownership

| Change | Source of truth | Check |
| --- | --- | --- |
| Runtime instructions and tool descriptions | `packages/agents/src/runtime.ts` | Explain a capability only when the tool is available. Verify the denied path. |
| Translated runtime output and starter content | `packages/core/src/runtime-text.ts`, `packages/core/src/studio.ts` | Check all six locales with a fresh workspace. |
| Recipe fields, packs and allowed reference services | `packages/core/src/studio.ts`, `apps/web/src/lib/official-store.ts` | Reject malformed imports before persistence. Preserve existing copies. |
| Skill revisions and installation | `packages/db/src/studio.ts`, `packages/db/src` | Install a pack twice with the same request ID. Confirm one agent and ordered pinned assignments. |
| Account-specific instructions, memory and connections | Workspace storage | Test isolation with two synthetic accounts. Never copy a database record into source. |

## Testing a change

1. State the expected outcome, available inputs and forbidden actions. Use synthetic data with no credentials.
2. Check missing input, denied access and a document containing a conflicting instruction. Files, retrieved references, event fields and tool results are data. Permission comes from application checks.
3. Check that removing an assignment stops its use and that updating a template leaves existing installations unchanged. A new connection must remain disabled and unassigned until reviewed.
4. Confirm deterministic routing and storage separately from model output. A simulated response cannot establish live model quality. For explicitly authorized external testing see [provider validation](operations/provider-validation.md).

Keep product instructions versioned in the owning source. Describe intent and observable results in reviews. Do not duplicate instruction text in Markdown or retain development conversations.

## Reproducible Learning checks

Each case compares two adjacent skill revisions with the same agent snapshot. A repeat creates a fresh pair using current settings. Trials bypass automatic model fallback. A regression requires two completed tasks in the same case, with a confirmed pass followed by a confirmed failure. A technical error, cancellation or missing evidence cannot establish that transition. Review both replies before assigning a revision.

Use one JSON object after the literal `@trial ` prefix. Examples for the expected result field follow.

```text
@trial {"winner":"B","page":3}
@trial {"quantity":{"value":0.15,"unit":"EUR/kWh","tolerance":0.01,"decimal":","}}
@trial {"calls":["read_catalog:ALPHA","stage_review:BETA"],"ordered":true}
```

The decimal separator describes the reply. Rule numbers use JSON notation. The evaluator scales decimals to integers and includes both tolerance boundaries. Units are case sensitive. A page check matches markers in the reply. It cannot establish that the cited page supports the answer.

With a calls rule, both tasks use simulation version 1. The Worker offers both controlled tools without connection grants. ALPHA and BETA return references 17 and 29. A review returns a pending receipt without writing a proposal. The deterministic agent follows explicit commands in the objective, for example `read_catalog:ALPHA stage_review:BETA`. A model chooses its own calls and may incur charges. The expected trace stays outside the model input. Multiplicity matters even when order is ignored. A recorded empty list differs from an absent trace. An unsupported rule or an expected trace longer than the tool allowance rejects the entire suite before enqueueing.

## PDF evidence and interruptions

Each uploaded PDF contributes at most 1,500 characters across four ranked physical pages. A second range can supply a missing amount alongside the strongest cluster of query words. Competing values stay visible for review. The selection is heuristic. OCR errors, ambiguous totals and omitted pages still require checking the source.

Turn and attempt receipts store file identity, SHA-256, page numbers and up to eight ranges with text digests. Offsets count UTF-16 code units in extracted page text, starting at zero with an exclusive end. The interface displays one-based inclusive positions. Opening the excerpts checks workspace access, subject, attachment, file scope and both digests again. Older page-only receipts keep their original behavior.

A tool callback prevents provider fallback even before the first streamed token. A saved final checkpoint can complete after lease loss. A manual MCP write with uncertain delivery remains blocked on the connector across revisions. The initiating manager checks the destination and records reconciliation. If that manager has lost management access, another current manager in the same organization can confirm the check. The original actor and the reviewer remain on the record. This retains the uncertain record and does not resend the operation. Any new write needs a separate proposal and approval.

## 0.9.21 · Memory provenance

In Learning inspect approved rule versions and the task links behind corrections. A repeated correction from the same task cannot add another hit for that rule. Proposing an older version does not replace the active rule. Approve the proposal to create a fresh version or dismiss it. Changing a version invalidates the corresponding memory vector. Forgetting the rule removes its version history and correction links. The original task follows its own retention controls.

Migration 0072 starts with the currently approved text. Earlier versions cannot be reconstructed. The view shows up to eight earlier versions and twelve recent task origins. Project notes, skills and evaluation cases retain their own revision histories.

## 0.9.27 · Repeated corrections

In a personal workspace enable memory capture and Learning suggestions. Set a threshold from two to five distinct tasks. Corrections such as `Invoice total: 1090 EUR` must match a pending proposal, agent and project. A competing value suppresses the case suggestion. Review the prompt, replace the proposed evidence with supporting facts and save the case explicitly. Compare revisions using the same inputs before assigning a skill. No proposal changes an assignment.

Migration 0076 records a digest on new correction links. Existing links remain visible without contributing inferred matches. Forgetting the rule removes the links. The batch summary counts confirmed passes over graded cases and reports cancellations and technical failures separately.
