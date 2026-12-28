# Community task index

Start with the row for the requested change. Paths are relative to the repository root. Read additional guides only when the change crosses a boundary.

| Task | Read first | Code entry point |
| --- | --- | --- |
| First local installation | [Docker and storage](deployment/docker.md) | `deployment/community/install.mjs` |
| Personal hosting and Docker Desktop | [Personal preview](deployment/personal.md) | `deployment/personal` |
| Windows packages and signing | [Windows distribution](deployment/windows.md) | `deployment/desktop/windows` |
| Personal desktop preview | [Desktop installation](deployment/desktop.md) | `deployment/desktop/main.cjs` |
| Hosting or topology | [Deployment options](deployment/INDEX.md) and [components](deployment/architecture.md) | `compose.yaml`, `deployment/community/start.sh` |
| Home, sign-in or recovery | [Access](deployment/access.md) | `apps/web/src/app`, `apps/web/src/server` |
| Agent behavior, memory or tools | [Instruction ownership](agent-behavior.md) | `packages/agents/src/runtime.ts`, `apps/worker/src` |
| Rehearse a workflow | [Studio exercises, route tests and review sheets](operations/workflows.md#rehearse-a-workflow) | `packages/core/src/factory.ts`, `apps/web/src/components/factory` |
| Reviewed workflows | [Documents, Learning, context and replay](operations/workflows.md) | `packages/db/src/flows.ts`, `apps/web/src/components/blueprints.tsx` |
| Platform | [Teams and integrations](operations/platform.md) | `packages/db/src/governance.ts` |
| Store import or publication | [Install](operations/community.md#install-official-templates) or [moderate](operations/community.md#store-moderation) | `apps/web/src/components/storefront.tsx`, `packages/db/src/studio.ts` |
| Remote tools | [Manual MCP](operations/community.md#manual-mcp-connections) | `packages/agents/src/remote-mcp.ts` |
| Model access | [Providers](operations/community.md#optional-providers-and-research) | `compose.providers.yaml`, `apps/worker/src` |
| Product guide | [Guide ownership](product-guide.md) | `apps/web/src/app/docs/[[...topic]]/page.tsx`, `apps/web/src/components/guide-topics.ts` |
| Copy or localization | [Contribution workflow](../CONTRIBUTING.md) | `apps/web/src/messages`, `packages/core/src/runtime-text.ts` |
| Data or schema | [Backup and recovery](deployment/backups.md) | `packages/db/src`, `packages/db/migrations` |
| Configuration failure | [Environment](deployment/environment-variables.md) and [diagnostics](deployment/troubleshooting.md) | `packages/core/src/config.ts` |
| Release review | [Acceptance](deployment/verification.md) and [repository releases](deployment/releases.md) | `scripts/check-repository.mjs` |

For setup commands see the [README](../README.md). For sensitive issues follow [security reporting](../SECURITY.md).
