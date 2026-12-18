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
